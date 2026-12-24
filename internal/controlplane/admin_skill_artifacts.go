package controlplane

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// skillArtifactHashLength is how much of the SHA-256 content digest is embedded in
// the artifact key and the ETag. 16 hex characters (64 bits) is plenty to separate
// revisions of one skill while keeping object keys readable.
const skillArtifactHashLength = 16

// skillZipBytes renders the downloadable bundle for a skill.
//
// This is the single definition of the bundle content: the download path serves
// exactly these bytes and the content hash is taken over them, so the artifact key
// can never name content it does not contain.
func skillZipBytes(skill *storage.SkillRecord) ([]byte, error) {
	if skill == nil {
		return nil, fmt.Errorf("nil skill")
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	// Root SKILL.md
	wSkill, err := zw.Create(fmt.Sprintf("%s/SKILL.md", skill.ID))
	if err != nil {
		return nil, err
	}
	if _, err := wSkill.Write([]byte(skill.Manifest)); err != nil {
		return nil, err
	}

	// references/metadata.json
	wRef, err := zw.Create(fmt.Sprintf("%s/references/metadata.json", skill.ID))
	if err != nil {
		return nil, err
	}
	metaBytes, err := json.MarshalIndent(skill, "", "  ")
	if err != nil {
		return nil, err
	}
	if _, err := wRef.Write(metaBytes); err != nil {
		return nil, err
	}

	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// skillArtifactFingerprint hashes the bundle content.
//
// Hashing the bundle bytes ties the artifact identity and ETag directly to content.
func skillArtifactFingerprint(skill *storage.SkillRecord) (string, error) {
	zipBytes, err := skillZipBytes(skill)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(zipBytes)
	return hex.EncodeToString(sum[:])[:skillArtifactHashLength], nil
}

// formatSkillArtifactKey renders the content-addressed object key of a bundle.
func formatSkillArtifactKey(skillID, fingerprint string) string {
	return fmt.Sprintf("skills/%s/%s-%s.zip", skillID, skillID, fingerprint)
}

// skillArtifactKey returns the content-addressed storage key of a skill bundle.
func skillArtifactKey(skill *storage.SkillRecord) (string, error) {
	fingerprint, err := skillArtifactFingerprint(skill)
	if err != nil {
		return "", err
	}
	return formatSkillArtifactKey(skill.ID, fingerprint), nil
}

// etagMatches reports whether an If-None-Match header lists etag.
//
// The header is a comma-separated list and browsers may send the weak form
// (W/"..."), so match weak and strong forms alike for accurate 304 revalidation.
func etagMatches(ifNoneMatch, etag string) bool {
	if ifNoneMatch == "" || etag == "" {
		return false
	}
	for _, candidate := range strings.Split(ifNoneMatch, ",") {
		candidate = strings.TrimSpace(candidate)
		if candidate == "*" || candidate == etag {
			return true
		}
		if strings.HasPrefix(candidate, "W/") && strings.TrimPrefix(candidate, "W/") == etag {
			return true
		}
	}
	return false
}

// sanitizeETagToken restricts dynamic segments interpolated into quoted ETags
// to RFC 9110 safe visible characters (excluding quotes, whitespace, and controls).
func sanitizeETagToken(raw string) string {
	var b strings.Builder
	for i := 0; i < len(raw); i++ {
		c := raw[i]
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-' || c == '+' {
			b.WriteByte(c)
		} else {
			b.WriteByte('_')
		}
	}
	if b.Len() == 0 {
		return "0"
	}
	return b.String()
}

// DownloadSkillZip streams a standard .zip archive containing the skill bundle directory:
// <skill-id>/
// ├── SKILL.md
// └── references/
//
//	└── metadata.json
//
// Supports caching to Local/RustFS/S3 and presigned URL redirection.
func (h *AdminHandler) DownloadSkillZip(c *gin.Context) {
	id := c.Param("id")
	skill, err := h.repo.GetSkill(id)
	if err != nil || skill == nil || !skill.Enabled {
		c.JSON(http.StatusNotFound, gin.H{"error": "未找到指定的技能"})
		return
	}

	zipBytes, err := skillZipBytes(skill)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "打包技能工件失败: " + err.Error()})
		return
	}
	sum := sha256.Sum256(zipBytes)
	fingerprint := hex.EncodeToString(sum[:])[:skillArtifactHashLength]

	stor := h.getStorage()
	key := formatSkillArtifactKey(skill.ID, fingerprint)

	// 1. Ensure artifact is cached/stored in storage backend. The key embeds the
	// content hash, so an edited manifest writes a new object instead of reusing
	// the zip cached for the previous content.
	exists, _ := stor.Exists(c.Request.Context(), key)
	if !exists {
		putCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		_ = stor.Put(putCtx, key, bytes.NewReader(zipBytes), int64(len(zipBytes)), "application/zip")
		cancel()
	}

	// 2. If an explicit public CDN / external domain prefix is configured, redirect to it.
	// Otherwise, keep the single public gateway entrypoint to avoid leaking internal hostnames (e.g. storage:9000).
	cfg := config.GetGlobalConfig().GetStorageConfig()
	if cfg.Driver == "s3" && cfg.S3.PublicURLPrefix != "" && !strings.Contains(cfg.S3.PublicURLPrefix, "storage:") {
		if presignedURL, err := stor.GetDownloadURL(c.Request.Context(), key, 30*time.Minute); err == nil && presignedURL != "" {
			c.Redirect(http.StatusFound, presignedURL)
			return
		}
	}

	// 3. Authoritative Gateway Single-Entrypoint Stream with HTTP Caching & Zero-Leakage.
	//
	// The ETag carries the content hash, not just id+version: content can change
	// without a version bump. Responses revalidate on
	// every use, and a 304 is only sent for genuinely identical content.
	etag := fmt.Sprintf("\"skill-%s-%s-%s\"", sanitizeETagToken(skill.ID), sanitizeETagToken(skill.Version), fingerprint)
	c.Header("Content-Type", "application/zip")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=\"%s.zip\"", skill.ID))
	c.Header("Cache-Control", "public, max-age=0, must-revalidate")
	c.Header("ETag", etag)
	if etagMatches(c.GetHeader("If-None-Match"), etag) {
		c.Status(http.StatusNotModified)
		return
	}

	rc, size, err := stor.Get(c.Request.Context(), key)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取工件流失败: " + err.Error()})
		return
	}
	defer rc.Close()

	if size > 0 {
		c.Header("Content-Length", strconv.FormatInt(size, 10))
	}
	_, _ = io.Copy(c.Writer, rc)
}
