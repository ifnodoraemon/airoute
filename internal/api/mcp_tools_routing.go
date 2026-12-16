package api

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/gin-gonic/gin"
)

// executeRoutingTools executes prompt optimization and chat completion tools.
func (h *MCPHandler) executeRoutingTools(ctx context.Context, name string, args map[string]interface{}) (string, bool, bool) {
	switch name {
	case "airoute_optimize_prompt":
		prompt, _ := args["prompt"].(string)
		if strings.TrimSpace(prompt) == "" {
			return "Error: parameter 'prompt' is required", true, true
		}
		taskType, _ := args["task_type"].(string)
		if taskType == "" {
			taskType = "analysis"
		}

		structuredSystem := fmt.Sprintf(`# Role
You are a senior software architect and task execution specialist focused on accurate, reproducible engineering outcomes.

# Objective
Complete the following requirement with strict determinism and production readiness:
%s

# Constraints
1. Do not fabricate facts, APIs, or unverified metrics.
2. When weighing design choices or technical parameters, provide concrete trade-offs.
3. Follow security and compliance rules and avoid unsafe instructions.

# Output Format
- Organize the response using clear GitHub Markdown.
- Include concise comments for non-obvious code or SQL lines.
- End with structured conclusions and concrete action items.`, prompt)

		res := gin.H{
			"task_type":               taskType,
			"original_prompt":         prompt,
			"optimized_system_prompt": structuredSystem,
			"suggested_temperature":   0.2,
			"suggested_max_tokens":    4096,
			"optimization_benefits": []string{
				"Defines an explicit role and objective to reduce ambiguity",
				"Adds grounding and safety constraints against fabricated output",
				"Standardizes Markdown output structure and actionable conclusions",
			},
		}
		b, _ := json.MarshalIndent(res, "", "  ")
		return string(b), false, true

	case "airoute_chat":
		return h.executeChatTool(ctx, args)
	}
	return "", false, false
}
