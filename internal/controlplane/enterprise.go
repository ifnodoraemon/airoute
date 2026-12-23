package controlplane

import (
	"database/sql"
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *AdminHandler) RegisterEnterpriseRoutes(group *gin.RouterGroup) {
	group.GET("/enterprise/workspace", h.enterpriseWorkspace)
	group.POST("/enterprise/actions", h.ChangeAudit(), h.enterpriseAction)
	g := group.Group("/enterprise", h.RequireAdminRole(), h.ChangeAudit())
	g.GET("", func(c *gin.Context) {
		data, err := h.repo.EnterpriseOverview(c.Request.Context())
		enterpriseResponse(c, data, err)
	})
	g.PUT("/organizations", h.setEnterpriseBudget)
	g.PUT("/members", h.setEnterpriseMember)
}

func enterpriseResponse(c *gin.Context, data any, err error) {
	switch {
	case errors.Is(err, storage.ErrOrgForbidden):
		c.JSON(403, gin.H{"code": 403, "error": "无此组织操作权限"})
	case errors.Is(err, storage.ErrOrgConflict):
		c.JSON(409, gin.H{"code": 409, "error": "状态已变更、已有待审批申请或存在执行中任务，请刷新后重试"})
	case errors.Is(err, storage.ErrOrgInvalid):
		c.JSON(400, gin.H{"code": 400, "error": "请检查组织、预算范围、角色或审批参数"})
	case errors.Is(err, sql.ErrNoRows):
		c.JSON(404, gin.H{"code": 404, "error": "用户或组织不存在"})
	case err != nil:
		c.JSON(500, gin.H{"code": 500, "error": "组织数据操作失败"})
	default:
		c.JSON(200, gin.H{"code": 0, "data": data})
	}
}

func (h *AdminHandler) setEnterpriseBudget(c *gin.Context) {
	var req struct {
		Name   string   `json:"name"`
		Budget *float64 `json:"budget"`
	}
	err := c.ShouldBindJSON(&req)
	name := strings.TrimSpace(req.Name)
	if err != nil || name == "" || utf8.RuneCountInString(name) > 64 || strings.IndexFunc(name, unicode.IsControl) >= 0 || req.Budget == nil || *req.Budget < 0 || *req.Budget > 9223372036 || (*req.Budget > 0 && storage.ToUnits(*req.Budget) == 0) {
		c.JSON(400, gin.H{"code": 400, "error": "请指定组织名称及有效累计预算"})
		return
	}
	enterpriseResponse(c, nil, h.repo.SetEnterpriseBudget(c.Request.Context(), name, storage.ToUnits(*req.Budget)))
}

func (h *AdminHandler) setEnterpriseMember(c *gin.Context) {
	var req struct {
		UserID       int64   `json:"user_id"`
		Organization *string `json:"organization"`
		Role         string  `json:"role"`
	}
	if c.ShouldBindJSON(&req) != nil || req.UserID <= 0 || req.Organization == nil || (*req.Organization != "" && req.Role != "manager" && req.Role != "finance" && req.Role != "member") {
		c.JSON(400, gin.H{"code": 400, "error": "请指定用户、组织和组织角色"})
		return
	}
	m := storage.EnterpriseMember{UserID: req.UserID, Organization: *req.Organization, Role: req.Role}
	enterpriseResponse(c, nil, h.repo.SetEnterpriseMember(c.Request.Context(), m))
}
