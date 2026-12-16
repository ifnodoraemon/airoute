package provider

import (
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

const nativeEndpointCacheTTL = 10 * time.Minute

type nativeEndpointCacheKey struct {
	identity string
	protocol string
}

var nativeEndpointUnsupportedCache = struct {
	mu      sync.RWMutex
	entries map[nativeEndpointCacheKey]time.Time
}{
	entries: make(map[nativeEndpointCacheKey]time.Time),
}

// IsNativeEndpointCachedUnsupported reports whether the channel recently
// rejected nativeProto with a definitive endpoint-unsupported signal.
func IsNativeEndpointCachedUnsupported(channel *model.ChannelConfig, nativeProto string) bool {
	identity := model.UpstreamIdentity(channel)
	if identity == "" || nativeProto == "" {
		return false
	}
	key := nativeEndpointCacheKey{identity: identity, protocol: nativeProto}
	now := time.Now()

	nativeEndpointUnsupportedCache.mu.RLock()
	expiry, ok := nativeEndpointUnsupportedCache.entries[key]
	nativeEndpointUnsupportedCache.mu.RUnlock()
	if !ok {
		return false
	}
	if now.After(expiry) {
		nativeEndpointUnsupportedCache.mu.Lock()
		if current, exists := nativeEndpointUnsupportedCache.entries[key]; exists && now.After(current) {
			delete(nativeEndpointUnsupportedCache.entries, key)
		}
		nativeEndpointUnsupportedCache.mu.Unlock()
		return false
	}
	return true
}

func markNativeEndpointUnsupported(channel *model.ChannelConfig, nativeProto string) {
	identity := model.UpstreamIdentity(channel)
	if identity == "" || (nativeProto != model.NativeResponses && nativeProto != model.NativeMessages) {
		return
	}
	key := nativeEndpointCacheKey{identity: identity, protocol: nativeProto}
	nativeEndpointUnsupportedCache.mu.Lock()
	nativeEndpointUnsupportedCache.entries[key] = time.Now().Add(nativeEndpointCacheTTL)
	nativeEndpointUnsupportedCache.mu.Unlock()
}

// ResetNativeEndpointCache clears all cached unsupported native-endpoint entries.
func ResetNativeEndpointCache() {
	nativeEndpointUnsupportedCache.mu.Lock()
	nativeEndpointUnsupportedCache.entries = make(map[nativeEndpointCacheKey]time.Time)
	nativeEndpointUnsupportedCache.mu.Unlock()
}
