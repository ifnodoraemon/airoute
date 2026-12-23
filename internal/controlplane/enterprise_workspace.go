package controlplane

import (
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *AdminHandler) enterpriseWorkspace(c *gin.Context) {
	claims, ok := RequireAuthClaims(c)
	if !ok {
		return
	}
	actor := storage.OrgActor{Username: claims.Username, Admin: claims.Role == "admin"}
	data, err := h.repo.OrgWorkspace(c.Request.Context(), actor, c.Query("organization"))
	enterpriseResponse(c, data, err)
}

func (h *AdminHandler) enterpriseAction(c *gin.Context) {
	claims, ok := RequireAuthClaims(c)
	if !ok {
		return
	}
	var command storage.OrgAction
	if err := c.ShouldBindJSON(&command); err != nil {
		enterpriseResponse(c, nil, storage.ErrOrgInvalid)
		return
	}
	actor := storage.OrgActor{Username: claims.Username, Admin: claims.Role == "admin"}
	if command.Action == "request" {
		actor.Admin = false
	}
	err := h.repo.RunOrgAction(c.Request.Context(), actor, command)
	if err == nil && command.Action == "handover" {
		h.syncDataPlane("api_key_updated")
	}
	enterpriseResponse(c, nil, err)
}
