package model

import (
	"sync"
	"time"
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
func IsNativeEndpointCachedUnsupported(channel *ChannelConfig, nativeProto string) bool {
	identity := UpstreamIdentity(channel)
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

// MarkNativeEndpointUnsupported records a definitive unsupported-endpoint
// response for (channel, nativeProto) for nativeEndpointCacheTTL.
func MarkNativeEndpointUnsupported(channel *ChannelConfig, nativeProto string) {
	identity := UpstreamIdentity(channel)
	if identity == "" || (nativeProto != NativeResponses && nativeProto != NativeMessages) {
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
