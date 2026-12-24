package mcpclient

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"github.com/ifnodoraemon/airoute/internal/model"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

const stdioGracefulReapTimeout = 200 * time.Millisecond

// stdio transport for the outbound MCP client.
//
// A stdio MCP server is a child process speaking newline-delimited JSON-RPC on
// its stdin/stdout. The lifecycle is the same as the HTTP transports: initialize,
// notifications/initialized, tools/call.

// mcpStdioStderrBuffer keeps only a bounded tail of the child's stderr for
// diagnostics; an untrusted process must not be able to exhaust gateway memory.
type mcpStdioStderrBuffer struct {
	mu     sync.Mutex
	buf    bytes.Buffer
	limit  int
	truncT bool
}

func newMCPStdioStderrBuffer(limit int) *mcpStdioStderrBuffer {
	return &mcpStdioStderrBuffer{limit: limit}
}

func (b *mcpStdioStderrBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	written := len(p)
	if b.buf.Len()+len(p) > b.limit {
		keep := b.limit - b.buf.Len()
		if keep > 0 {
			b.buf.Write(p[:keep])
		}
		b.truncT = true
		return written, nil
	}
	b.buf.Write(p)
	return written, nil
}

func (b *mcpStdioStderrBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.truncT {
		return strings.TrimSpace(b.buf.String()) + " (stderr truncated)"
	}
	return strings.TrimSpace(b.buf.String())
}

// executeStdioMCPTool runs the full stdio lifecycle against cmdParts and returns
// the tool result text and isError flag.
func executeStdioMCPTool(ctx context.Context, cmdParts []string, toolName string, args map[string]interface{}, environment ...string) (string, bool) {
	if len(cmdParts) == 0 || strings.TrimSpace(cmdParts[0]) == "" {
		return "MCP stdio server command is empty", true
	}
	callCtx, cancel := mcpCallContext(ctx)
	defer cancel()

	proc, errText := startStdioProcess(callCtx, cmdParts, environment...)
	if errText != "" {
		return errText, true
	}
	waited := false
	defer func() {
		_ = proc.stdin.Close()
		_ = proc.stdout.Close()
		if !waited {
			if proc.cmd.Process != nil {
				_ = proc.cmd.Process.Kill()
			}
			_ = proc.cmd.Wait()
		}
	}()

	boundedStdout := io.LimitReader(proc.stdout, mcpClientMaxResponseBytes+4096)
	callResp, errText := runStdioRPC(proc.stdin, bufio.NewReaderSize(boundedStdout, 64<<10), proc.stderr, toolName, args)
	if errText != "" {
		return errText, true
	}
	waited = true
	reapStdioProcess(callCtx, proc)
	if callResp.Error != nil {
		return mcpRPCErrorText(callResp.Error), true
	}
	return mcpParseToolResult(callResp.Result)
}

type stdioProcess struct {
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	stdout io.ReadCloser
	stderr *mcpStdioStderrBuffer
}

