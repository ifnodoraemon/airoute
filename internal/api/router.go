package api

import (
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/controlplane"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/web"
)

// SetupRouter initializes and configures the Gin engine preserving exact route order.
func SetupRouter(dispatcher *router.Dispatcher, adminHandler *controlplane.AdminHandler) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery())
	r.Use(middleware.BodyLimit(middleware.ResolveMaxBodyBytes()))
	r.Use(middleware.TraceMiddleware())
	r.Use(middleware.AccessLogMiddleware())
	r.Use(securityHeadersMiddleware())
	r.Use(middleware.AdminAccessGuard())
	web.RegisterStaticRoutes(r)

	handler := NewHandler(dispatcher)
	installServedModelEnumerator(dispatcher)
	registerHealthAndProbeRoutes(r, handler)

	var repo *storage.Repository
	if adminHandler != nil {
		repo = adminHandler.GetRepo()
	}
	registerMCPRoutes(r, dispatcher, repo)
	if adminHandler != nil {
		registerControlPlaneRoutes(r, adminHandler)
	}

	mmHandler := NewMultimodalHandler(dispatcher, repo)
	if adminHandler != nil {
		registerConsolePlaygroundRoutes(r, adminHandler, handler, mmHandler)
	}
	registerGatewayDataPlaneGroups(r, handler, mmHandler)
	return r
}

func registerGatewayDataPlaneGroups(r *gin.Engine, handler *Handler, mmHandler *MultimodalHandler) {
	v1 := r.Group("/v1")
	v1.Use(middleware.AuthMiddleware())
	v1.Use(middleware.RateLimitMiddleware())
	registerDataPlaneRoutes(v1, handler, mmHandler)

	v1beta := r.Group("/v1beta")
	v1beta.Use(middleware.AuthMiddleware())
	v1beta.Use(middleware.RateLimitMiddleware())
	v1beta.GET("/models", handler.HandleGeminiModels)
	v1beta.GET("/models/*modelAction", handler.HandleGeminiModelDetail)
	v1beta.POST("/models/*modelAction", handler.HandleGeminiAction)
	registerGeminiResources(v1beta, handler)

	registerGeminiUpload(r, handler, middleware.AuthMiddleware(), middleware.RateLimitMiddleware())
	registerGeminiLive(r, handler)

	rootDataPlane := r.Group("")
	rootDataPlane.Use(middleware.AuthMiddleware())
	rootDataPlane.Use(middleware.RateLimitMiddleware())
	registerDataPlaneRoutes(rootDataPlane, handler, mmHandler)
}
