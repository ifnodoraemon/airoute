package mcp

import (
	"context"
	"fmt"
	"regexp"
	"strings"
)

// mcpSafeTables is the allowlist of gateway tables exposed by the MCP SQL
// tools. The gateway database also stores upstream provider credentials
// (channels.api_key), issued API keys, user password hashes and redemption
// codes; none of those may be reachable from an agent-facing tool, so this is
// an allowlist rather than a denylist.
var mcpSafeTables = map[string]bool{
	"usage_logs":      true,
	"model_prices":    true,
	"model_fallbacks": true,
}

var (
	mcpSQLIdentRe         = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)
	mcpSQLFromJoinRe      = regexp.MustCompile("(?i)\\b(?:from|join)\\s+([\"`]?[A-Za-z_][A-Za-z0-9_.\"`]*)")
	mcpSQLCTENameRe       = regexp.MustCompile(`(?i)(?:\bwith\b|,)\s+(?:recursive\s+)?([a-z_][a-z0-9_]*)\s*(?:\([^)]*\))?\s+as\s*\(`)
	mcpSQLLineCommentRe   = regexp.MustCompile(`--[^\n]*`)
	mcpSQLBlockCommentRe  = regexp.MustCompile(`(?s)/\*.*?\*/`)
	mcpSQLSensitiveTables = regexp.MustCompile(`(?i)\b(channels|api_keys|users|redemption_codes|verification_codes|enterprise_organizations|enterprise_members|enterprise_charges|admin_operations|channel_versions|ops_alerts|key_rotations|wallet_sources|invoice_events|invoice_requests|support_tickets|support_replies|video_task_updates|account_verified_emails|account_challenges|account_rate_limits|ops_delivery_settings|ops_deliveries|ops_customer_reminders|rollout_nodes|channel_rollouts|rollout_receipts|enterprise_departments|enterprise_approvals|enterprise_handovers|supplier_closing_periods|supplier_closing_entries|supplier_closing_events|wallet_movements|recharge_orders|system_skills|system_mcp_servers|system_settings|request_traces|response_contexts|native_states|stripe_events|payment_adjustments|billing_reservations|billing_settlements|billing_usage_journal|supplier_costs|model_routes|oauth_identities|video_tasks|announcements|notifications|notification_reads|gateway_instances|schema_migrations|sqlite_master|sqlite_schema|pg_tables|pg_catalog|information_schema|pg_shadow|pg_user|pg_authid)\b`)
	mcpSQLDeniedFuncsRe   = regexp.MustCompile(`(?i)\b(database_to_xml|schema_to_xml|table_to_xml|query_to_xml|cursor_to_xml|database_to_xmlschema|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|lo_get|dblink|current_setting|set_config|load_extension|fts3_tokenizer)\b`)
)

// mcpSQLDeniedKeywords are rejected anywhere in a statement, not only at the
// start, so `WITH x AS (DELETE ...)` or a tab/newline separator cannot slip a
// mutating statement past a prefix-only check.
var mcpSQLDeniedKeywordRes = func() []*regexp.Regexp {
	keywords := []string{
		"INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "CREATE", "TRUNCATE",
		"REPLACE", "ATTACH", "DETACH", "PRAGMA", "VACUUM", "REINDEX", "GRANT",
		"REVOKE", "EXEC", "EXECUTE", "CALL", "COPY", "LOAD_EXTENSION", "INTO",
	}
	res := make([]*regexp.Regexp, 0, len(keywords))
	for _, kw := range keywords {
		res = append(res, regexp.MustCompile(`(?i)\b`+kw+`\b`))
	}
	return res
}()

