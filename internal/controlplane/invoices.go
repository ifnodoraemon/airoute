package controlplane

import (
	"bytes"
	"encoding/base64"
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"net/http"
	"strconv"
	"strings"
)

func (h *AdminHandler) RegisterInvoiceRoutes(user, admin *gin.RouterGroup) {
	user.GET("/invoices", h.invoiceList(false))
	user.POST("/invoices", h.invoiceWrite(false))
	user.GET("/invoices/:order/pdf", h.downloadInvoice)
	admin.GET("/invoices", h.invoiceList(true))
	admin.POST("/invoices", h.invoiceWrite(true))
}

func (h *AdminHandler) invoiceList(admin bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := RequireAuthClaims(c)
		if !ok {
			return
		}
		owner := claims.Username
		if owner == "" || admin && claims.Role != "admin" {
			c.AbortWithStatus(403)
			return
		}
		if admin {
			owner = ""
		}
		offset, err := strconv.Atoi(c.DefaultQuery("offset", "0"))
		if err != nil || offset < 0 || offset > 1000000 {
			c.AbortWithStatus(400)
			return
		}
		rows, err := h.repo.Invoices(c.Request.Context(), owner, c.Query("order_no"), offset)
		if err != nil {
			c.JSON(500, gin.H{"error": "查询发票失败"})
			return
		}
		c.Header("Cache-Control", "no-store")
		c.JSON(200, gin.H{"code": 0, "data": rows[:min(len(rows), 25)], "more": len(rows) > 25})
	}
}

func (h *AdminHandler) invoiceWrite(admin bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := RequireAuthClaims(c)
		if !ok {
			return
		}
		var input struct {
			storage.Invoice
			Action   string `json:"action"`
			Document string `json:"document"`
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 6<<20)
		if c.ShouldBindJSON(&input) != nil || !validInvoice(input.Invoice, input.Action, input.Document) {
			c.JSON(400, gin.H{"error": "请检查订单、发票信息或 PDF 附件（最大 4 MiB）"})
			return
		}
		if (input.Action != "apply") != admin || admin && claims.Role != "admin" {
			c.AbortWithStatus(403)
			return
		}
		if err := h.repo.ChangeInvoice(c.Request.Context(), claims.Username, input.Action, input.Invoice, input.Document); err != nil {
			c.JSON(409, gin.H{"error": "申请未生效，请核对订单及最新开票状态"})
			return
		}
		c.JSON(200, gin.H{"code": 0})
	}
}
func validInvoice(i storage.Invoice, action, document string) bool {
	if i.Number == "" || len(i.Number) > 150 || len(i.Note) > 600 || len(i.Title) > 300 || len(i.TaxID) > 80 {
		return false
	}
	switch action {
	case "apply":
		return strings.TrimSpace(i.Title) != "" && strings.TrimSpace(i.TaxID) != "" && document == ""
	case "issue":
		raw, err := base64.StdEncoding.DecodeString(document)
		return err == nil && len(raw) <= 4<<20 && bytes.HasPrefix(raw, []byte("%PDF-")) && bytes.HasSuffix(bytes.TrimSpace(raw), []byte("%%EOF"))
	case "reject", "void":
		return strings.TrimSpace(i.Note) != "" && document == ""
	}
	return false
}
func (h *AdminHandler) downloadInvoice(c *gin.Context) {
	claims, ok := RequireAuthClaims(c)
	if !ok {
		return
	}
	encoded, err := h.repo.InvoicePDF(c.Request.Context(), claims.Username, c.Param("order"))
	if err != nil {
		c.AbortWithStatus(404)
		return
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Header("Content-Disposition", `attachment; filename="invoice.pdf"`)
	c.Data(200, "application/pdf", raw)
}
