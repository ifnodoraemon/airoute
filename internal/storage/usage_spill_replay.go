package storage

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// Replay/claim logic for the usage spill file, extracted from usage_spill.go to
// keep the append-path file under the size red line.

func (s *usageSpill) replay(repo *Repository) (int, error) {
	if !s.enabled() || repo == nil {
		return 0, nil
	}
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return 0, err
	}
	now := time.Now()
	replayed, deferred := 0, 0
	var firstErr error
	for _, entry := range entries {
		count, isDeferred, stepErr := s.replayEntry(repo, entry, now)
		replayed += count
		if isDeferred {
			deferred++
		}
		if stepErr != nil && firstErr == nil {
			firstErr = stepErr
		}
	}
	if deferred > 0 {
		telemetry.WarnLogger(telemetry.ScopedLogger("system"), "usage-spill-replay-deferred", 30*time.Second,
			"usage spill files are still being written by a live replica; replay deferred until they go quiet",
			"deferred_files", deferred,
			"grace_sec", int(usageSpillClaimGrace().Seconds()))
	}
	return replayed, firstErr
}

func (s *usageSpill) replayEntry(repo *Repository, entry os.DirEntry, now time.Time) (int, bool, error) {
	name := entry.Name()
	if entry.IsDir() || !strings.HasPrefix(name, usageSpillPrefix) || !strings.HasSuffix(name, usageSpillSuffix) {
		return 0, false, nil
	}
	path := filepath.Join(s.dir, name)
	info, err := entry.Info()
	if err != nil {
		return 0, false, nil
	}
	if !s.claimable(info, path, now) {
		return 0, true, nil
	}
	claimed, err := s.claimSpillFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return 0, false, nil
		}
		return 0, false, fmt.Errorf("claim %s: %w", name, err)
	}
	count, err := s.replayFile(repo, claimed)
	if err != nil {
		// Leave the claimed file in place (it already carries usage_spill-*.jsonl
		// and its original stem) rather than renaming back over a newer s.path.
		return count, false, fmt.Errorf("replay %s: %w", name, err)
	}
	if err := os.Remove(claimed); err != nil && !os.IsNotExist(err) {
		telemetry.ScopedLogger("system").Warn("failed to remove replayed usage spill file",
			"file", filepath.Base(claimed), "error", err.Error())
	}
	return count, false, nil
}

// claimable reports whether this process may take ownership of a spill file.
func (s *usageSpill) claimable(info os.FileInfo, path string, now time.Time) bool {
	if path == s.path || s.isOwnClaimed(filepath.Base(path)) {
		return true
	}
	grace := usageSpillClaimGrace()
	return grace == 0 || now.Sub(info.ModTime()) >= grace
}

func (s *usageSpill) isOwnClaimed(base string) bool {
	return strings.HasPrefix(base, fmt.Sprintf("%sclaimed-%d__", usageSpillPrefix, os.Getpid())) ||
		strings.HasPrefix(base, fmt.Sprintf("%sclaimed-%d-g", usageSpillPrefix, os.Getpid()))
}

func spillOrigBaseName(base string) string {
	stem := strings.TrimSuffix(strings.TrimPrefix(base, usageSpillPrefix), usageSpillSuffix)
	if strings.HasPrefix(stem, "claimed-") {
		rest := strings.TrimPrefix(stem, "claimed-")
		if idx := strings.Index(rest, "__"); idx >= 0 && idx+2 < len(rest) {
			meta := rest[:idx]
			origStem := rest[idx+2:]
			if genIdx := strings.Index(meta, "-g"); genIdx >= 0 {
				return usageSpillPrefix + meta[genIdx+1:] + "-" + origStem + usageSpillSuffix
			}
			return usageSpillPrefix + origStem + usageSpillSuffix
		}
	}
	return usageSpillPrefix + stem + usageSpillSuffix
}

// claimSpillFile atomically takes a spill file out of the shared directory while
// holding s.mu so append() cannot have the active file open concurrently.
func (s *usageSpill) claimSpillFile(path string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	base := filepath.Base(path)
	if s.isOwnClaimed(base) {
		return path, nil
	}
	origBaseName := spillOrigBaseName(base)
	origStem := strings.TrimSuffix(strings.TrimPrefix(origBaseName, usageSpillPrefix), usageSpillSuffix)
	for {
		s.claimSeq++
		tag := ""
		if s.claimSeq > 1 {
			tag = fmt.Sprintf("-g%d", s.claimSeq)
		}
		claimed := filepath.Join(s.dir, fmt.Sprintf("%sclaimed-%d%s__%s%s", usageSpillPrefix, os.Getpid(), tag, origStem, usageSpillSuffix))
		if _, err := os.Stat(claimed); err == nil {
			continue
		}
		if err := os.Rename(path, claimed); err != nil {
			return "", err
		}
		return claimed, nil
	}
}

// usageSpillClaimGrace is how long a spill file must be untouched before another
// replica may claim it. GATEWAY_USAGE_SPILL_CLAIM_GRACE_SEC overrides it.
func usageSpillClaimGrace() time.Duration {
	const defaultGrace = 10 * time.Minute
	raw := strings.TrimSpace(os.Getenv("GATEWAY_USAGE_SPILL_CLAIM_GRACE_SEC"))
	if raw == "" {
		return defaultGrace
	}
	seconds, err := strconv.Atoi(raw)
	if err != nil || seconds < 0 {
		return defaultGrace
	}
	return time.Duration(seconds) * time.Second
}

func (s *usageSpill) replayFile(repo *Repository, path string) (int, error) {
	file, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer file.Close()

	origBaseName := spillOrigBaseName(filepath.Base(path))
	var batch []*UsageLogRecord
	replayed := 0
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for lineNumber := 1; scanner.Scan(); lineNumber++ {
		rec := parseSpillLine(scanner.Text(), path, origBaseName, lineNumber)
		if rec == nil {
			continue
		}
		batch = append(batch, rec)
		if len(batch) >= usageSpillReplayBatchSize {
			flushed, err := flushSpillBatch(repo, batch)
			replayed += flushed
			if err != nil {
				return replayed, err
			}
			batch = batch[:0]
		}
	}
	if err := scanner.Err(); err != nil {
		return replayed, err
	}
	flushed, err := flushSpillBatch(repo, batch)
	return replayed + flushed, err
}

func parseSpillLine(raw, path, origBaseName string, lineNumber int) *UsageLogRecord {
	line := strings.TrimSpace(raw)
	if line == "" {
		return nil
	}
	var record UsageLogRecord
	if err := json.Unmarshal([]byte(line), &record); err != nil {
		telemetry.GlobalMetrics.UsageLogSpillReplayFailures.Add(1)
		telemetry.ScopedLogger("system").Error("unreadable usage spill record",
			"file", filepath.Base(path), "error", err.Error())
		return nil
	}
	if record.BillingID == "" {
		record.BillingID = BillingIDFromSpillLine(origBaseName, lineNumber)
	}
	return &record
}

func flushSpillBatch(repo *Repository, batch []*UsageLogRecord) (int, error) {
	if len(batch) == 0 {
		return 0, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), usageSpillReplayTimeout)
	defer cancel()
	if err := repo.BatchRecordUsageLogsContext(ctx, batch); err != nil {
		return 0, err
	}
	return len(batch), nil
}
