package dbengine

import (
	"fmt"
	"strings"
)

// Rebind adapts ANSI SQL queries containing '?' placeholders to the target
// database dialect ($1, $2, ILIKE, and INSERT ... ON CONFLICT DO NOTHING for
// PostgreSQL).
func Rebind(dialect, query string) string {
	if dialect != "postgres" {
		return query
	}
	rebound := rebindPlaceholders(query)
	rebound = RewriteLikeToILike(rebound)
	return convertInsertOrIgnore(rebound)
}

func rebindPlaceholders(query string) string {
	var buf strings.Builder
	buf.Grow(len(query) + 8)
	argIdx := 1
	inString := false
	for i := 0; i < len(query); i++ {
		c := query[i]
		if c == '\'' {
			inString = !inString
			buf.WriteByte(c)
			continue
		}
		if c == '?' && !inString {
			buf.WriteString(fmt.Sprintf("$%d", argIdx))
			argIdx++
			continue
		}
		buf.WriteByte(c)
	}
	return buf.String()
}

// convertInsertOrIgnore rewrites SQLite's "INSERT OR IGNORE INTO" to
// PostgreSQL's "INSERT INTO ... ON CONFLICT DO NOTHING", placing the conflict
// clause before any top-level RETURNING clause or trailing semicolon.
func convertInsertOrIgnore(query string) string {
	idx := findKeywordOutsideStrings(query, "INSERT OR IGNORE INTO")
	if idx < 0 {
		return query
	}
	rewritten := query[:idx] + "INSERT INTO" + query[idx+len("INSERT OR IGNORE INTO"):]
	if findKeywordOutsideStrings(rewritten, "ON CONFLICT") >= 0 {
		return rewritten
	}
	insertAt := findInsertBeforeReturningOrSemicolon(rewritten)
	prefix := strings.TrimRight(rewritten[:insertAt], " \t\n\r")
	suffix := rewritten[insertAt:]
	if suffix != "" && !strings.HasPrefix(suffix, ";") && !strings.HasPrefix(suffix, " ") && !strings.HasPrefix(suffix, "\n") && !strings.HasPrefix(suffix, "\t") {
		suffix = " " + suffix
	}
	return prefix + " ON CONFLICT DO NOTHING" + suffix
}

func findInsertBeforeReturningOrSemicolon(query string) int {
	inString := false
	for i := 0; i < len(query); i++ {
		ch := query[i]
		if ch == '\'' {
			inString = !inString
			continue
		}
		if inString {
			continue
		}
		if ch == ';' {
			return i
		}
		if matchKeywordAt(query, i, "RETURNING") {
			return i
		}
	}
	return len(query)
}

func findKeywordOutsideStrings(query, keyword string) int {
	inString := false
	for i := 0; i < len(query); i++ {
		ch := query[i]
		if ch == '\'' {
			inString = !inString
			continue
		}
		if !inString && matchKeywordAt(query, i, keyword) {
			return i
		}
	}
	return -1
}

func matchKeywordAt(query string, pos int, keyword string) bool {
	end := pos + len(keyword)
	if end > len(query) || !strings.EqualFold(query[pos:end], keyword) {
		return false
	}
	prevOK := pos == 0 || isSQLBoundary(query[pos-1])
	nextOK := end == len(query) || isSQLBoundary(query[end])
	return prevOK && nextOK
}

// RewriteLikeToILike converts the SQL LIKE operator to PostgreSQL's ILIKE while
// leaving string literals intact.
func RewriteLikeToILike(query string) string {
	var out strings.Builder
	out.Grow(len(query) + 8)
	inString := false
	for i := 0; i < len(query); i++ {
		ch := query[i]
		if ch == '\'' {
			inString = !inString
			out.WriteByte(ch)
			continue
		}
		if !inString && (ch == 'L' || ch == 'l') && matchKeywordAt(query, i, "LIKE") {
			out.WriteString("ILIKE")
			i += 3
			continue
		}
		out.WriteByte(ch)
	}
	return out.String()
}

func isSQLBoundary(b byte) bool {
	switch b {
	case ' ', '\t', '\n', '\r', '(', ')', ',', '=', '<', '>', '!', '+', '-', '*', '/', ';':
		return true
	}
	return false
}
