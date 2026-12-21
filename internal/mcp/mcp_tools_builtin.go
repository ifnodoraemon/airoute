package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *Handler) executeBuiltinUtilityTools(ctx context.Context, name string, args map[string]interface{}) (string, bool, bool) {
	switch name {
	case "airoute_get_current_time":
		return toolGetCurrentTime()
	case "airoute_calc_eval":
		return toolCalcEval(args)
	case "read_query":
		return h.executeMCPReadQuery(ctx, args)
	case "list_tables":
		return h.toolListTables(ctx, args)
	case "describe_table":
		return h.toolDescribeTable(ctx, args)
	case "sequentialthinking":
		return toolSequentialThinking(args)
	default:
		return "", false, false
	}
}

func toolGetCurrentTime() (string, bool, bool) {
	cst := time.FixedZone("CST", 8*3600)
	now := time.Now().In(cst)
	hourMinute := now.Format("15:04")
	isWeekend := now.Weekday() == time.Saturday || now.Weekday() == time.Sunday
	isOffPeak := isWeekend || (hourMinute >= "00:00" && hourMinute < "08:30")
	status := "Off-peak half-price billing is active"
	if !isOffPeak {
		status = "Standard pricing is active"
	}
	info := gin.H{
		"timestamp":    now.Unix(),
		"datetime_cst": now.Format("2006-01-02 15:04:05"),
		"weekday":      now.Weekday().String(),
		"timezone":     "CST (UTC+8)",
		"is_weekend":   isWeekend,
		"is_off_peak":  isOffPeak,
		"status":       status,
	}
	b, _ := json.MarshalIndent(info, "", "  ")
	return string(b), false, true
}

func toolCalcEval(args map[string]interface{}) (string, bool, bool) {
	expr, _ := args["expression"].(string)
	if expr == "" {
		return "Error: parameter 'expression' is required", true, true
	}
	val, err := evalSimpleMath(expr)
	if err != nil {
		return fmt.Sprintf("Calculation error: %v", err), true, true
	}
	b, _ := json.MarshalIndent(gin.H{"expression": expr, "result": val}, "", "  ")
	return string(b), false, true
}

func (h *Handler) toolListTables(ctx context.Context, args map[string]interface{}) (string, bool, bool) {
	if h.repo == nil || h.repo.GetDB() == nil {
		return "Database repository not initialized", true, true
	}
	if !h.callerIsAdmin(ctx, args) {
		return "Security violation: SQL reflection tools are restricted to gateway administrators", true, true
	}
	db := h.repo.GetDB()
	query := "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
	if db.Dialect() == "postgres" {
		query = "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
	}
	rows, err := db.Query(query)
	if err != nil {
		return fmt.Sprintf("Failed to list tables: %v", err), true, true
	}
	defer rows.Close()
	var tables []string
	for rows.Next() {
		var tbl string
		if err := rows.Scan(&tbl); err == nil && mcpSafeTables[strings.ToLower(tbl)] {
			tables = append(tables, tbl)
		}
	}
	b, _ := json.MarshalIndent(gin.H{
		"dialect": db.Dialect(),
		"tables":  tables,
		"status":  "connected",
		"note":    "Only non-sensitive gateway tables are exposed to MCP SQL tools",
	}, "", "  ")
	return string(b), false, true
}

type mcpColumnMeta struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Nullable bool   `json:"nullable"`
}

func (h *Handler) toolDescribeTable(ctx context.Context, args map[string]interface{}) (string, bool, bool) {
	if h.repo == nil || h.repo.GetDB() == nil {
		return "Database repository not initialized", true, true
	}
	if !h.callerIsAdmin(ctx, args) {
		return "Security violation: SQL reflection tools are restricted to gateway administrators", true, true
	}
	tableName := strings.TrimSpace(fmt.Sprint(args["table_name"]))
	if raw, ok := args["table_name"].(string); ok {
		tableName = strings.TrimSpace(raw)
	} else {
		tableName = ""
	}
	if tableName == "" {
		return "Error: parameter 'table_name' is required", true, true
	}
	if !mcpSQLIdentRe.MatchString(tableName) || !mcpSafeTables[strings.ToLower(tableName)] {
		return fmt.Sprintf("Security violation: table '%s' is not available to MCP SQL tools", tableName), true, true
	}
	cols := loadMCPTableColumns(h.repo.GetDB(), tableName)
	b, _ := json.MarshalIndent(gin.H{"table": tableName, "columns": cols}, "", "  ")
	return string(b), false, true
}

