package storage

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"strings"
	"sync"
)

// InstanceID returns a stable per-process identifier used to lease
// non-pending billing reservations to a live gateway instance.
var InstanceID = sync.OnceValue(func() string {
	host, _ := os.Hostname()
	var cleaned strings.Builder
	for i := 0; i < len(host); i++ {
		ch := host[i]
		if (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '-' {
			cleaned.WriteByte(ch)
		}
	}
	prefix := cleaned.String()
	if prefix == "" {
		prefix = "node"
	}
	var raw [6]byte
	_, _ = rand.Read(raw[:])
	return prefix + "-" + hex.EncodeToString(raw[:])
})
