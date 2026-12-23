package storage

import (
	"context"
	"math"
	"sort"
	"time"
)

type OpsCustomer struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Current  int64  `json:"current"`
	Previous int64  `json:"previous"`
	Renewal  string `json:"renewal"`
	Reminded bool   `json:"reminded"`
}

func (r *Repository) OpsCustomers(ctx context.Context, now time.Time) ([]OpsCustomer, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT u.id,u.username,COALESCE(t.recent,0),COALESCE(t.prior,0),COALESCE(m.renewal,''),
EXISTS(SELECT 1 FROM notifications n WHERE n.id='ops_renew_'||CAST(u.id AS TEXT)||'_'||m.renewal)
FROM users u LEFT JOIN ops_customer_reminders m ON m.user_id=u.id
LEFT JOIN (SELECT tenant_id,SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) recent,
SUM(CASE WHEN created_at<? THEN 1 ELSE 0 END) prior FROM usage_logs
WHERE created_at>=? AND created_at<? GROUP BY tenant_id) t ON t.tenant_id=u.username
WHERE u.status='active' AND u.role='user' ORDER BY u.username`,
		r.dialectTimePrecise(now.Add(-7*24*time.Hour)), r.dialectTimePrecise(now.Add(-7*24*time.Hour)),
		r.dialectTimePrecise(now.Add(-14*24*time.Hour)), r.dialectTimePrecise(now))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []OpsCustomer{}
	for rows.Next() {
		var c OpsCustomer
		if err = rows.Scan(&c.ID, &c.Name, &c.Current, &c.Previous, &c.Renewal, &c.Reminded); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

type OpsChannel struct {
	Name     string   `json:"name"`
	Requests int64    `json:"requests"`
	Errors   int64    `json:"errors"`
	Outage   int64    `json:"outage_ms"`
	SLA      *float64 `json:"sla"`
	Quality  *float64 `json:"quality"`
	Latency  float64  `json:"latency_ms"`
}

func (r *Repository) OpsChannels(ctx context.Context, now time.Time) ([]OpsChannel, error) {
	start := now.Add(-7 * 24 * time.Hour)
	channels := map[string]*OpsChannel{}
	rows, err := r.db.QueryContext(ctx, `SELECT channel,COUNT(*),SUM(CASE WHEN `+usageLogErrorSQL+` THEN 1 ELSE 0 END),
COALESCE(SUM(duration_ms),0) FROM usage_logs WHERE created_at>=? AND created_at<? AND channel<>'' GROUP BY channel`,
		r.dialectTimePrecise(start), r.dialectTimePrecise(now))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		var total, failed int64
		var elapsed float64
		if err = rows.Scan(&name, &total, &failed, &elapsed); err != nil {
			return nil, err
		}
		name, _ = channelIdentity(name, "")
		if channels[name] == nil {
			channels[name] = &OpsChannel{Name: name}
		}
		c := channels[name]
		c.Requests += total
		c.Errors += failed
		c.Latency += elapsed
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	if err = r.opsOutages(ctx, channels, start.UnixMilli(), now.UnixMilli()); err != nil {
		return nil, err
	}
	out := make([]OpsChannel, 0, len(channels))
	for _, c := range channels {
		if c.Requests > 0 {
			sla := 100 * (1 - float64(c.Errors)/float64(c.Requests))
			c.Latency = math.Max(0, c.Latency/float64(c.Requests))
			quality := sla * (0.8 + 0.2*math.Max(0, 1-c.Latency/5000))
			c.SLA, c.Quality = &sla, &quality
		}
		out = append(out, *c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

func (r *Repository) opsOutages(ctx context.Context, channels map[string]*OpsChannel, start, end int64) error {
	rows, err := r.db.QueryContext(ctx, `SELECT c.name,COALESCE(a.started,0),COALESCE(a.resolved,0),COALESCE(a.sampled_at,0)
FROM channels c LEFT JOIN ops_alerts a ON a.subject=c.id AND a.kind='channel' AND a.started<?
AND (a.resolved>=? OR (a.resolved=0 AND a.sampled_at>=?)) ORDER BY c.name,a.started`, end, start, start)
	if err != nil {
		return err
	}
	defer rows.Close()
	last := map[string]int64{}
	for rows.Next() {
		var name string
		var from, to, sampled int64
		if err = rows.Scan(&name, &from, &to, &sampled); err != nil {
			return err
		}
		if channels[name] == nil {
			channels[name] = &OpsChannel{Name: name}
		}
		if from == 0 {
			continue
		}
		if to == 0 {
			to = sampled
			if end-sampled <= 30000 {
				to = end
			}
		}
		from = max(from, start, last[name])
		to = min(to, end)
		if to > from {
			channels[name].Outage += to - from
			last[name] = to
		}
	}
	return rows.Err()
}
