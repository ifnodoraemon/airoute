package storage

// postgresChargeMergeSQL executes the three settlement statements per key —
// UPDATE api_keys counters, UPDATE users wallet, and (on refusal) SELECT users
// admin flag — in a single round trip.
//
// Equivalence with the portable path, piece by piece:
//   - key_update updates api_keys counters identically.
//   - wallet_update is identical to deductWallet's users UPDATE: integer subtraction
//     with the `role <> 'admin'` exemption. `AND ? > 0` reproduces deductWallet's
//     early return for zero-unit charges.
//   - owner_is_admin checks `role = 'admin'` when refused; NULL/absent users scan as 0.
//   - the count columns distinguish "key row missing" from "wallet refused" without
//     another query, and balance_units feeds the overdraft accounting.
//
// The caller first locks all affected keys, then all affected wallets, in sorted
// order. Admission follows that key-to-wallet order as well.
//
// Every placeholder is cast explicitly. lib/pq sends parameters as untyped text, so
// the server infers their types from context, and a bare `? > 0` infers *integer* —
// which overflows on a 2.5-CNY charge (2.5e9 units) with a confusing 22003 error
// instead of a settlement. The casts pin the intended types.
const postgresChargeMergeSQL = `
WITH key_update AS (
	UPDATE api_keys
	   SET used_cost_units = COALESCE(used_cost_units, 0) + CAST(? AS BIGINT),
	       used_tokens = used_tokens + CAST(? AS BIGINT),
	       updated_at = CURRENT_TIMESTAMP
	 WHERE key = CAST(? AS TEXT)
	 RETURNING user_id
), wallet_update AS (
	UPDATE users u
	   SET balance_units = COALESCE(u.balance_units, 0) - CAST(? AS BIGINT),
	       updated_at = CURRENT_TIMESTAMP
	  FROM key_update k
	 WHERE u.id = k.user_id
	   AND u.role <> 'admin'
	   AND CAST(? AS BIGINT) > 0
	 RETURNING u.balance_units
)
SELECT (SELECT COUNT(*) FROM key_update) AS key_rows,
       (SELECT COUNT(*) FROM wallet_update) AS wallet_rows,
       COALESCE((SELECT balance_units FROM wallet_update LIMIT 1), 0) AS balance_units,
       COALESCE((SELECT CASE WHEN u.role = 'admin' THEN 1 ELSE 0 END
                   FROM users u
                  WHERE u.id = (SELECT user_id FROM key_update)), 0) AS owner_is_admin`

// applyPostgresChargeMerges runs the merged statement once per key, in the sorted
// order the caller provides.
func (r *Repository) applyPostgresChargeMerges(tx *Tx, keys []string, keyUnits map[string]int64, keyTokens map[string]int64, keyTenant map[string]string, orphanTenantUnits map[string]int64, effects *settlementEffects) error {
	stmt, err := tx.Prepare(r.db.Rebind(postgresChargeMergeSQL))
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, key := range keys {
		units, tokens := keyUnits[key], keyTokens[key]
		if units <= 0 && tokens <= 0 {
			continue
		}
		args := []any{units, tokens, key, units, units}
		var keyRows, walletRows, balanceUnits, ownerIsAdmin int64
		if err := stmt.QueryRow(args...).Scan(&keyRows, &walletRows, &balanceUnits, &ownerIsAdmin); err != nil {
			return err
		}
		if walletRows > 0 {
			if err := effects.linkKey(tx, key); err != nil {
				return err
			}
			recordWalletDeductionEffect(balanceUnits, effects)
			continue
		}
		if units <= 0 {
			// Counter-only key: the wallet was never asked to move.
			continue
		}
		if ownerIsAdmin != 1 {
			effects.fallback(key, keyTenant[key])
		}
		fallbackChargeToTenant(key, keyTenant[key], units, ownerIsAdmin == 1, orphanTenantUnits)
	}
	return nil
}
