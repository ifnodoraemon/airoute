package api

import (
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/controlplane"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func registerHealthAndProbeRoutes(r *gin.Engine, handler *Handler) {
	r.GET("/health", handler.HandleHealth)
	r.HEAD("/health", handler.HandleHealth)
	r.GET("/healthz", handler.HandleHealth)
	r.HEAD("/healthz", handler.HandleHealth)
	r.GET("/health/ready", handler.HandleReadiness)
	r.HEAD("/health/ready", handler.HandleReadiness)
	r.GET("/healthz/ready", handler.HandleReadiness)
	r.HEAD("/healthz/ready", handler.HandleReadiness)
	r.GET("/readyz", handler.HandleReadiness)
	r.HEAD("/readyz", handler.HandleReadiness)
	r.GET("/v1/health", handler.HandleHealth)
	r.HEAD("/v1/health", handler.HandleHealth)
	r.GET("/metrics", metricsAuthGuard(), handler.HandleMetrics)
	r.HEAD("/", func(c *gin.Context) {
		c.Status(200)
	})
	r.GET("/api/v1/public/status", handler.HandlePublicStatus)
	r.GET("/v1", handler.HandleV1Info)
	r.HEAD("/v1", handler.HandleV1Info)
	r.GET("/v1beta", handler.HandleV1BetaInfo)
	r.HEAD("/v1beta", handler.HandleV1BetaInfo)
}

func registerMCPRoutes(r *gin.Engine, dispatcher *router.Dispatcher, repo *storage.Repository) {
	mcpHandler := NewMCPHandler(dispatcher, repo)
	r.GET("/mcp/sse", mcpHandler.HandleMCPSSE)
	r.POST("/mcp/messages", mcpHandler.HandleMCPMessages)
	r.GET("/mcp", mcpHandler.HandleMCPGet)
	r.POST("/mcp", mcpHandler.HandleMCPStreamablePost)
	r.DELETE("/mcp", mcpHandler.HandleMCPStreamableDelete)
	r.GET("/v1/mcp/sse", mcpHandler.HandleMCPSSE)
	r.POST("/v1/mcp/messages", mcpHandler.HandleMCPMessages)
	r.GET("/v1/mcp", mcpHandler.HandleMCPGet)
	r.POST("/v1/mcp", mcpHandler.HandleMCPStreamablePost)
	r.DELETE("/v1/mcp", mcpHandler.HandleMCPStreamableDelete)
}

func registerControlPlaneRoutes(r *gin.Engine, adminHandler *controlplane.AdminHandler) {
	registerPublicAndAuthRoutes(r, adminHandler)
	registerUserSelfServiceRoutes(r, adminHandler)
	admin := r.Group("/api/v1/admin")
	protected := admin.Group("")
	protected.Use(adminHandler.AdminAuthMiddleware())
	registerProtectedAdminRoutes(protected, adminHandler)
	adminOnly := protected.Group("")
	adminOnly.Use(adminHandler.RequireAdminRole())
	adminOnly.Use(adminHandler.ChangeAudit())
	self := r.Group("/api/v1/user", adminHandler.AdminAuthMiddleware())
	r.GET("/api/v1/usage", middleware.AuthMiddleware(), middleware.RateLimitMiddleware(), adminHandler.KeyUsage)
	self.GET("/usage", adminHandler.UserUsage)
	adminOnly.GET("/usage", adminHandler.AdminUsage)
	adminHandler.RegisterAccountRoutes(r.Group("/api/v1/auth"), self)
	adminHandler.RegisterInvoiceRoutes(self, adminOnly)
	adminHandler.RegisterSupportRoutes(self, adminOnly)
	adminHandler.RegisterOpsRoutes(adminOnly)
	adminHandler.RegisterClosingRoutes(adminOnly)
	adminHandler.RegisterChangeRoutes(adminOnly)
	adminHandler.RegisterAlertRoutes(adminOnly)
	adminHandler.RegisterEnterpriseRoutes(protected)
	registerAdminSystemAndUserRoutes(adminOnly, adminHandler)
	registerAdminRoutingAndCatalogRoutes(adminOnly, adminHandler)
	registerAdminOpsAndCommsRoutes(adminOnly, adminHandler)
}

func registerPublicAndAuthRoutes(r *gin.Engine, adminHandler *controlplane.AdminHandler) {
	authGroup := r.Group("/api/v1/auth")
	authGroup.POST("/login", adminHandler.Login)
	authGroup.POST("/register", adminHandler.Register)
	authGroup.POST("/send-verification-code", adminHandler.SendVerificationCode)
	authGroup.GET("/oauth/:provider", adminHandler.OAuthInitiate)
	authGroup.POST("/oauth/:provider/callback", adminHandler.OAuthCallback)
	authGroup.GET("/oauth/:provider/callback", adminHandler.OAuthCallback)
	authGroup.GET("/me", adminHandler.AdminAuthMiddleware(), adminHandler.GetMe)
	authGroup.POST("/logout", adminHandler.Logout)

	r.POST("/api/v1/public/stripe/webhook", adminHandler.StripeWebhook)
	r.GET("/api/v1/skills/:id/download", adminHandler.DownloadSkillZip)
	r.GET("/api/v1/announcements/banner", adminHandler.GetAnnouncementBanner)
}

