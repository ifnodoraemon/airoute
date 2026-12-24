package storage

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type ClosingError string

func (e ClosingError) Error() string { return string(e) }

const ErrClosingConflict ClosingError = "账期已变更或锁定，请刷新后重试"
const invalidClosing ClosingError = "请检查渠道、账期、金额、凭据和操作状态"

var closingCurrency = regexp.MustCompile("^[A-Z]{3}$")
var closingDecimal = regexp.MustCompile(`^-?[0-9]{1,10}(\.[0-9]{1,9})?$`)

// ClosingAmount is decimal on the wire and integer nanounits in memory.
type ClosingAmount int64

func (a ClosingAmount) String() string {
	n := int64(a)
	sign := ""
	if n < 0 {
		sign = "-"
		n = -n
	}
	return sign + strings.TrimRight(strings.TrimRight(fmt.Sprintf("%d.%09d", n/UnitsPerCurrency, n%UnitsPerCurrency), "0"), ".")
}
func (a ClosingAmount) MarshalJSON() ([]byte, error) { return json.Marshal(a.String()) }
func (a *ClosingAmount) UnmarshalJSON(raw []byte) error {
	var s string
	if json.Unmarshal(raw, &s) != nil {
		return invalidClosing
	}
	v, err := ParseClosingAmount(s)
	*a = v
	return err
}
func ParseClosingAmount(s string) (ClosingAmount, error) {
	if !closingDecimal.MatchString(s) {
		return 0, invalidClosing
	}
	whole, frac, _ := strings.Cut(strings.TrimPrefix(s, "-"), ".")
	n, err := strconv.ParseInt(whole+(frac + "000000000")[:9], 10, 64)
	if err != nil {
		return 0, invalidClosing
	}
	if s[0] == '-' {
		n = -n
	}
	return ClosingAmount(n), nil
}
func closingSum(a, b ClosingAmount) (ClosingAmount, error) {
	n := a + b
	if b > 0 && n < a || b < 0 && n > a || n == -1<<63 {
		return 0, ClosingError("金额汇总超出范围")
	}
	return n, nil
}

type ClosingEntry struct {
	Reference string        `json:"reference"`
	Model     string        `json:"model"`
	Currency  string        `json:"currency"`
	Amount    ClosingAmount `json:"amount"`
	Kind      string        `json:"kind"`
	Source    string        `json:"source,omitempty"`
	SourceID  string        `json:"source_id,omitempty"`
	Reason    string        `json:"reason,omitempty"`
	Creator   string        `json:"creator,omitempty"`
}
type ClosingRow struct {
	ID              string         `json:"id"`
	Model           string         `json:"model"`
	Currency        string         `json:"currency"`
	Calls           int64          `json:"calls"`
	EstimatedCalls  int64          `json:"estimated_calls"`
	MissingSnapshot int64          `json:"missing_snapshot"`
	Missing         int64          `json:"missing"`
	Expected        *ClosingAmount `json:"expected"`
	Billed          *ClosingAmount `json:"billed"`
	Difference      *ClosingAmount `json:"difference"`
	Payable         *ClosingAmount `json:"payable"`
	Entries         []ClosingEntry `json:"entries"`
	Status          string         `json:"status"`
	Reason          string         `json:"reason"`
	Maker           string         `json:"maker"`
	Reviewer        string         `json:"reviewer"`
	Review          string         `json:"review"`
}
type ClosingStatement struct {
	Channel  string                   `json:"channel"`
	Period   string                   `json:"period"`
	Revision int64                    `json:"revision"`
	Locked   bool                     `json:"locked"`
	ClosedBy string                   `json:"closed_by,omitempty"`
	ClosedAt string                   `json:"closed_at,omitempty"`
	Receipt  string                   `json:"receipt,omitempty"`
	Rows     []*ClosingRow            `json:"rows"`
	Totals   map[string]ClosingAmount `json:"totals"`
	Events   []ClosingEvent           `json:"events,omitempty"`
}
type ClosingAction struct {
	Model     string         `json:"model,omitempty"`
	Currency  string         `json:"currency,omitempty"`
	Action    string         `json:"action"`
	Revision  int64          `json:"revision"`
	ID        string         `json:"id"`
	Amount    *ClosingAmount `json:"amount"`
	Reason    string         `json:"reason"`
	Source    string         `json:"source"`
	Reference string         `json:"reference"`
	Entries   []ClosingEntry `json:"-"`
}
type ClosingEvent struct {
	ClosingAction
	Actor      string `json:"actor"`
	At         string `json:"at"`
	Added      int    `json:"added"`
	Duplicates int    `json:"duplicates"`
}

func validClosingText(s string, n int) bool {
	return strings.TrimSpace(s) != "" && len(s) <= n && strings.IndexFunc(s, unicode.IsControl) < 0
}
func validClosingPeriod(channel, period string) bool {
	_, err := time.Parse("2006-01", period)
	return err == nil && period >= "1970-01" && validClosingText(channel, 256)
}
func (s *ClosingStatement) row(id string) (*ClosingRow, error) {
	for _, row := range s.Rows {
		if row.ID == id {
			return row, nil
		}
	}
	return nil, ClosingError("账单行不存在，请刷新")
}