func loadMCPTableColumns(db *storage.DB, tableName string) []mcpColumnMeta {
	var cols []mcpColumnMeta
	if db.Dialect() == "postgres" {
		rows, err := db.Query(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = ? ORDER BY ordinal_position`, tableName)
		if err != nil {
			return cols
		}
		defer rows.Close()
		for rows.Next() {
			var c mcpColumnMeta
			var isNull string
			if err := rows.Scan(&c.Name, &c.Type, &isNull); err == nil {
				c.Nullable = strings.EqualFold(isNull, "YES")
				cols = append(cols, c)
			}
		}
		return cols
	}
	rows, err := db.Query(fmt.Sprintf(`PRAGMA table_info("%s")`, tableName))
	if err != nil {
		return cols
	}
	defer rows.Close()
	for rows.Next() {
		var cid, notNull, pk int
		var name, colType string
		var dflt interface{}
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dflt, &pk); err == nil {
			cols = append(cols, mcpColumnMeta{Name: name, Type: colType, Nullable: notNull == 0})
		}
	}
	return cols
}

func toolSequentialThinking(args map[string]interface{}) (string, bool, bool) {
	thought, _ := args["thought"].(string)
	thoughtNum, _ := args["thoughtNumber"].(float64)
	totalThoughts, _ := args["totalThoughts"].(float64)
	if thought == "" {
		return "Error: parameter 'thought' is required", true, true
	}
	if totalThoughts <= 0 {
		totalThoughts = 1
	}
	b, _ := json.MarshalIndent(gin.H{
		"thought":        thought,
		"thought_number": int(thoughtNum),
		"total_thoughts": int(totalThoughts),
	}, "", "  ")
	return string(b), false, true
}

func (h *Handler) executeMCPReadQuery(ctx context.Context, args map[string]interface{}) (string, bool, bool) {
	if h.repo == nil || h.repo.GetDB() == nil {
		return "Database repository not initialized", true, true
	}
	if !h.callerIsAdmin(ctx, args) {
		return "Security violation: SQL reflection tools are restricted to gateway administrators", true, true
	}
	rawQuery, _ := args["query"].(string)
	query, err := validateMCPReadQuery(rawQuery)
	if err != nil {
		return "Security violation: " + err.Error(), true, true
	}
	queryCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	rows, err := h.repo.GetDB().QueryContext(queryCtx, query)
	if err != nil {
		return fmt.Sprintf("Query execution failed: %v", err), true, true
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		return fmt.Sprintf("Failed to fetch column metadata: %v", err), true, true
	}
	resultRows, err := scanMCPQueryRows(rows, cols, 100)
	if err != nil {
		return fmt.Sprintf("Row scan error: %v", err), true, true
	}
	b, _ := json.MarshalIndent(gin.H{
		"query":          query,
		"columns":        cols,
		"rows":           resultRows,
		"row_count":      len(resultRows),
		"security_audit": "PASSED (Read-only query validated)",
	}, "", "  ")
	return string(b), false, true
}

func scanMCPQueryRows(rows interface {
	Next() bool
	Scan(...any) error
	Err() error
}, cols []string, limit int) ([][]interface{}, error) {
	var resultRows [][]interface{}
	for rows.Next() {
		vals := make([]interface{}, len(cols))
		valPtrs := make([]interface{}, len(cols))
		for i := range vals {
			valPtrs[i] = &vals[i]
		}
		if err := rows.Scan(valPtrs...); err != nil {
			return nil, err
		}
		rowList := make([]interface{}, len(cols))
		for i, v := range vals {
			if b, ok := v.([]byte); ok {
				rowList[i] = string(b)
			} else {
				rowList[i] = v
			}
		}
		resultRows = append(resultRows, rowList)
		if len(resultRows) >= limit {
			break
		}
	}
	return resultRows, rows.Err()
}
