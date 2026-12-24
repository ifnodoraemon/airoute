//go:build integration

package distributed

import (
	"context"
	"fmt"
	"strconv"
	"testing"
	"time"
)

func TestRedisTPMWindowAggregationAndExpiry(t *testing.T) {
	client := InitRedis(testRedisURL(t))
	if client == nil || !client.IsActive() {
		t.Fatal("expected active Redis client")
	}
	defer InitRedis("")

	ctx := context.Background()
	apiKey := fmt.Sprintf("it-tpm-%d", time.Now().UnixNano())
	redisKey := "airoute:ratelimit:tpm:" + apiKey
	t.Cleanup(func() { _ = client.GetRDB().Del(context.Background(), redisKey).Err() })

	if err := client.ConsumeTPM(ctx, apiKey, 120); err != nil {
		t.Fatalf("first ConsumeTPM: %v", err)
	}
	if err := client.ConsumeTPM(ctx, apiKey, 80); err != nil {
		t.Fatalf("second ConsumeTPM: %v", err)
	}
	// Seed an expired bucket older than 60s.
	expiredSec := strconv.FormatInt(time.Now().Unix()-61, 10)
	if err := client.GetRDB().HSet(ctx, redisKey, expiredSec, 999).Err(); err != nil {
		t.Fatalf("seed expired bucket: %v", err)
	}

	used, err := client.TPMUsed(ctx, apiKey)
	if err != nil {
		t.Fatalf("TPMUsed: %v", err)
	}
	if used != 200 {
		t.Fatalf("TPMUsed=%d, want 200 (expired bucket must be excluded)", used)
	}
}
