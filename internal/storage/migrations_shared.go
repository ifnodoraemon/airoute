package storage

// sharedMidMigrations returns schema migrations 16..42 shared identically by
// SQLite and PostgreSQL.
func sharedMidMigrations() []Migration {
	return []Migration{
		{Version: 16, Name: "independent_model_routes", Up: createModelRoutesTable},
		{Version: 17, Name: "usage_pricing_snapshot", Up: addUsagePricingSnapshot},
		{Version: 18, Name: "usage_log_query_indexes", Up: addUsageLogQueryIndexes},
		{Version: 19, Name: "usage_log_search_indexes", Up: addUsageLogSearchIndexes},
		{Version: 20, Name: "usage_log_sqlite_fts", Up: addUsageLogFTSIndex},
		{Version: 21, Name: "usage_log_billing_id", Up: addUsageLogBillingID},
		{Version: 22, Name: "usage_log_cost_units_backfill", Up: backfillUsageLogCostUnits},
		{Version: 23, Name: "billing_settlements", Up: addBillingSettlements},
		{Version: 24, Name: "reclassify_client_canceled", Up: reclassifyClientCanceledUsageLogs},
		{Version: 25, Name: "oauth_identities", Up: createOAuthIdentities},
		{Version: 26, Name: "video_tasks", Up: createVideoTasks},
		{Version: 27, Name: "users_email_unique", Up: createUsersEmailUniqueIndex},
		{Version: 28, Name: "operational_indexes", Up: addOperationalIndexes},
		{Version: 29, Name: "api_key_digests", Up: migrateAPIKeysToDigests},
		{Version: 31, Name: "response_contexts", Up: createResponseContexts},
		{Version: 32, Name: "legacy_usage_log_reasons", Up: rewriteLegacyUsageLogReasons},
		{Version: 33, Name: "billing_counter_artifact_repair", Up: repairDeletedAuditCounterDrift},
		{Version: 34, Name: "drop_legacy_nano_money_mirrors", Up: dropLegacyNanoMoneyColumns},
		{Version: 37, Name: "supplier_costs", Up: CreateSupplierCosts},
		{Version: 39, Name: "api_key_public_ids", Up: addAPIKeyPublicIDs},
		{Version: 40, Name: "drop_legacy_governance_objects", Up: dropLegacyGovernanceObjects},
		{Version: 41, Name: "billing_scale_indexes", Up: addBillingScaleIndexes},
		{Version: 42, Name: "storage_index_and_trace_search_repairs", Up: repairStorageIndexesAndTraceSearch},
	}
}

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
		{Version: 58, Name: "wallet_movements", Up: migrateWalletMovements},
		{Version: 59, Name: "admin_operations", Up: migrateChanges},
		{Version: 60, Name: "ops_alerts", Up: migrateAlerts},
		{Version: 61, Name: "enterprise_budgets", Up: migrateEnterprise},
		{Version: 62, Name: "support_video", Up: migrateFlow62},
		{Version: 63, Name: "account_lifecycle", Up: migrateFlow63},
		{Version: 64, Name: "operations_delivery", Up: migrateFlow64},
		{Version: 65, Name: "configuration_rollout", Up: migrateFlow65},
		{Version: 66, Name: "enterprise_period", Up: migrateFlow66},
		{Version: 67, Name: "supplier_closing", Up: migrateFlow67},
		{Version: 68, Name: "key_rotation", Up: migrateRotation},
		{Version: 69, Name: "wallet_sources_and_invoices", Up: migrateDocuments},
		{Version: 70, Name: "closed_account_invoice_guard", Up: installClosedAccountGuards},
		{Version: 71, Name: "user_session_version", Up: addUsersSessionVersion},
		{Version: 72, Name: "video_task_fields", Up: addVideoTaskFields},
	}
}
