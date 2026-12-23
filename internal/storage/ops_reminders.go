package storage

import (
	"context"
	"time"
)

func (r *Repository) SetOpsRenewal(ctx context.Context, id int64, date string) (bool, error) {
	res, err := r.db.ExecContext(ctx, `INSERT INTO ops_customer_reminders(user_id,renewal)
SELECT id,? FROM users WHERE id=? AND role='user' AND status='active'
ON CONFLICT(user_id) DO UPDATE SET renewal=excluded.renewal`, date, id)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

// The unique notification ID makes concurrent workers and replays harmless.
// Only a verified personal key owner can receive a private budget notification.
func (r *Repository) OpsReminders(ctx context.Context, now time.Time) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO notifications(id,kind,title,content,level,recipient_user_id,created_at)
SELECT 'ops_budget_'||CAST(a.id AS TEXT),'message','个人密钥额度提醒',
'密钥 #'||CAST(k.id AS TEXT)||' 预算已使用至少 90%，请检查用量和预算。','warning',u.id,?
FROM ops_alerts a JOIN api_keys k ON k.id=a.subject JOIN users u ON u.id=k.user_id
OR (COALESCE(k.user_id,0)=0 AND k.tenant_id<>'' AND k.tenant_id=u.username)
WHERE a.kind='budget' AND a.resolved=0 AND k.status='active' AND u.status='active' AND u.role='user'
AND k.budget_units>0 AND k.used_cost_units>=k.budget_units-k.budget_units/10
AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.id='ops_budget_'||CAST(a.id AS TEXT))
ON CONFLICT(id) DO NOTHING`, r.dialectTimePrecise(now))
	if err != nil {
		return err
	}
	_, err = r.db.ExecContext(ctx, `INSERT INTO notifications(id,kind,title,content,level,recipient_user_id,created_at)
SELECT 'ops_renew_'||CAST(u.id AS TEXT)||'_'||m.renewal,'message','续费提醒',
'您的续费日期为 '||m.renewal||'，请及时联系管理员办理续费。','warning',u.id,?
FROM ops_customer_reminders m JOIN users u ON u.id=m.user_id
WHERE u.role='user' AND u.status='active' AND m.renewal<>'' AND m.renewal<=?
AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.id='ops_renew_'||CAST(u.id AS TEXT)||'_'||m.renewal)
ON CONFLICT(id) DO NOTHING`, r.dialectTimePrecise(now), now.UTC().AddDate(0, 0, 7).Format(time.DateOnly))
	return err
}