// callerIsAdmin reports whether the MCP caller is a gateway administrator.
//
// Every admin-gated tool uses this single predicate. The transport-resolved caller
// takes precedence (it cannot be spoofed by tool arguments); fallback key sources
// apply only to in-process invocations without an HTTP request.
func (h *Handler) callerIsAdmin(ctx context.Context, args map[string]interface{}) bool {
	if h.repo == nil {
		return false
	}
	// Open development mode: no API key has ever been registered, so no tenant
	// boundary exists to protect and the MCP transport admits anonymous callers.
	// Once a key exists the transport requires one, and this gate then requires it
	// to belong to an administrator.
	if h.repo.CountAPIKeys() == 0 {
		return true
	}
	if caller := callerFromContext(ctx); caller != nil {
		if caller.Record != nil {
			return strings.EqualFold(caller.Record.UserRole, "admin")
		}
		return false
	}
	key := ""
	if ctx != nil {
		key, _ = ctx.Value(contextKeyCallerKey).(string)
	}
	if strings.TrimSpace(key) == "" && args != nil {
		key, _ = args["api_key"].(string)
	}
	return h.callerIsAdminForKey(key)
}

// tenantMCPTools are the tools any authenticated API key may call. Every other
// tool - infrastructure disclosure, SQL reflection, and every tool served by an
// external MCP server - requires a gateway administrator.
var tenantMCPTools = map[string]bool{
	"airoute_search_skills":      true,
	"airoute_inspect_skill":      true,
	"airoute_get_skill_manifest": true,
	"airoute_data_redact":        true,
	"airoute_sql_security_check": true,
	"airoute_optimize_prompt":    true,
	"airoute_query_logs":         true,
	"airoute_chat":               true,
	"airoute_get_current_time":   true,
	"airoute_calc_eval":          true,
	"sequentialthinking":         true,
}

// requiresMCPAdmin reports whether a tool requires gateway-admin authority.
func requiresMCPAdmin(name string) bool {
	return !tenantMCPTools[name]
}

// callerIsAdminForKey resolves admin authority for a raw API key, which is how
// out-of-band callers (the stdio adapter, an explicit tool argument) present
// their credential.
func (h *Handler) callerIsAdminForKey(key string) bool {
	if h.repo == nil || strings.TrimSpace(key) == "" {
		return false
	}
	rec, err := h.repo.GetAPIKeyByKey(key)
	if err != nil || rec == nil || strings.TrimSpace(rec.UserRole) == "" {
		return false
	}
	// The transport already joined the owner row; only re-read when the role is
	// missing so the common path costs no extra query.
	if strings.EqualFold(rec.UserRole, "admin") {
		return true
	}
	user, err := h.repo.GetUserByID(rec.UserID)
	if err != nil || user == nil {
		return false
	}
	return strings.EqualFold(user.Role, "admin")
}

// validateMCPReadQuery enforces the read-only, allowlisted subset of SQL the
// MCP tools may execute. It fails closed: anything it cannot prove is a single
// read-only statement over an allowlisted table is rejected.
func validateMCPReadQuery(query string) (string, error) {
	clean := strings.TrimSpace(query)
	if clean == "" {
		return "", fmt.Errorf("parameter 'query' is required")
	}
	if len(clean) > 8192 {
		return "", fmt.Errorf("query is too long")
	}

	// Strip comments before validating so `DELETE/**/FROM` and a newline-hidden
	// `-- \n DROP` cannot evade the keyword scan.
	stripped := mcpSQLBlockCommentRe.ReplaceAllString(clean, " ")
	stripped = mcpSQLLineCommentRe.ReplaceAllString(stripped, " ")
	stripped = strings.TrimSpace(stripped)

	// Exactly one statement. A single trailing semicolon is tolerated.
	statement := strings.TrimSpace(strings.TrimSuffix(stripped, ";"))
	if strings.Contains(statement, ";") {
		return "", fmt.Errorf("multiple SQL statements are not allowed")
	}
	if statement == "" {
		return "", fmt.Errorf("parameter 'query' is required")
	}

	upper := strings.ToUpper(statement)
	readOnlyPrefix := false
	for _, prefix := range []string{"SELECT", "WITH", "EXPLAIN"} {
		if strings.HasPrefix(upper, prefix) {
			readOnlyPrefix = true
			break
		}
	}
	if !readOnlyPrefix {
		return "", fmt.Errorf("only SELECT, WITH and EXPLAIN queries are allowed")
	}

	for _, re := range mcpSQLDeniedKeywordRes {
		if re.MatchString(statement) {
			return "", fmt.Errorf("query contains disallowed keyword")
		}
	}
	if mcpSQLDeniedFuncsRe.MatchString(statement) {
		return "", fmt.Errorf("query contains disallowed function")
	}
	if name := mcpSQLSensitiveTables.FindString(statement); name != "" {
		return "", fmt.Errorf("table '%s' is not available to MCP SQL tools", strings.ToLower(name))
	}
	if hasFromCommaJoin(statement) {
		return "", fmt.Errorf("comma joins are not allowed; use explicit JOIN")
	}
	if err := validateMCPTableRefs(statement); err != nil {
		return "", err
	}
	return statement, nil
}

