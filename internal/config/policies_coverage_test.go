package config

import (
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// Policy getters read env first, then the config struct, then a safe default.
// They had no direct coverage, so a precedence regression (env ignored, or a
// default leaking a credential) would only surface in production.
func TestPolicyGetterPrecedence(t *testing.T) {
	cfg := &Config{}
	cfg.Admin.Username = "cfg-admin"
	cfg.Admin.Password = "cfg-pass"
	cfg.Server.PublicURL = "https://cfg.example/"
	cfg.Auth.TokenExpiryHours = 24
	yes := true
	cfg.Auth.RequireEmailVerification = &yes

	t.Setenv("GATEWAY_ADMIN_USER", "")
	t.Setenv("GATEWAY_ADMIN_USERNAME", "")
	t.Setenv("GATEWAY_ADMIN_PASSWORD", "")
	t.Setenv("PUBLIC_URL", "")
	t.Setenv("GATEWAY_PUBLIC_URL", "")
	t.Setenv("TOKEN_EXPIRY_HOURS", "")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "")
	t.Setenv("ALLOW_REGISTRATION", "")
	t.Setenv("SMTP_HOST", "")

	if got := cfg.GetAdminUsername(); got != "cfg-admin" {
		t.Errorf("config admin username = %q", got)
	}
	if got := cfg.GetAdminPassword(); got != "cfg-pass" {
		t.Errorf("config admin password = %q", got)
	}
	if got := cfg.GetPublicURL(); got != "https://cfg.example" {
		t.Errorf("config public URL = %q (trailing slash must be trimmed)", got)
	}
	if got := cfg.GetTokenExpiryHours(); got != 24 {
		t.Errorf("config token expiry = %d", got)
	}
	if !cfg.IsEmailVerificationRequired() {
		t.Error("config email verification flag should win over empty env")
	}
	if cfg.IsRegistrationAllowed() {
		t.Error("registration defaults to disabled")
	}

	// Environment overrides the config struct.
	t.Setenv("GATEWAY_ADMIN_USER", " env-admin ")
	t.Setenv("GATEWAY_ADMIN_PASSWORD", "env-pass")
	t.Setenv("PUBLIC_URL", "https://env.example/")
	t.Setenv("TOKEN_EXPIRY_HOURS", "12")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	t.Setenv("ALLOW_REGISTRATION", "1")
	if got := cfg.GetAdminUsername(); got != "env-admin" {
		t.Errorf("env admin username = %q", got)
	}
	if got := cfg.GetAdminPassword(); got != "env-pass" {
		t.Errorf("env admin password = %q", got)
	}
	if got := cfg.GetPublicURL(); got != "https://env.example" {
		t.Errorf("env public URL = %q", got)
	}
	if got := cfg.GetTokenExpiryHours(); got != 12 {
		t.Errorf("env token expiry = %d", got)
	}
	if !cfg.IsEmailVerificationRequired() || !cfg.IsRegistrationAllowed() {
		t.Error("env booleans should enable the policy")
	}

	// Invalid env values fall back with safe defaults.
	t.Setenv("TOKEN_EXPIRY_HOURS", "not-a-number")
	t.Setenv("GATEWAY_ADMIN_USER", "")
	t.Setenv("GATEWAY_ADMIN_USERNAME", "")
	t.Setenv("GATEWAY_ADMIN_PASSWORD", "")
	t.Setenv("PUBLIC_URL", "")
	t.Setenv("GATEWAY_PUBLIC_URL", "")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "")
	t.Setenv("ALLOW_REGISTRATION", "")
	t.Setenv("SMTP_HOST", "")
	empty := &Config{}
	if got := empty.GetTokenExpiryHours(); got != 168 {
		t.Errorf("default token expiry = %d, want 168", got)
	}
	if got := empty.GetAdminUsername(); got != "admin" {
		t.Errorf("default admin username = %q", got)
	}
	if got := empty.GetAdminPassword(); got != "admin123" {
		t.Errorf("default admin password = %q", got)
	}
	if got := empty.GetPublicURL(); got != "" {
		t.Errorf("default public URL = %q, want empty", got)
	}
	// A public URL without a scheme is refused rather than echoed back.
	t.Setenv("PUBLIC_URL", "example.com")
	if got := empty.GetPublicURL(); got != "" {
		t.Errorf("scheme-less PUBLIC_URL must be ignored, got %q", got)
	}
	// SMTP configured means email verification is required by default.
	t.Setenv("SMTP_HOST", "smtp.example")
	if !empty.IsEmailVerificationRequired() {
		t.Error("SMTP_HOST should imply email verification by default")
	}
}

// ResolveValidationLevel: a per-key override wins over the model rule, and a
// nil key keeps the model rule's level.
func TestResolveValidationLevel(t *testing.T) {
	cfg := &Config{}
	cfg.ModelValidation.DefaultLevel = "lenient"
	cfg.ModelValidation.Rules = []ModelValidationRule{{Model: "strict-*", Level: "strict"}}
	level, rule := cfg.ResolveValidationLevel("strict-model", "openai", nil)
	if level != "strict" || rule == nil {
		t.Fatalf("model rule level = %q rule=%v", level, rule)
	}
	level, _ = cfg.ResolveValidationLevel("strict-model", "openai", &model.APIKeyConfig{FormatValidation: "off"})
	if level != "off" {
		t.Fatalf("key override level = %q, want off", level)
	}
	level, _ = cfg.ResolveValidationLevel("other", "openai", nil)
	if level != "lenient" {
		t.Fatalf("default level = %q, want lenient", level)
	}
	level, _ = cfg.ResolveValidationLevel("other", "openai", &model.APIKeyConfig{FormatValidation: " STRICT "})
	if level != "strict" {
		t.Fatalf("key override should be normalized: %q", level)
	}
}
