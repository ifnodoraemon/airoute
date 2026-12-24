package controlplane

const (
	// DefaultUserKeyTPM is the token-per-minute allowance a self-service key gets
	// when the request does not ask for one. The value is a default rather than a
	// cap: a caller may ask for more (up to MaxSelfServiceKeyTPM).
	DefaultUserKeyTPM = 100000
	// DefaultUserKeyRPM is the request-per-minute allowance a self-service key
	// gets when the request does not ask for one.
	//
	// It mirrors the key every account receives at registration (RPM 60). Leaving
	// Self-service keys never default to unlimited; only admins may create unlimited keys.
	DefaultUserKeyRPM = 60
	// MaxSelfServiceKeyRPM caps what a self-service form may request. Values above
	// it are clamped rather than rejected: the effective value is returned in the
	// response, and granting more needs an administrator-created key.
	MaxSelfServiceKeyRPM = 6000
	// MaxSelfServiceKeyTPM caps the token allowance a self-service form may
	// request, for the same reason.
	MaxSelfServiceKeyTPM = 10_000_000
)

// clampSelfServiceRPM applies the self-service RPM policy to one value: a
// non-positive request means "no preference" and gets the safe default, and a
// request above the cap is clamped rather than rejected.
//
// Single definition of the self-service RPM policy shared across creation and updates.
func clampSelfServiceRPM(rpm int) int {
	switch {
	case rpm <= 0:
		return DefaultUserKeyRPM
	case rpm > MaxSelfServiceKeyRPM:
		return MaxSelfServiceKeyRPM
	default:
		return rpm
	}
}

// clampSelfServiceTPM is clampSelfServiceRPM for tokens per minute.
func clampSelfServiceTPM(tpm int) int {
	switch {
	case tpm <= 0:
		return DefaultUserKeyTPM
	case tpm > MaxSelfServiceKeyTPM:
		return MaxSelfServiceKeyTPM
	default:
		return tpm
	}
}

// clampSelfServiceQuotas clamps both quotas together, which is what the creation
// paths need: a request that omits or zeroes either value must end up with a
// bounded key.
func clampSelfServiceQuotas(rpm, tpm int) (int, int) {
	return clampSelfServiceRPM(rpm), clampSelfServiceTPM(tpm)
}
