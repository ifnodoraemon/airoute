package storage

import (
	"reflect"
	"time"
)

func (r *Repository) changeClosing(tx *Tx, s *ClosingStatement, e *ClosingEvent) error {
	if s.Locked {
		if e.Action != "settle" || s.Receipt != "" || !validClosingText(e.Reference, 256) {
			return ErrClosingConflict
		}
		s.Receipt = e.Reference
		return nil
	}
	switch e.Action {
	case "import":
		if len(e.Entries) == 0 || len(e.Entries) > 5000 {
			return invalidClosing
		}
		for _, line := range e.Entries {
			if !validClosingText(line.Reference, 256) || !validClosingText(line.Model, 256) || !closingCurrency.MatchString(line.Currency) {
				return invalidClosing
			}
			bill := ClosingEntry{Reference: "bill/" + line.Reference, Model: line.Model, Currency: line.Currency, Amount: line.Amount, Kind: "bill"}
			if err := insertClosingEntry(tx, s, bill, e); err != nil {
				return err
			}
		}
	case "adjust", "reverse":
		if err := addClosingCorrection(tx, s, e); err != nil {
			return err
		}
	case "refresh", "lock":
	case "propose", "approve", "reject":
		return reviewClosing(s, e)
	default:
		return invalidClosing
	}
	rows, err := r.closingRows(tx, s)
	if err != nil {
		return err
	}
	if e.Action == "lock" {
		if s.Period >= time.Now().UTC().Format("2006-01") {
			return ClosingError("只能锁定已结束的 UTC 自然月")
		}
		if len(rows) == 0 || !reflect.DeepEqual(rows, s.Rows) {
			return ClosingError("请先生成月账单并刷新用量后复核")
		}
		for _, row := range rows {
			if row.Status != "matched" && row.Status != "approved" {
				return ClosingError("仍有差异或待审核记录")
			}
		}
		s.Locked, s.ClosedBy, s.ClosedAt = true, e.Actor, e.At
	}
	s.Rows = rows
	return nil
}

func reviewClosing(s *ClosingStatement, e *ClosingEvent) error {
	row, err := s.row(e.ID)
	if err != nil {
		return err
	}
	if !validClosingText(e.Reason, 1024) {
		return ClosingError("请填写处理或审核说明")
	}
	if e.Action == "propose" {
		if (row.Status != "difference" && row.Status != "rejected") || e.Amount == nil {
			return invalidClosing
		}
		if row.Currency == "" && *e.Amount != 0 {
			return ClosingError("币种未知，仅允许排除该行，实际应付请在供应商明细处理")
		}
		if len(row.Entries) == 1 && row.Entries[0].Kind != "bill" && *e.Amount != *row.Billed && *e.Amount != 0 {
			return ClosingError("调整或冲正仅可原额确认或按零排除")
		}
		row.Status, row.Maker, row.Payable, row.Reason = "pending", e.Actor, e.Amount, e.Reason
		row.Reviewer, row.Review = "", ""
		return nil
	}
	if row.Status != "pending" {
		return invalidClosing
	}
	if row.Maker == e.Actor {
		return ClosingError("请由另一名管理员审核")
	}
	row.Reviewer, row.Review = e.Actor, e.Reason
	row.Status = "approved"
	if e.Action == "reject" {
		row.Status = "rejected"
		row.Payable = nil
	}
	return nil
}

func addClosingCorrection(tx *Tx, s *ClosingStatement, e *ClosingEvent) error {
	if !validClosingPeriod(s.Channel, e.Source) || e.Source >= s.Period || !validClosingText(e.Reason, 1024) {
		return invalidClosing
	}
	source, err := readClosing(tx, s.Channel, e.Source)
	if err != nil {
		return err
	}
	if !source.Locked {
		return ClosingError("来源账期尚未锁定")
	}
	if e.Action == "adjust" && e.ID == "" {
		if !validClosingText(e.Model, 256) || !closingCurrency.MatchString(e.Currency) {
			return invalidClosing
		}
		entry := ClosingEntry{Model: e.Model, Currency: e.Currency, Source: e.Source, Kind: e.Action, Reason: e.Reason, Creator: e.Actor}
		return insertLateCharge(tx, s, entry, e)
	}
	row, err := source.row(e.ID)
	if err != nil {
		return err
	}
	if row.Currency == "" || row.Payable == nil {
		return invalidClosing
	}
	entry := ClosingEntry{Kind: e.Action, Model: row.Model, Currency: row.Currency, Source: e.Source, SourceID: e.ID, Reason: e.Reason, Creator: e.Actor}
	if e.Action == "reverse" {
		if *row.Payable == 0 {
			return invalidClosing
		}
		entry.Amount = -*row.Payable
		entry.Reference = "reverse/" + e.Source + "/" + e.ID
	} else {
		return insertLateCharge(tx, s, entry, e)
	}
	e.Amount = &entry.Amount
	e.Reference = entry.Reference
	return insertClosingEntry(tx, s, entry, e)
}

func insertLateCharge(tx *Tx, s *ClosingStatement, entry ClosingEntry, e *ClosingEvent) error {
	if !validClosingText(e.Reference, 256) || e.Amount == nil || *e.Amount == 0 {
		return invalidClosing
	}
	entry.Amount = *e.Amount
	entry.Reference = "adjust/" + e.Reference
	return insertClosingEntry(tx, s, entry, e)
}