func registerUserSelfServiceRoutes(r *gin.Engine, adminHandler *controlplane.AdminHandler) {
	userGroup := r.Group("/api/v1/user")
	userGroup.Use(adminHandler.AdminAuthMiddleware())
	userGroup.GET("/wallet", adminHandler.GetUserWallet)
	userGroup.POST("/wallet/redeem", adminHandler.RedeemWalletCode)
	userGroup.POST("/wallet/recharge/stripe/session", adminHandler.CreateStripeRechargeSession)
	userGroup.GET("/wallet/movements", adminHandler.WalletMovements)
	userGroup.GET("/wallet/orders", adminHandler.RechargeHistory)
	userGroup.GET("/wallet/orders/:order_no", adminHandler.GetUserRechargeOrder)
	userGroup.GET("/keys", adminHandler.ListUserKeys)
	userGroup.POST("/password", adminHandler.ChangePassword)
	userGroup.GET("/notifications", adminHandler.ListNotifications)
	userGroup.GET("/notifications/unread-count", adminHandler.GetNotificationUnreadCount)
	userGroup.POST("/notifications/read-all", adminHandler.MarkAllNotificationsRead)
	userGroup.POST("/notifications/:id/read", adminHandler.MarkNotificationRead)
}

func registerProtectedAdminRoutes(protected *gin.RouterGroup, adminHandler *controlplane.AdminHandler) {
	protected.GET("/keys", adminHandler.ListAPIKeys)
	keyWrites := protected.Group("", adminHandler.ChangeAudit())
	keyWrites.GET("/keys/:id/rotation", adminHandler.RotateKey)
	keyWrites.POST("/keys/:id/rotation", adminHandler.RotateKey)
	keyWrites.POST("/keys", adminHandler.CreateAPIKey)
	keyWrites.PUT("/keys/:id", adminHandler.UpdateAPIKey)
	keyWrites.DELETE("/keys/:id", adminHandler.DeleteAPIKey)
	keyWrites.POST("/keys/batch-delete", adminHandler.BatchDeleteAPIKeys)
	keyWrites.POST("/keys/batch-status", adminHandler.BatchStatusAPIKeys)

	protected.GET("/stats/overview", adminHandler.GetStatsOverview)
	protected.GET("/stats/live", adminHandler.GetLiveStats)
	protected.GET("/stats/timeseries", adminHandler.GetStatsTimeSeries)
	protected.GET("/models", adminHandler.ListModels)
	protected.GET("/pricing", adminHandler.GetPricingRates)
	protected.GET("/pricing/groups", adminHandler.GetPricingGroups)
	protected.GET("/skills", adminHandler.ListSkills)
	protected.GET("/mcp/settings", adminHandler.GetMCPSettings)
	protected.GET("/logs", adminHandler.ListLogs)
}

func registerAdminSystemAndUserRoutes(adminOnly *gin.RouterGroup, adminHandler *controlplane.AdminHandler) {
	adminOnly.GET("/system/middlewares", adminHandler.GetSystemMiddlewares)
	adminOnly.POST("/payment-events/:event_id/retry", adminHandler.RetryPaymentEvent)
	adminOnly.POST("/payments/:order_no/recheck", adminHandler.RecheckRecharge)
	adminOnly.GET("/system/logs", adminHandler.GetSystemLogs)
	adminOnly.GET("/system/logs/stream", adminHandler.StreamSystemLogs)
	adminOnly.GET("/models/routes", adminHandler.GetModelRoutes)
	adminOnly.GET("/models/topology", adminHandler.GetRoutingTopology)
	adminOnly.POST("/models/topology/probe", adminHandler.ValidateRoutingChannel)
	adminOnly.GET("/storage/status", adminHandler.GetStorageStatus)
	adminOnly.GET("/mcp/servers", adminHandler.ListMCPServers)
	adminOnly.GET("/traces", adminHandler.ListRequestTraces)

	adminOnly.GET("/users", adminHandler.ListUsers)
	adminOnly.POST("/users", adminHandler.CreateUser)
	adminOnly.DELETE("/users/:username", adminHandler.DeleteUser)
	adminOnly.POST("/users/:username/password", adminHandler.ResetUserPassword)
	adminOnly.POST("/users/:username/status", adminHandler.UpdateUserStatus)
	adminOnly.POST("/users/:username/balance", adminHandler.UpdateUserBalance)
	adminOnly.GET("/supplier-costs", adminHandler.ListSupplierCosts)
	adminOnly.POST("/supplier-costs", adminHandler.SaveSupplierCost)
	adminOnly.DELETE("/supplier-costs/:id", adminHandler.DeleteSupplierCost)
	adminOnly.GET("/supplier-costs/export", adminHandler.ExportSupplierCosts)
	adminOnly.POST("/supplier-costs/import", adminHandler.ImportSupplierCosts)
	adminOnly.POST("/users/:username/group", adminHandler.UpdateUserGroup)
	adminOnly.POST("/users/:username/role", adminHandler.UpdateUserRole)

	adminOnly.GET("/redemptions", adminHandler.ListRedemptions)
	adminOnly.POST("/redemptions/generate", adminHandler.GenerateRedemptions)
	adminOnly.DELETE("/redemptions/:id", adminHandler.DeleteRedemption)
}