func startStdioProcess(ctx context.Context, cmdParts []string, environment ...string) (*stdioProcess, string) {
	cmd := exec.CommandContext(ctx, cmdParts[0], cmdParts[1:]...)
	cmd.WaitDelay = 100 * time.Millisecond
	cmd.Env = mcpStdioBaseEnv()
	if len(environment) > 0 {
		env, err := model.ParseMCPEnv(environment[0])
		if err != nil {
			return nil, err.Error()
		}
		for key, value := range env {
			cmd.Env = append(cmd.Env, key+"="+value)
		}
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, fmt.Sprintf("Stdio process setup error: %v", err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, fmt.Sprintf("Stdio process setup error: %v", err)
	}
	stderr := newMCPStdioStderrBuffer(64 << 10)
	cmd.Stderr = stderr
	if err := cmd.Start(); err != nil {
		return nil, fmt.Sprintf("Stdio process execution error: %v", err)
	}
	return &stdioProcess{cmd: cmd, stdin: stdin, stdout: stdout, stderr: stderr}, ""
}

func runStdioRPC(stdin io.Writer, reader *bufio.Reader, stderr *mcpStdioStderrBuffer, toolName string, args map[string]interface{}) (*mcpClientResponse, string) {
	initID := mcpNextClientID()
	initPayload, err := mcpBuildRequest(initID, "initialize", mcpInitializePayload())
	if err != nil {
		return nil, fmt.Sprintf("Failed to serialize MCP initialize request: %v", err)
	}
	if err := mcpWriteStdioLine(stdin, initPayload); err != nil {
		return nil, fmt.Sprintf("Stdio process is not writable: %v, stderr: %s", err, stderr.String())
	}
	initResp, err := mcpReadStdioResponse(reader, initID)
	if err != nil {
		return nil, fmt.Sprintf("Stdio MCP server did not complete initialize: %v, stderr: %s", err, stderr.String())
	}
	if initResp.Error != nil {
		return nil, mcpRPCErrorText(initResp.Error)
	}
	notifyPayload, err := mcpBuildRequest(0, "notifications/initialized", nil)
	if err != nil {
		return nil, fmt.Sprintf("Failed to serialize MCP initialized notification: %v", err)
	}
	if err := mcpWriteStdioLine(stdin, notifyPayload); err != nil {
		return nil, fmt.Sprintf("Stdio process is not writable: %v, stderr: %s", err, stderr.String())
	}
	callID := mcpNextClientID()
	callPayload, err := mcpBuildRequest(callID, "tools/call", mcpToolsCallPayload(toolName, args))
	if err != nil {
		return nil, fmt.Sprintf("Failed to serialize MCP tools/call request: %v", err)
	}
	if err := mcpWriteStdioLine(stdin, callPayload); err != nil {
		return nil, fmt.Sprintf("Stdio process is not writable: %v, stderr: %s", err, stderr.String())
	}
	callResp, err := mcpReadStdioResponse(reader, callID)
	if err != nil {
		return nil, fmt.Sprintf("Stdio MCP server did not answer tools/call: %v, stderr: %s", err, stderr.String())
	}
	return callResp, ""
}

func reapStdioProcess(ctx context.Context, proc *stdioProcess) {
	_ = proc.stdin.Close()
	_ = proc.stdout.Close()
	done := make(chan error, 1)
	go func() { done <- proc.cmd.Wait() }()
	timer := time.NewTimer(stdioGracefulReapTimeout)
	defer timer.Stop()
	select {
	case <-done:
		return
	case <-timer.C:
	case <-ctx.Done():
	}
	if proc.cmd.Process != nil {
		_ = proc.cmd.Process.Kill()
	}
	<-done
}

// mcpStdioBaseEnv passes only minimal runtime environment variables to child
// stdio MCP processes so gateway credentials are never leaked.
func mcpStdioBaseEnv() []string {
	allow := []string{"PATH", "HOME", "LANG", "LC_ALL", "TMPDIR", "TZ"}
	env := make([]string, 0, len(allow))
	for _, key := range allow {
		if val := os.Getenv(key); val != "" {
			env = append(env, key+"="+val)
		}
	}
	return env
}

// mcpWriteStdioLine writes one newline-delimited JSON-RPC message.
func mcpWriteStdioLine(w io.Writer, payload []byte) error {
	buf := make([]byte, 0, len(payload)+1)
	buf = append(buf, payload...)
	buf = append(buf, '\n')
	_, err := w.Write(buf)
	return err
}

// mcpReadStdioResponse reads newline-delimited messages until the one matching id
// arrives, skipping server log lines and notifications.
func mcpReadStdioResponse(reader *bufio.Reader, id int64) (*mcpClientResponse, error) {
	var total int64
	for {
		line, err := reader.ReadString('\n')
		total += int64(len(line))
		if total > mcpClientMaxResponseBytes {
			return nil, fmt.Errorf("stdio MCP server exceeded the %d byte response limit", mcpClientMaxResponseBytes)
		}
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			if responses, parseErr := mcpDecodeRPCResponses([]byte(trimmed)); parseErr == nil {
				if reply := mcpPickResponse(responses, id); reply != nil {
					return reply, nil
				}
			}
		}
		if err != nil {
			if errors.Is(err, io.EOF) {
				return nil, fmt.Errorf("stdio MCP server closed stdout without a response for request id %d", id)
			}
			return nil, err
		}
	}
}
