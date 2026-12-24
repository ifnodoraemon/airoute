package controlplane

import (
	"encoding/csv"
	"fmt"
	"io"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func parseClosingCSV(body io.Reader, channel, period string) ([]storage.ClosingEntry, error) {
	raw, err := io.ReadAll(io.LimitReader(body, supplierCSVMaxBytes+1))
	if err != nil || len(raw) > supplierCSVMaxBytes || !utf8.Valid(raw) {
		return nil, fmt.Errorf("请导入不超过 2 MiB 的 UTF-8 CSV 文件")
	}
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(raw), "\uFEFF")))
	header, err := reader.Read()
	if err != nil {
		return nil, fmt.Errorf("无法读取 CSV 表头")
	}
	cols := map[string]int{}
	for i, key := range header {
		key = strings.ToLower(strings.TrimSpace(key))
		if _, ok := cols[key]; ok {
			return nil, fmt.Errorf("重复的列名")
		}
		cols[key] = i
	}
	for _, key := range []string{"period", "channel", "line_id", "model", "currency", "amount"} {
		if _, ok := cols[key]; !ok {
			return nil, fmt.Errorf("缺少列 %s", key)
		}
	}
	var out []storage.ClosingEntry
	for i := 2; ; i++ {
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil || i > 5001 {
			return nil, fmt.Errorf("第 %d 行格式错误或超过 5000 行", i)
		}
		field := func(k string) string { return restoreCSVCell(strings.TrimSpace(row[cols[k]])) }
		if field("channel") != channel || field("period") != period {
			return nil, fmt.Errorf("第 %d 行渠道或账期不符", i)
		}
		amount, err := storage.ParseClosingAmount(field("amount"))
		if err != nil {
			return nil, fmt.Errorf("第 %d 行金额无效，最多九位小数", i)
		}
		out = append(out, storage.ClosingEntry{Reference: field("line_id"), Model: field("model"), Currency: strings.ToUpper(field("currency")), Amount: amount})
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("未找到供应商账单明细")
	}
	return out, nil
}

func closingValue(amount *storage.ClosingAmount) string {
	if amount == nil {
		return ""
	}
	return amount.String()
}

func exportClosing(c *gin.Context, s *storage.ClosingStatement) {
	c.Header("Content-Type", "text/csv; charset=utf-8")
	c.Header("Content-Disposition", "attachment; filename=supplier-closing-"+s.Period+".csv")
	_, _ = c.Writer.Write([]byte{0xef, 0xbb, 0xbf})
	w := csv.NewWriter(c.Writer)
	defer w.Flush()
	_ = w.Write([]string{"period", "channel", "revision", "locked", "closed_by", "closed_at", "receipt", "row_id", "model", "currency", "calls", "estimated_calls", "unpriced_calls", "missing_snapshot_calls", "estimated_cost", "billed", "difference", "payable", "status", "maker", "reason", "reviewer", "review", "references"})
	base := []string{s.Period, sanitizeCSVCell(s.Channel), strconv.FormatInt(s.Revision, 10), strconv.FormatBool(s.Locked), sanitizeCSVCell(s.ClosedBy), s.ClosedAt, sanitizeCSVCell(s.Receipt)}
	for _, r := range s.Rows {
		refs := []string{}
		for _, e := range r.Entries {
			refs = append(refs, e.Reference+" "+e.Amount.String()+" "+e.Source+" "+e.SourceID)
		}
		line := []string{r.ID, sanitizeCSVCell(r.Model), r.Currency, fmt.Sprint(r.Calls), fmt.Sprint(r.EstimatedCalls), fmt.Sprint(r.Missing), fmt.Sprint(r.MissingSnapshot), closingValue(r.Expected), closingValue(r.Billed), closingValue(r.Difference), closingValue(r.Payable), r.Status, sanitizeCSVCell(r.Maker), sanitizeCSVCell(r.Reason), sanitizeCSVCell(r.Reviewer), sanitizeCSVCell(r.Review), sanitizeCSVCell(strings.Join(refs, " | "))}
		_ = w.Write(append(base, line...))
	}
	for currency, total := range s.Totals {
		_ = w.Write(append(base, "", "", currency, "", "", "", "", "", "", "", total.String(), "total", "", "", "", "", ""))
	}
}
