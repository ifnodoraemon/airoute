package distributed

import (
	"context"
	"testing"
	"time"
)

// A nil or inactive client must make every cluster helper a harmless no-op:
// hundreds of call sites invoke them on every request without checking whether
// Redis is configured. These paths had no coverage because the unit suite only
// ever runs without Redis.
func TestInactiveClientHelpersAreNoOps(t *testing.T) {
	ctx := context.Background()
	for name, c := range map[string]*Client{"nil": nil, "inactive": {}} {
		t.Run(name, func(t *testing.T) {
			if c.IsActive() {
				t.Fatal("client must not report active")
			}
			if c.GetRDB() != nil {
				t.Fatal("GetRDB must be nil for an inactive client")
			}
			if ch, err := c.GetSessionChannel(ctx, "m", "s"); ch != "" || err != nil {
				t.Fatalf("GetSessionChannel = %q, %v; want empty nil", ch, err)
			}
			if err := c.SetSessionChannel(ctx, "m", "s", "ch", time.Minute); err != nil {
				t.Fatalf("SetSessionChannel: %v", err)
			}
			if err := c.DeleteSessionChannelIfMatches(ctx, "m", "s", "ch"); err != nil {
				t.Fatalf("DeleteSessionChannelIfMatches: %v", err)
			}
			if err := c.PublishReload(ctx, "test"); err != nil {
				t.Fatalf("PublishReload: %v", err)
			}
			c.SubscribeReload(func(string) {}, make(chan struct{}))
			if ok, err := c.AllowRPM(ctx, "k", 10); !ok || err != nil {
				t.Fatalf("AllowRPM = %v, %v; want true nil (no Redis = local mode)", ok, err)
			}
			if used, err := c.TPMUsed(ctx, "k"); used != 0 || err == nil {
				t.Fatalf("TPMUsed = %d, %v; want 0 and an inactive error", used, err)
			}
			if err := c.ConsumeTPM(ctx, "k", 5); err != nil {
				t.Fatalf("ConsumeTPM: %v", err)
			}
			// The stream helpers report "not active" errors, which the callers
			// treat as "fall back to the local path".
			if err := c.XAddLog(ctx, "stream", "data"); err == nil {
				t.Fatal("XAddLog on an inactive client must report not active")
			}
			if err := c.AckLogs(ctx, "stream", "group", "1-1"); err != nil {
				t.Fatalf("AckLogs: %v", err)
			}
			if err := c.EnsureConsumerGroup(ctx, "stream", "group"); err == nil {
				t.Fatal("EnsureConsumerGroup on an inactive client must report not active")
			}
			if _, err := c.ReadGroupLogs(ctx, "stream", "group", "consumer", 10, time.Second); err == nil {
				t.Fatal("ReadGroupLogs on an inactive client must report not active")
			}
			if _, err := c.ReadPendingPEL(ctx, "stream", "group", "consumer", 10); err == nil {
				t.Fatal("ReadPendingPEL on an inactive client must report not active")
			}
			if _, _, err := c.AutoClaimLogs(ctx, "stream", "group", "consumer", time.Second, "0", 10); err == nil {
				t.Fatal("AutoClaimLogs on an inactive client must report not active")
			}
			if err := c.TrimStreamBefore(ctx, "stream", "0"); err != nil {
				t.Fatalf("TrimStreamBefore: %v", err)
			}
			if id, err := c.MinPendingID(ctx, "stream", "group"); id != "" || err == nil {
				t.Fatalf("MinPendingID = %q, %v; want not-active error", id, err)
			}
			if err := c.DeadLetterLog(ctx, "stream", "1-1", "reason", "payload", 100); err == nil {
				t.Fatal("DeadLetterLog on an inactive client must report not active")
			}
			if _, err := c.ConsumerGroupStats(ctx, "stream", "group"); err == nil {
				t.Fatal("ConsumerGroupStats on an inactive client must report not active")
			}
			if _, err := c.ListConsumers(ctx, "stream", "group"); err == nil {
				t.Fatal("ListConsumers on an inactive client must report not active")
			}
			if err := c.DeleteConsumer(ctx, "stream", "group", "consumer"); err == nil {
				t.Fatal("DeleteConsumer on an inactive client must report not active")
			}
			if _, err := c.PruneIdleConsumers(ctx, "stream", "group", "self", time.Minute); err == nil {
				t.Fatal("PruneIdleConsumers on an inactive client must report not active")
			}
		})
	}
}

// The reload-version reconcile helpers decide when a replica has missed a
// reload; they are pure and had no coverage without Redis.
func TestReloadVersionReconcile(t *testing.T) {
	version := int64(3)
	handleOwnReloadEvent(&version, 5, 4)
	if version != 5 {
		t.Fatalf("own reload event version = %d, want 5", version)
	}
	version = 2
	// Published bumps local to 4; remote (3) is behind that so no refresh.
	if changed := reconcileLocalConfigVersion(&version, 4, 3); changed || version != 4 {
		t.Fatalf("local version = %d changed=%v, want 4 false (published already ahead of remote)", version, changed)
	}
	if changed := reconcileLocalConfigVersion(&version, 4, 4); changed || version != 4 {
		t.Fatalf("no refresh expected when remote == local: version=%d changed=%v", version, changed)
	}
	if changed := reconcileLocalConfigVersion(&version, 4, 9); !changed || version != 9 {
		t.Fatalf("remote ahead must advance local: version=%d changed=%v", version, changed)
	}
	// A remote version behind the current local must never roll it back.
	if changed := reconcileLocalConfigVersion(&version, 4, 5); changed || version != 9 {
		t.Fatalf("remote behind local must not change: version=%d changed=%v", version, changed)
	}
}
