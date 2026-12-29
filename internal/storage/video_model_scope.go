package storage

import (
	"strings"
	"unicode/utf8"
)

// Match the data-plane model allowlist: empty or * allows all, an exact name
// matches literally, and prefix/* matches a literal prefix followed by /.
// Use substr rather than LIKE so %, _, and case do not widen access.
func videoModelScope(allowed []string) (string, []any) {
	if len(allowed) == 0 {
		return "", nil
	}
	clauses := make([]string, 0, len(allowed))
	args := make([]any, 0, len(allowed)*2)
	for _, name := range allowed {
		if name == "*" {
			return "", nil
		}
		if strings.HasSuffix(name, "/*") {
			prefix := strings.TrimSuffix(name, "*")
			clauses = append(clauses, "substr(v.model,1,?)=?")
			args = append(args, utf8.RuneCountInString(prefix), prefix)
		} else {
			clauses = append(clauses, "v.model=?")
			args = append(args, name)
		}
	}
	return " AND (" + strings.Join(clauses, " OR ") + ")", args
}
