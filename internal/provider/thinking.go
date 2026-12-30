package provider

import (
	"slices"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// PrepareThinkingRequest applies console intent independently for each route
// candidate. Native SDK settings stay intact on matching upstreams.
func PrepareThinkingRequest(req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*model.ChatCompletionRequest, error) {
	policy := channel.ThinkingPolicyFor(req.Model)
	if !policy.Active() {
		policy = nil
	}
	translated := req.AnthropicSource() != nil && model.ChatProviderType(channel, req) != model.ProviderAnthropic
	if translated {
		var err error
		req, err = translatedMessagesThinking(req, channel)
		if err != nil {
			return nil, err
		}
	}
	control, active, err := resolveCandidateThinkingControl(req, policy)
	if err != nil {
		return nil, err
	}
	if !active {
		return req, nil
	}
	profile, source := model.ResolveThinkingProfile(channel, req.Model)
	profile, source = translatedUnknownProfile(req, channel, translated, profile, source)
	if !model.ThinkingProfileCompatible(model.ChatProviderType(channel, req), profile) {
		return nil, &UnsupportedTranslationError{Reason: "thinking profile is incompatible with channel protocol"}
	}
	// Policy.Resolve has checked the requested effort. Check the mapped
	// effort again below, including restrictions inherited across fallback.
	if original := req.AnthropicSource(); translated && original != nil && original.OutputConfig["effort"] != nil {
		control.Effort = messagesEffort(control.Effort, profile.Efforts)
	}
	control, err = restrictThinkingEffort(req, control, profile, policy)
	if err != nil {
		return nil, err
	}
	if err := validateThinkingCandidate(req, channel, control, profile); err != nil {
		return nil, err
	}
	copy := copyThinkingRequest(req, channel, control, profile, source)
	if err := applyThinkingWire(copy, channel); err != nil {
		return nil, err
	}
	if UsesOpenAIResponsesTranslation(copy, channel) && copy.Native != nil && copy.Native.Protocol != model.NativeResponses {
		nativeCopy := *copy.Native
		nativeCopy.TranslateOnly = true
		copy.Native = &nativeCopy
	} else if req.Native != nil && !translated {
		if err := prepareNativeThinking(copy, req.Native); err != nil {
			return nil, err
		}
	}
	return copy, nil
}

func resolveCandidateThinkingControl(req *model.ChatCompletionRequest, policy *model.ThinkingPolicy) (model.ThinkingControl, bool, error) {
	raw := thinkingControlRaw(req)
	control := model.ThinkingControl{Mode: "auto"}
	if req.ThinkingIntent != nil {
		control = *req.ThinkingIntent
	} else if len(raw) > 0 {
		var err error
		control, err = DecodeThinkingControl(raw)
		if err != nil {
			return control, false, err
		}
	}
	if len(raw) == 0 && req.ThinkingIntent == nil && policy == nil {
		return control, false, nil
	}
	if len(raw) == 0 && req.ThinkingIntent == nil && hasNativeThinking(req) {
		if err := checkNativeThinkingPolicy(req, policy); err != nil {
			return control, false, err
		}
		return control, false, nil
	}
	if len(raw) > 0 && hasNativeThinking(req) {
		return control, false, &UnsupportedTranslationError{Reason: "do not combine thinking_control with provider-native thinking parameters"}
	}
	var err error
	control, err = policy.Resolve(control)
	if err != nil {
		return control, false, &UnsupportedTranslationError{Reason: err.Error()}
	}
	return control, true, nil
}

func restrictThinkingEffort(req *model.ChatCompletionRequest, control model.ThinkingControl, profile model.ThinkingProfile, policy *model.ThinkingPolicy) (model.ThinkingControl, error) {
	allowedEffort := func(effort string) bool {
		for _, restriction := range []*model.ThinkingPolicy{req.ThinkingIntentPolicy, policy} {
			if restriction != nil && restriction.AllowedEfforts != nil && !slices.Contains(restriction.AllowedEfforts, effort) {
				return false
			}
		}
		return true
	}
	if control.Mode == "on" {
		if control.Effort != "" && !allowedEffort(control.Effort) {
			return control, &UnsupportedTranslationError{Reason: "thinking effort is forbidden by the original route policy"}
		}
		restricted := (policy != nil && policy.AllowedEfforts != nil) || (req.ThinkingIntentPolicy != nil && req.ThinkingIntentPolicy.AllowedEfforts != nil)
		if control.Effort == "" && restricted {
			if allowedEffort(profile.DefaultEffort) {
				control.Effort = profile.DefaultEffort
			} else {
				for _, effort := range profile.Efforts {
					if allowedEffort(effort) {
						control.Effort = effort
						break
					}
				}
			}
			if control.Effort == "" {
				return control, &UnsupportedTranslationError{Reason: "no upstream thinking effort satisfies route restrictions"}
			}
		}
	}
	return control, nil
}

func validateThinkingCandidate(req *model.ChatCompletionRequest, channel *model.ChannelConfig, control model.ThinkingControl, profile model.ThinkingProfile) error {
	canUseResponses := (req.Native != nil && req.Native.Protocol == model.NativeResponses && !req.Native.TranslateOnly) ||
		(channel != nil && model.ResolveChannelCapabilities(channel).SupportsNativeWire(model.NativeResponses) && !IsNativeEndpointCachedUnsupported(channel, model.NativeResponses))
	if control.IncludeSummary != nil && *control.IncludeSummary && profile.Output != "summary" && profile.Output != "reasoning" && !(canUseResponses && profile.Wire == "openai") {
		return &UnsupportedTranslationError{Reason: "upstream cannot return thinking content or a summary for this call"}
	}
	if err := profile.Validate(control); err != nil {
		return &UnsupportedTranslationError{Reason: err.Error()}
	}
	if profile.ToolsRequireResponses && control.Mode != "off" && len(req.Tools) > 0 && !canUseResponses {
		return &UnsupportedTranslationError{Reason: "this model requires the Responses API for thinking with tools"}
	}
	return nil
}

func copyThinkingRequest(req *model.ChatCompletionRequest, channel *model.ChannelConfig, control model.ThinkingControl, profile model.ThinkingProfile, source string) *model.ChatCompletionRequest {
	copy := *req
	copy.Native = req.Native
	copy.Extra = make(model.ExtraFields, len(req.Extra))
	for k, v := range req.Extra {
		if k != "thinking_control" {
			copy.Extra[k] = v
		}
	}
	copy.PreparedThinking = &model.PreparedThinking{Control: control, Profile: profile, Source: source, UpstreamModel: channel.GetUpstreamModel(req.Model)}
	return &copy
}

// unknownThinkingProfile reports whether capability resolution produced no
// confirmation: an empty catalog match, the explicit "unknown" preset, or a
// preset whose wire dialect is unknown. Confirmed-unsupported and
// reasoning-only profiles are not unknown and keep their restrictions.
func unknownThinkingProfile(p model.ThinkingProfile) bool {
	return p.ID == "" || p.ID == "unknown" || p.Wire == "unknown"
}

// translatedUnknownProfile encodes a translated native-SDK thinking request for
// a model whose capability is unknown with the channel protocol's generic
// parameter dialect instead of refusing it: thinking/effort from the SDK is a
// direct client instruction, and the upstream decides whether it understands
// reasoning_effort. Confirmed-unsupported or restricted profiles are untouched.
func translatedUnknownProfile(req *model.ChatCompletionRequest, channel *model.ChannelConfig, translated bool, profile model.ThinkingProfile, source string) (model.ThinkingProfile, string) {
	if !translated || req.ThinkingIntent == nil || !unknownThinkingProfile(profile) {
		return profile, source
	}
	kind := model.ChatProviderType(channel, req)
	return model.ThinkingTransportProfile(model.ThinkingParameterProfile(kind, req.Model)), "protocol"
}
