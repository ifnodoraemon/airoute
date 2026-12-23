package controlplane

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func (h *AdminHandler) RunRollout(ctx context.Context) {
	if h.repo == nil || h.sync == nil || h.sync.sink == nil {
		return
	}
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for ctx.Err() == nil {
		if err := h.repo.ReconcileNode(telemetry.LiveNodeID(), h.sync.ReloadFromDB); err != nil {
			telemetry.ScopedLogger("sync").Warn("configuration receipt reconciliation failed")
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (h *AdminHandler) changeHistory(c *gin.Context) {
	page, e := strconv.Atoi(c.DefaultQuery("page", "1"))
	size, se := strconv.Atoi(c.DefaultQuery("size", "25"))
	if e != nil || se != nil || page < 1 || page > 1000000 || size < 1 || size > 100 || len(c.Query("q")) > 128 {
		c.JSON(400, gin.H{"message": "分页或检索参数无效"})
		return
	}
	f := storage.HistoryFilter{Query: strings.TrimSpace(c.Query("q")), Archived: c.Query("archived") == "true", Offset: (page - 1) * size, Limit: size + 1}
	fail := func() { c.JSON(500, gin.H{"message": "读取审计记录失败"}) }
	ops, err := h.repo.OperationsPage(f)
	if err != nil {
		fail()
		return
	}
	versions, err := h.repo.VersionsPage(f)
	if err != nil {
		fail()
		return
	}
	nodes, err := h.repo.LiveNodes()
	if err != nil {
		fail()
		return
	}
	trials, err := h.repo.Rollouts()
	if err != nil {
		fail()
		return
	}
	channels, err := h.repo.TrialChannels()
	if err != nil {
		fail()
		return
	}
	c.JSON(200, gin.H{"code": 0, "data": gin.H{"operations": ops[:min(size, len(ops))], "versions": versions[:min(size, len(versions))],
		"more": len(ops) > size || len(versions) > size, "nodes": nodes, "rollouts": trials, "channels": channels}})
}

func (h *AdminHandler) archiveChanges(c *gin.Context) {
	var req struct {
		Days    int  `json:"retain_days"`
		Confirm bool `json:"confirm"`
	}
	if c.ShouldBindJSON(&req) != nil || !req.Confirm || req.Days < 1 || req.Days > 3650 {
		c.JSON(400, gin.H{"message": "请确认保留天数（1–3650）"})
		return
	}
	n, err := h.repo.ArchiveHistory(req.Days)
	if err != nil {
		c.JSON(500, gin.H{"message": "归档失败"})
		return
	}
	c.JSON(200, gin.H{"code": 0, "count": n})
}

func (h *AdminHandler) startTrial(c *gin.Context) {
	var a storage.Rollout
	if c.ShouldBindJSON(&a) != nil || a.ChannelID <= 0 || a.Node == "" || a.Candidate <= 0 {
		c.JSON(400, gin.H{"message": "请指定渠道、节点和超时"})
		return
	}
	if _, err := normalizeChannelTimeout(a.Candidate); err != nil {
		c.JSON(400, gin.H{"message": "渠道超时超出允许范围"})
		return
	}
	id, err := h.repo.StartTrial(a, operationID(c.Request.Context()))
	if err != nil {
		c.JSON(409, gin.H{"message": "请检查渠道版本、在线节点或进行中的灰度"})
		return
	}
	c.JSON(200, gin.H{"code": 0, "id": id})
}

func (h *AdminHandler) decideTrial(promote bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.ParseInt(c.Param("id"), 10, 64)
		var req struct {
			Confirm int64 `json:"confirm_id"`
		}
		if err != nil || id <= 0 || c.ShouldBindJSON(&req) != nil || req.Confirm != id {
			c.JSON(400, gin.H{"message": "请确认灰度编号"})
			return
		}
		if err = h.repo.DecideTrial(id, operationID(c.Request.Context()), promote); err != nil {
			c.JSON(409, gin.H{"message": "灰度状态或节点回执已变化，请刷新"})
			return
		}
		if h.sync == nil || h.sync.ReloadAndBroadcast(c.Request.Context(), "channel_rollout") != nil {
			c.JSON(202, gin.H{"code": 0, "warning": "已保存，请检查节点回执"})
			return
		}
		c.JSON(200, gin.H{"code": 0})
	}
}
