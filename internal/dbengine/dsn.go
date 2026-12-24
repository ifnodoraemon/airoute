package dbengine

import (
	"net/url"
	"regexp"
	"strings"
)

// keywordDSNPasswordPattern matches the credential keys of a libpq keyword/value
// DSN, in both the `password=secret` and `password='secret with spaces'` forms.
var keywordDSNPasswordPattern = regexp.MustCompile(`(?i)\b((?:ssl)?password\s*=\s*)(?:'[^']*'|"[^"]*"|[^\s]+)`)

// RedactDSN removes credentials from a database DSN before it is logged.
func RedactDSN(dsn string) string {
	if dsn == "" {
		return dsn
	}
	lower := strings.ToLower(dsn)
	if strings.HasPrefix(lower, "postgres://") || strings.HasPrefix(lower, "postgresql://") {
		u, err := url.Parse(dsn)
		if err != nil {
			return keywordDSNPasswordPattern.ReplaceAllString(dsn, "${1}REDACTED")
		}
		if u.User != nil {
			if _, hasPassword := u.User.Password(); hasPassword {
				u.User = url.UserPassword(u.User.Username(), "REDACTED")
			}
		}
		if q := u.Query(); q.Get("password") != "" {
			q.Set("password", "REDACTED")
			u.RawQuery = q.Encode()
		}
		return u.String()
	}
	return keywordDSNPasswordPattern.ReplaceAllString(dsn, "${1}REDACTED")
}