func registerAdminRoutingAndCatalogRoutes(adminOnly *gin.RouterGroup, adminHandler *controlplane.AdminHandler) {
	adminOnly.GET("/channels", adminHandler.ListChannels)
	adminOnly.GET("/channels/reconciliation", adminHandler.GetSupplierReconciliation)
	adminOnly.POST("/channels", adminHandler.CreateChannel)
	adminOnly.PUT("/channels/:id", adminHandler.UpdateChannel)
	adminOnly.DELETE("/channels/:id", adminHandler.DeleteChannel)
	adminOnly.POST("/channels/:id/test", adminHandler.TestChannel)
	adminOnly.POST("/channels/probe", adminHandler.ProbeChannel)
	adminOnly.POST("/channels/thinking/probe", adminHandler.ProbeChannelThinking)
	adminOnly.POST("/channels/batch-delete", adminHandler.BatchDeleteChannels)
	adminOnly.POST("/channels/batch-status", adminHandler.BatchStatusChannels)

	adminOnly.POST("/models/routes", adminHandler.UpdateModelRoute)
	adminOnly.DELETE("/models/routes", adminHandler.DeleteModelRoute)
	adminOnly.DELETE("/models/routes/:model", adminHandler.DeleteModelRoute)
	adminOnly.POST("/models/routes/batch-delete", adminHandler.BatchDeleteModelRoutes)
	adminOnly.POST("/models/routes/probe", adminHandler.ProbeModelRoute)

	adminOnly.POST("/pricing", adminHandler.SavePricingRate)
	adminOnly.POST("/pricing/groups", adminHandler.SavePricingGroups)
	adminOnly.PUT("/pricing/groups", adminHandler.SavePricingGroups)
	adminOnly.DELETE("/pricing", adminHandler.DeletePricingRate)
	adminOnly.DELETE("/pricing/:model", adminHandler.DeletePricingRate)
	adminOnly.POST("/pricing/batch-delete", adminHandler.BatchDeletePricingRates)
}

func registerAdminOpsAndCommsRoutes(adminOnly *gin.RouterGroup, adminHandler *controlplane.AdminHandler) {
	adminOnly.POST("/skills", adminHandler.SaveSkill)
	adminOnly.DELETE("/skills/:id", adminHandler.DeleteSkill)
	adminOnly.POST("/skills/:id/toggle", adminHandler.ToggleSkill)
	adminOnly.POST("/mcp/settings", adminHandler.UpdateMCPSettings)
	adminOnly.POST("/mcp/toggle", adminHandler.UpdateMCPSettings)
	adminOnly.POST("/mcp/servers", adminHandler.SaveMCPServer)
	adminOnly.POST("/mcp/servers/:id/toggle", adminHandler.ToggleMCPServer)
	adminOnly.DELETE("/mcp/servers/:id", adminHandler.DeleteMCPServer)
	adminOnly.POST("/mcp/servers/:id/probe", adminHandler.ProbeMCPServer)

	adminOnly.DELETE("/logs/:id", adminHandler.DeleteLog)
	adminOnly.POST("/logs/batch-delete", adminHandler.BatchDeleteLogs)
	adminOnly.POST("/logs/clear", adminHandler.ClearLogs)

	adminOnly.GET("/announcements", adminHandler.ListAnnouncements)
	adminOnly.GET("/announcements/:id", adminHandler.GetAnnouncement)
	adminOnly.POST("/announcements", adminHandler.CreateAnnouncement)
	adminOnly.PUT("/announcements/:id", adminHandler.UpdateAnnouncement)
	adminOnly.DELETE("/announcements/:id", adminHandler.DeleteAnnouncement)
	adminOnly.POST("/notifications", adminHandler.SendNotification)
}
