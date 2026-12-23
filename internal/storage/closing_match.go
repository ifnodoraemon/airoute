package storage

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"time"
)

type closingGroups map[[3]string]*ClosingRow

func (g closingGroups) group(model, currency, ref string) *ClosingRow {
	k := [3]string{model, currency, ref}
	if g[k] == nil {
		g[k] = &ClosingRow{Model: model, Currency: currency, Status: "difference"}
	}
	return g[k]
}

func (g closingGroups) usage(r *Repository, tx *Tx, s *ClosingStatement) error {
	start, _ := time.Parse("2006-01", s.Period)
	end := start.AddDate(0, 1, 0)
	where := " AND channel=? AND created_at>=? AND created_at<?"
	if r.db.Dialect() != "postgres" {
		where = " AND channel=? AND datetime(created_at)>=datetime(?) AND datetime(created_at)<datetime(?)"
	}
	rows, err := tx.Query(supplierModelQuery(where, r.db.Dialect()), s.Channel, r.dialectTimePrecise(start), r.dialectTimePrecise(end))
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		_, m, err := scanSupplierModel(rows)
		if err != nil {
			return err
		}
		name := m.UpstreamModel
		if name == "" {
			name = m.Model
		} else {
			m.estimatePurchase(m.Quote, "CNY")
		}
		row := g.group(name, m.PurchaseCurrency, "")
		row.Calls += m.TotalRequests
		if m.UpstreamModel == "" {
			row.MissingSnapshot += m.TotalRequests
		}
		row.EstimatedCalls += m.EstimatedRequests
		if m.EstimatedCost == nil {
			row.Missing += m.TotalRequests
			row.Expected = nil
			continue
		}
		if row.Missing != 0 {
			continue
		}
		if *m.EstimatedCost >= float64(math.MaxInt64)/1e9 {
			return invalidClosing
		}
		if row.Expected == nil {
			row.Expected = new(ClosingAmount)
		}
		*row.Expected, err = closingSum(*row.Expected, ClosingAmount(ToUnits(*m.EstimatedCost)))
		if err != nil {
			return err
		}
	}
	return rows.Err()
}

func (g closingGroups) entries(tx *Tx, s *ClosingStatement) error {
	rows, err := tx.Query(`SELECT entry_json FROM supplier_closing_entries WHERE channel=? AND period=? ORDER BY reference`, s.Channel, s.Period)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var raw string
		var e ClosingEntry
		if err = rows.Scan(&raw); err != nil {
			return err
		}
		if err = json.Unmarshal([]byte(raw), &e); err != nil {
			return err
		}
		ref := ""
		if e.Kind != "bill" {
			ref = e.Reference
		}
		row := g.group(e.Model, e.Currency, ref)
		row.Entries = append(row.Entries, e)
		if row.Billed == nil {
			row.Billed = new(ClosingAmount)
		}
		*row.Billed, err = closingSum(*row.Billed, e.Amount)
		if err != nil {
			return err
		}
		if ref != "" {
			row.Status = "pending"
			row.Payable = row.Billed
			row.Reason = e.Reason
			row.Maker = e.Creator
		}
	}
	return rows.Err()
}

// The evidence key changes when new usage or bill lines arrive. Never carry
// approval over to different evidence, even when the net amount stays equal.
func (r *Repository) closingRows(tx *Tx, s *ClosingStatement) ([]*ClosingRow, error) {
	g := closingGroups{}
	if err := g.usage(r, tx, s); err != nil {
		return nil, err
	}
	if err := g.entries(tx, s); err != nil {
		return nil, err
	}
	prior := map[string]*ClosingRow{}
	for _, row := range s.Rows {
		prior[row.ID] = row
	}
	out := make([]*ClosingRow, 0, len(g))
	for _, row := range g {
		if row.Expected != nil && row.Billed != nil {
			diff, err := closingSum(*row.Billed, -*row.Expected)
			if err != nil {
				return nil, err
			}
			row.Difference = &diff
			if diff == 0 && row.EstimatedCalls == 0 {
				row.Status = "matched"
				row.Payable = row.Billed
			}
		}
		raw, err := json.Marshal(row)
		if err != nil {
			return nil, err
		}
		row.ID = fmt.Sprintf("%x", sha256.Sum256(raw))
		if old := prior[row.ID]; old != nil {
			row = old
		}
		out = append(out, row)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.Model != b.Model {
			return a.Model < b.Model
		}
		if a.Currency != b.Currency {
			return a.Currency < b.Currency
		}
		return a.ID < b.ID
	})
	return out, nil
}

func (s *ClosingStatement) total() error {
	s.Totals = map[string]ClosingAmount{}
	for _, row := range s.Rows {
		if row.Payable == nil || (row.Status != "matched" && row.Status != "approved") {
			continue
		}
		if row.Currency == "" {
			continue
		}
		sum, err := closingSum(s.Totals[row.Currency], *row.Payable)
		if err != nil {
			return err
		}
		s.Totals[row.Currency] = sum
	}
	return nil
}
