package storage

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"
)

func readClosing(tx *Tx, channel, period string) (*ClosingStatement, error) {
	s := &ClosingStatement{Channel: channel, Period: period, Rows: []*ClosingRow{}, Totals: map[string]ClosingAmount{}}
	var raw string
	err := tx.QueryRow("SELECT statement_json FROM supplier_closing_periods WHERE channel=? AND period=?", channel, period).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if raw != "" {
		err = json.Unmarshal([]byte(raw), s)
	}
	return s, err
}

func (r *Repository) Closing(ctx context.Context, channel, period string) (*ClosingStatement, error) {
	if !validClosingPeriod(channel, period) {
		return nil, invalidClosing
	}
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	s, err := readClosing(tx, channel, period)
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query("SELECT event_json FROM supplier_closing_events WHERE channel=? AND period=? AND revision<=? ORDER BY revision DESC", channel, period, s.Revision)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var raw string
		var e ClosingEvent
		if err = rows.Scan(&raw); err != nil {
			return nil, err
		}
		if err = json.Unmarshal([]byte(raw), &e); err != nil {
			return nil, err
		}
		s.Events = append(s.Events, e)
	}
	return s, rows.Err()
}

func (r *Repository) ApplyClosing(ctx context.Context, channel, period, actor string, a ClosingAction) error {
	if !validClosingPeriod(channel, period) || !validClosingText(actor, 256) || len(a.Reason) > 1024 || len(a.Reference) > 256 || len(a.ID) > 64 || len(a.Source) > 7 {
		return invalidClosing
	}
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	_, err = tx.Exec(`INSERT INTO supplier_closing_periods(channel,period) VALUES(?,?) ON CONFLICT DO NOTHING`, channel, period)
	if err != nil {
		return err
	}
	// The conditional update serializes imports and approvals on both dialects.
	res, err := tx.Exec(`UPDATE supplier_closing_periods SET revision=revision+1 WHERE channel=? AND period=? AND revision=?`, channel, period, a.Revision)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return ErrClosingConflict
	}
	s, err := readClosing(tx, channel, period)
	if err != nil {
		return err
	}
	e := ClosingEvent{ClosingAction: a, Actor: actor, At: time.Now().UTC().Format(time.RFC3339Nano)}
	if err = r.changeClosing(tx, s, &e); err != nil {
		return err
	}
	if err = s.total(); err != nil {
		return err
	}
	s.Revision++
	e.Revision = s.Revision
	body, err := json.Marshal(s)
	if err != nil {
		return err
	}
	event, err := json.Marshal(e)
	if err != nil {
		return err
	}
	_, err = tx.Exec("UPDATE supplier_closing_periods SET statement_json=? WHERE channel=? AND period=?", string(body), channel, period)
	if err != nil {
		return err
	}
	_, err = tx.Exec("INSERT INTO supplier_closing_events(channel,period,revision,event_json) VALUES(?,?,?,?)", channel, period, s.Revision, string(event))
	if err != nil {
		return err
	}
	return tx.Commit()
}

func insertClosingEntry(tx *Tx, s *ClosingStatement, e ClosingEntry, ev *ClosingEvent) error {
	raw, err := json.Marshal(e)
	if err != nil {
		return err
	}
	res, err := tx.Exec(`INSERT INTO supplier_closing_entries(channel,period,reference,entry_json) VALUES(?,?,?,?) ON CONFLICT DO NOTHING`, s.Channel, s.Period, e.Reference, string(raw))
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 1 {
		ev.Added++
		return nil
	}
	var period, old string
	err = tx.QueryRow("SELECT period,entry_json FROM supplier_closing_entries WHERE channel=? AND reference=?", s.Channel, e.Reference).Scan(&period, &old)
	if err != nil {
		return err
	}
	if period != s.Period || old != string(raw) || e.Kind != "bill" {
		return ClosingError("账单明细号已被占用或该行已冲正")
	}
	ev.Duplicates++
	return nil
}
