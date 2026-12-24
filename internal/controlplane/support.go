package controlplane

import (
	"database/sql"
	"errors"
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"strconv"
	"strings"
)

func (h *AdminHandler) RegisterSupportRoutes(userGroup, adminOnly *gin.RouterGroup) {
	const base = "/support/tickets"
	for _, entry := range []struct {
		group *gin.RouterGroup
		admin bool
	}{{userGroup, false}, {adminOnly, true}} {
		handler := h.supportHandler(entry.admin)
		entry.group.GET(base, handler)
		entry.group.GET(base+"/:id", handler)
		entry.group.POST(base+"/:id", handler)
		if !entry.admin {
			entry.group.POST(base, handler)
		}
	}
}

func (h *AdminHandler) supportHandler(admin bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		actor, ok := requireNotificationUser(c)
		if !ok {
			return
		}
		scope := actor
		if admin {
			if _, ok := RequireAdminClaims(c, "需要管理员权限"); !ok {
				return
			}
			scope = 0
		}
		id := c.Param("id")
		ctx := c.Request.Context()
		if c.Request.Method == "GET" {
			offset, _ := strconv.Atoi(c.Query("offset"))
			if id != "" || offset < 0 {
				offset = 0
			}
			rows, err := h.repo.SupportTickets(ctx, scope, id, offset)
			if supportFailed(c, err) {
				return
			}
			if id != "" {
				c.JSON(200, gin.H{"code": 0, "data": rows[0]})
				return
			}
			c.JSON(200, gin.H{"code": 0, "data": rows})
			return
		}
		var req supportRequest
		if c.ShouldBindJSON(&req) != nil || !req.validate(id, admin) {
			c.JSON(400, gin.H{"error": "请检查工单标题、内容及状态"})
			return
		}
		var err error
		if id == "" {
			id, err = h.repo.OpenSupport(ctx, storage.SupportTicket{UserID: actor, Subject: req.Subject, TraceID: req.TraceID, VideoID: req.VideoID}, req.Body)
		} else {
			err = h.repo.ReplySupport(ctx, id, actor, admin, req.Body, req.Status)
		}
		if !supportFailed(c, err) {
			c.JSON(200, gin.H{"code": 0, "data": gin.H{"id": id}})
		}
	}
}

type supportRequest struct {
	Subject string `json:"subject"`
	Body    string `json:"body"`
	Status  string `json:"status"`
	TraceID string `json:"trace_id"`
	VideoID string `json:"video_id"`
}

func (s *supportRequest) validate(id string, admin bool) bool {
	s.Subject = strings.TrimSpace(s.Subject)
	s.Body = strings.TrimSpace(s.Body)
	s.TraceID = strings.TrimSpace(s.TraceID)
	s.VideoID = strings.TrimSpace(s.VideoID)
	if s.Body == "" || len([]rune(s.Body)) > 4000 || len(s.TraceID) > 256 || len(s.VideoID) > 128 {
		return false
	}
	if id == "" {
		return s.Subject != "" && len([]rune(s.Subject)) <= 120
	}
	return !admin || s.Status == "processing" || s.Status == "resolved" || s.Status == "closed"
}

func supportFailed(c *gin.Context, err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(404, gin.H{"error": "工单、请求记录或视频任务不存在或无权访问"})
	} else {
		c.JSON(500, gin.H{"error": "工单操作失败，请稍后重试"})
	}
	return true
}
