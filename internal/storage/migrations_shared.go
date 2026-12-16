package storage

// sharedLateMigrations returns schema migrations 44+ shared identically by
// SQLite and PostgreSQL.
func sharedLateMigrations() []Migration {
	return []Migration{
		{Version: 44, Name: "users_username_lower_unique", Up: createUsersUsernameUniqueLowerIndex},
		{Version: 45, Name: "api_keys_admin_disabled", Up: addAPIKeyAdminDisabledColumn},
		{Version: 46, Name: "channel_capacity", Up: addChannelCapacity},
		{Version: 47, Name: "retire_text_completions", Up: retireTextCompletions},
		{Version: 48, Name: "native_states", Up: createNativeStates},
		{Version: 49, Name: "payment_lifecycle", Up: addPaymentLifecycle},
		{Version: 50, Name: "thinking_configuration", Up: addThinkingConfiguration},
		{Version: 51, Name: "supplier_quote_fields", Up: addSupplierQuoteFields},
		{Version: 52, Name: "separate_channel_trails", Up: separateChannelTrails},
		{Version: 53, Name: "announcements_and_notifications", Up: createNotifications},
		{Version: 54, Name: "billing_reservations", Up: createBillingReservations},
		{Version: 55, Name: "drop_float_money_mirrors", Up: dropFloatMoneyColumns},
		{Version: 56, Name: "retire_unsafe_mcp_seeds", Up: retireUnsafeMCPSeeds},
		{Version: 57, Name: "billing_reservation_owners", Up: addReservationOwners},
	}
}
