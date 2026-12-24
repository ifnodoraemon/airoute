package controlplane

import (
	"fmt"
	"net/http"
	"strings"
	stdSync "sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
)

// ProbeResultItem describes latency and health status for a single channel.
type ProbeResultItem struct {
	ChannelID int64  `json:"channel_id"`
	Name      string `json:"name"`
	LatencyMs int64  `json:"latency_ms"`
	Status    string `json:"status"`
	Error     string `json:"error,omitempty"`
}

// ProbeModelRoute tests connectivity and latency for all providers of a specific model in parallel.
func (h *AdminHandler) ProbeModelRoute(c *gin.Context) {
	var req struct {
		Model string `json:"model" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	channels := h.dispatcher.ListChannelsForModel(req.Model, "")
	results := make([]ProbeResultItem, len(channels))
	var wg stdSync.WaitGroup
	client := safeProbeClient(4 * time.Second)

	for i, ch := range channels {
		wg.Add(1)
		go func(idx int, c model.ChannelConfig) {
			defer wg.Done()
			results[idx] = probeRouteChannel(client, c)
		}(i, *ch)
	}
	wg.Wait()

	c.JSON(http.StatusOK, gin.H{"code": 0, "data": results})
}

func probeRouteChannel(client *http.Client, c model.ChannelConfig) ProbeResultItem {
	start := time.Now()
	result := ProbeResultItem{ChannelID: c.ID, Name: c.Name}
	probeURL := strings.TrimRight(c.BaseURL, "/") + "/models"
	if err := validateProbeURL(probeURL); err != nil {
		result.Status, result.Error = "blocked", err.Error()
		return result
	}
	req, err := http.NewRequest(http.MethodGet, probeURL, nil)
	if err != nil {
		result.Status, result.Error = "error", err.Error()
		return result
	}
	if c.APIKey != "" && c.APIKey != "none" {
		req.Header.Set("Authorization", "Bearer "+c.APIKey)
		req.Header.Set("x-api-key", c.APIKey)
	}
	resp, err := client.Do(req)
	result.LatencyMs = time.Since(start).Milliseconds()
	if err != nil {
		result.Status, result.Error = "unreachable", err.Error()
		return result
	}
	defer resp.Body.Close()
	result.Status = "healthy"
	if resp.StatusCode >= 400 && resp.StatusCode != 404 && resp.StatusCode != 405 {
		result.Status = fmt.Sprintf("status_%d", resp.StatusCode)
	}
	return result
}