func validateMCPTableRefs(statement string) error {
	refs := mcpSQLFromJoinRe.FindAllStringSubmatch(statement, -1)
	if len(refs) == 0 {
		return fmt.Errorf("query must read from an allowlisted table")
	}
	// Common table expressions defined by the query itself are allowed as read
	// sources, while every table their bodies read is checked below.
	cteNames := map[string]bool{}
	for _, m := range mcpSQLCTENameRe.FindAllStringSubmatch(statement, -1) {
		cteNames[strings.ToLower(m[1])] = true
	}
	for _, m := range refs {
		name := strings.ToLower(strings.Trim(m[1], "\"`."))
		if idx := strings.LastIndex(name, "."); idx >= 0 {
			name = strings.Trim(name[idx+1:], "\"`")
		}
		if !mcpSafeTables[name] && !cteNames[name] {
			return fmt.Errorf("table '%s' is not available to MCP SQL tools", name)
		}
	}
	return nil
}

// hasFromCommaJoin rejects implicit comma joins inside any FROM clause at any
// parenthesis depth after blanking single-quoted SQL string literals.
func hasFromCommaJoin(statement string) bool {
	cleaned := stripSQLSingleQuotedStrings(statement)
	return checkFromCommaAtDepth(cleaned)
}

func stripSQLSingleQuotedStrings(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	inSingle := false
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if inSingle {
			if ch == '\'' {
				if i+1 < len(s) && s[i+1] == '\'' {
					i++
					continue
				}
				inSingle = false
			}
			b.WriteByte(' ')
			continue
		}
		if ch == '\'' {
			inSingle = true
			b.WriteByte(' ')
			continue
		}
		b.WriteByte(ch)
	}
	return b.String()
}

func checkFromCommaAtDepth(s string) bool {
	var top strings.Builder
	depth := 0
	subStart := -1
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '(':
			if depth == 0 {
				subStart = i + 1
				top.WriteByte(' ')
			}
			depth++
		case ')':
			if depth > 0 {
				depth--
				if depth == 0 && subStart >= 0 {
					if checkFromCommaAtDepth(s[subStart:i]) {
						return true
					}
					subStart = -1
				}
			}
		default:
			if depth == 0 {
				top.WriteByte(s[i])
			}
		}
	}
	return hasTopLevelFromComma(top.String())
}

func hasTopLevelFromComma(s string) bool {
	tokens := strings.FieldsFunc(strings.ToUpper(s), func(r rune) bool {
		return r == ' ' || r == '\t' || r == '\n' || r == '\r'
	})
	inFrom := false
	for _, raw := range tokens {
		tok := strings.TrimRight(raw, ",")
		switch tok {
		case "FROM":
			inFrom = true
			continue
		case "WHERE", "GROUP", "HAVING", "ORDER", "LIMIT", "OFFSET", "UNION", "INTERSECT", "EXCEPT", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL", "ON", "USING", "WINDOW", "FETCH":
			inFrom = false
			continue
		}
		if inFrom && strings.Contains(raw, ",") {
			return true
		}
	}
	return false
}
