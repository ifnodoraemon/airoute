package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *Handler) executeSkillTools(_ context.Context, name string, args map[string]interface{}) (string, bool, bool) {
	switch name {
	case "airoute_search_skills":
		return h.toolSearchSkills(args)
	case "airoute_inspect_skill":
		return h.toolInspectSkill(args)
	case "airoute_get_skill_manifest":
		return h.toolGetSkillManifest(args)
	default:
		return "", false, false
	}
}

func (h *Handler) toolSearchSkills(args map[string]interface{}) (string, bool, bool) {
	if h.repo == nil {
		return "Storage repository not initialized", true, true
	}
	skills, err := h.repo.ListSkills()
	if err != nil {
		return fmt.Sprintf("List skills error: %v", err), true, true
	}
	catFilter, _ := args["category"].(string)
	queryFilter, _ := args["query"].(string)
	queryFilter = strings.ToLower(strings.TrimSpace(queryFilter))
	type skillSummary struct {
		ID          string   `json:"id"`
		Name        string   `json:"name"`
		Description string   `json:"description"`
		Category    string   `json:"category"`
		LoadingMode string   `json:"loading_mode"`
		Tools       []string `json:"tools"`
	}
	var list []skillSummary
	for _, s := range skills {
		if !skillMatchesFilter(s, catFilter, queryFilter) {
			continue
		}
		list = append(list, skillSummary{
			ID: s.ID, Name: s.Name, Description: s.Description,
			Category: s.Category, LoadingMode: s.LoadingMode, Tools: s.Tools,
		})
	}
	b, _ := json.MarshalIndent(list, "", "  ")
	return string(b), false, true
}

func skillMatchesFilter(s *storage.SkillRecord, catFilter, queryFilter string) bool {
	if !s.Enabled || (catFilter != "" && s.Category != catFilter) {
		return false
	}
	if queryFilter == "" {
		return true
	}
	if strings.Contains(strings.ToLower(s.Name), queryFilter) ||
		strings.Contains(strings.ToLower(s.Description), queryFilter) ||
		strings.Contains(strings.ToLower(s.ID), queryFilter) {
		return true
	}
	for _, t := range s.Tools {
		if strings.Contains(strings.ToLower(t), queryFilter) {
			return true
		}
	}
	return false
}

func (h *Handler) toolInspectSkill(args map[string]interface{}) (string, bool, bool) {
	skill, errText := h.loadEnabledSkill(args)
	if errText != "" {
		return errText, true, true
	}
	b, _ := json.MarshalIndent(struct {
		ID          string   `json:"id"`
		Name        string   `json:"name"`
		Description string   `json:"description"`
		Category    string   `json:"category"`
		Author      string   `json:"author"`
		Version     string   `json:"version"`
		LoadingMode string   `json:"loading_mode"`
		Tools       []string `json:"tools"`
		Enabled     bool     `json:"enabled"`
		Stage       string   `json:"stage_guidance"`
	}{
		ID: skill.ID, Name: skill.Name, Description: skill.Description,
		Category: skill.Category, Author: skill.Author, Version: skill.Version,
		LoadingMode: skill.LoadingMode, Tools: skill.Tools, Enabled: skill.Enabled,
		Stage: "Stage 2 Confirmed. Call 'airoute_get_skill_manifest' with skill_id to fetch full prompt instructions and schemas.",
	}, "", "  ")
	return string(b), false, true
}

func (h *Handler) toolGetSkillManifest(args map[string]interface{}) (string, bool, bool) {
	skill, errText := h.loadEnabledSkill(args)
	if errText != "" {
		return errText, true, true
	}
	if skill.Manifest != "" {
		return skill.Manifest, false, true
	}
	b, _ := json.MarshalIndent(skill, "", "  ")
	return string(b), false, true
}

func (h *Handler) loadEnabledSkill(args map[string]interface{}) (*storage.SkillRecord, string) {
	if h.repo == nil {
		return nil, "Storage repository not initialized"
	}
	skillID, _ := args["skill_id"].(string)
	if skillID == "" {
		return nil, "Error: 'skill_id' is required"
	}
	skill, err := h.repo.GetSkill(skillID)
	if err != nil {
		return nil, fmt.Sprintf("Skill [%s] not found: %v", skillID, err)
	}
	if !skill.Enabled {
		return nil, fmt.Sprintf("Skill [%s] is disabled", skillID)
	}
	return skill, ""
}
