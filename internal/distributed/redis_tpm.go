package distributed

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
	"github.com/redis/go-redis/v9"
)

const (
	tpmWindowSeconds int64 = 60
	tpmKeyTTLMs      int64 = 61_000
)

var tpmUsedLua = redis.NewScript(`
local key = KEYS[1]
local cutoff = tonumber(ARGV[1])
local entries = redis.call('HGETALL', key)
local total = 0
for i = 1, #entries, 2 do
    local sec = tonumber(entries[i])
    local val = tonumber(entries[i + 1])
    if sec ~= nil and sec <= cutoff then
        redis.call('HDEL', key, entries[i])
    elseif val ~= nil then
        total = total + val
    end
end
return total
`)

var tpmConsumeLua = redis.NewScript(`
redis.call('HINCRBY', KEYS[1], ARGV[1], ARGV[2])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1
`)

// TPMUsed returns the token count recorded in the trailing (now-60s, now]
// 1-second-bucketed window for apiKey, pruning expired second buckets atomically.
func (c *Client) TPMUsed(ctx context.Context, apiKey string) (int64, error) {
	if !c.IsActive() {
		return 0, fmt.Errorf("redis client is inactive")
	}
	key := fmt.Sprintf("airoute:ratelimit:tpm:%s", apiKey)
	cutoff := time.Now().Unix() - tpmWindowSeconds
	res, err := tpmUsedLua.Run(ctx, c.rdb, []string{key}, cutoff).Result()
	if err != nil {
		telemetry.WarnLogger(telemetry.ScopedLogger("sync"), "redis-tpm-read", 30*time.Second,
			"redis tpm query error, falling back to local window", "error", err.Error())
		return 0, err
	}
	used, ok := res.(int64)
	if !ok {
		return 0, fmt.Errorf("unexpected redis tpm result type %T", res)
	}
	return used, nil
}

// ConsumeTPM adds tokens to the current 1-second bucket for apiKey and refreshes
// the hash TTL so idle keys expire automatically.
func (c *Client) ConsumeTPM(ctx context.Context, apiKey string, tokens int) error {
	if !c.IsActive() || tokens <= 0 {
		return nil
	}
	key := fmt.Sprintf("airoute:ratelimit:tpm:%s", apiKey)
	bucket := strconv.FormatInt(time.Now().Unix(), 10)
	return tpmConsumeLua.Run(ctx, c.rdb, []string{key}, bucket, tokens, tpmKeyTTLMs).Err()
}
