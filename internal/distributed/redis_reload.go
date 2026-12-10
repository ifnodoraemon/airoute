package distributed

import (
	"context"
	"encoding/json"
	"time"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func (c *Client) advancePublishedVersion(v int64) {
	for {
		cur := c.publishedVer.Load()
		if v <= cur || c.publishedVer.CompareAndSwap(cur, v) {
			return
		}
	}
}

func handleOwnReloadEvent(localVersion *int64, evtVer, publishedVer int64) {
	*localVersion = max(*localVersion, evtVer, publishedVer)
}

func reconcileLocalConfigVersion(localVersion *int64, publishedVer, remoteVer int64) bool {
	*localVersion = max(*localVersion, publishedVer)
	if remoteVer > *localVersion {
		*localVersion = remoteVer
		return true
	}
	return false
}

// PublishReload broadcasts a cache-invalidation event across all cluster replicas and increments config version.
func (c *Client) PublishReload(ctx context.Context, reason string) error {
	if !c.IsActive() {
		return nil
	}

	newVer, versionErr := c.rdb.Incr(ctx, ConfigVersionKey).Result()
	if versionErr != nil {
		telemetry.ScopedLogger("sync").Warn(
			"failed to advance the cluster config version; detached peers may not observe this reload until the next one",
			"error", versionErr.Error(), "reason", reason)
	} else {
		c.advancePublishedVersion(newVer)
	}

	evt := ClusterEvent{
		Event:     "reload",
		Reason:    reason,
		NodeID:    telemetry.LiveNodeID(),
		Version:   newVer,
		Timestamp: time.Now().UnixMicro(),
	}
	payload, err := json.Marshal(evt)
	if err != nil {
		return err
	}

	err = c.rdb.Publish(ctx, ReloadChannel, string(payload)).Err()
	if err == nil {
		telemetry.ScopedLogger("sync").Info("published cluster reload broadcast", "reason", reason, "version", newVer)
	}
	return err
}

// SubscribeReload listens for real-time cache invalidation events from peer cluster nodes
// and periodically reconciles cluster configuration version to heal missed broadcasts.
func (c *Client) SubscribeReload(onReload func(reason string), stopChan <-chan struct{}) {
	if !c.IsActive() {
		return
	}

	go func() {
		var localVersion int64
		if v, err := c.rdb.Get(context.Background(), ConfigVersionKey).Int64(); err == nil {
			localVersion = v
		}

		backoff := time.Second
		for {
			select {
			case <-stopChan:
				return
			default:
			}

			if !c.subscribeReloadOnce(stopChan, onReload, &localVersion) {
				return
			}

			telemetry.ScopedLogger("sync").Warn("redis cluster reload subscription lost, reconnecting",
				"retry_in", backoff.String())
			select {
			case <-time.After(backoff):
			case <-stopChan:
				return
			}
			backoff = min(backoff*2, 30*time.Second)
		}
	}()
}

// subscribeReloadOnce runs one subscription lifetime. It returns true when the
// channel ended unexpectedly (caller should reconnect) and false when stopChan closed.
func (c *Client) subscribeReloadOnce(stopChan <-chan struct{}, onReload func(reason string), localVersion *int64) bool {
	pubsub := c.rdb.Subscribe(context.Background(), ReloadChannel)
	defer pubsub.Close()

	ch := pubsub.Channel()
	telemetry.ScopedLogger("sync").Info("subscribed to Redis cluster invalidation channel", "channel", ReloadChannel)

	reconcileTicker := time.NewTicker(15 * time.Second)
	defer reconcileTicker.Stop()

	for {
		select {
		case msg, ok := <-ch:
			if !ok {
				return true
			}
			c.handleReloadMessage(msg.Payload, onReload, localVersion)
		case <-reconcileTicker.C:
			c.reconcileConfigVersion(onReload, localVersion)
		case <-stopChan:
			return false
		}
	}
}

func (c *Client) handleReloadMessage(payload string, onReload func(reason string), localVersion *int64) {
	var evt ClusterEvent
	if err := json.Unmarshal([]byte(payload), &evt); err != nil {
		return
	}
	if evt.NodeID != "" && evt.NodeID == telemetry.LiveNodeID() {
		handleOwnReloadEvent(localVersion, evt.Version, c.publishedVer.Load())
		return
	}
	telemetry.ScopedLogger("sync").Info("received Redis cluster reload broadcast (<1ms latency)", "reason", evt.Reason)
	if v, err := c.rdb.Get(context.Background(), ConfigVersionKey).Int64(); err == nil && v > *localVersion {
		*localVersion = v
	}
	*localVersion = max(*localVersion, evt.Version)
	onReload(evt.Reason)
}

func (c *Client) reconcileConfigVersion(onReload func(reason string), localVersion *int64) {
	v, err := c.rdb.Get(context.Background(), ConfigVersionKey).Int64()
	if err != nil {
		return
	}
	prev := *localVersion
	if reconcileLocalConfigVersion(localVersion, c.publishedVer.Load(), v) {
		telemetry.ScopedLogger("sync").Info("reconciled cluster config version divergence, triggering self-healing reload", "localVersion", prev, "remoteVersion", v)
		onReload("version_sync_reconciliation")
	}
}
