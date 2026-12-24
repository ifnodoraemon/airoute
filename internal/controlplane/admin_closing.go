package controlplane

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *AdminHandler) RegisterClosingRoutes(adminOnly *gin.RouterGroup) {
	group := adminOnly.Group("/supplier-closings", h.RequireAdminRole())
	group.GET("", h.closingStatement)
	group.GET("/export", h.closingStatement)
	group.POST("/import", h.importClosing)
	group.POST("/actions", h.closingAction)
}

func closingFailure(c *gin.Context, err error) {
	var failure storage.ClosingError
	if errors.As(err, &failure) {
		c.JSON(409, gin.H{"code": 409, "error": failure.Error()})
		return
	}
	c.JSON(500, gin.H{"code": 500, "error": "处理供应商月结失败"})
}

func (h *AdminHandler) closingStatement(c *gin.Context) {
	s, err := h.repo.Closing(c.Request.Context(), c.Query("channel"), c.Query("period"))
	if err != nil {
		closingFailure(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	if strings.HasSuffix(c.FullPath(), "/export") {
		exportClosing(c, s)
		return
	}
	c.JSON(200, gin.H{"code": 0, "data": s})
}
func (h *AdminHandler) applyClosing(c *gin.Context, a storage.ClosingAction) {
	claims, _ := GetClaimsFromContext(c)
	err := h.repo.ApplyClosing(c.Request.Context(), c.Query("channel"), c.Query("period"), claims.Username, a)
	if err != nil {
		closingFailure(c, err)
		return
	}
	c.JSON(200, gin.H{"code": 0, "data": gin.H{"revision": a.Revision + 1}})
}
func (h *AdminHandler) closingAction(c *gin.Context) {
	var a storage.ClosingAction
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
	if c.ShouldBindJSON(&a) != nil || a.Action == "import" {
		c.JSON(400, gin.H{"code": 400, "error": "请检查操作内容，金额需为最多九位小数的字符串"})
		return
	}
	h.applyClosing(c, a)
}
func (h *AdminHandler) importClosing(c *gin.Context) {
	revision, err := strconv.ParseInt(c.Query("revision"), 10, 64)
	if err != nil || revision < 0 {
		c.JSON(400, gin.H{"code": 400, "error": "请先查看账期版本"})
		return
	}
	entries, err := parseClosingCSV(c.Request.Body, c.Query("channel"), c.Query("period"))
	if err != nil {
		c.JSON(400, gin.H{"code": 400, "error": err.Error()})
		return
	}
	h.applyClosing(c, storage.ClosingAction{Action: "import", Revision: revision, Entries: entries})
}
