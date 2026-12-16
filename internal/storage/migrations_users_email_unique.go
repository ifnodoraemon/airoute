package storage

import "fmt"

// usersEmailUniqueIndex is the name of the partial unique index created by
// migration 27. The registration path also matches on it when classifying a
// driver unique-violation error.
const usersEmailUniqueIndex = "uq_users_email_lower"

// createUsersEmailUniqueIndex adds case-insensitive uniqueness for the email
// login identifier.
//
// The unique index makes the database authoritative for email uniqueness so
// concurrent registrations cannot share an email; violations map to ErrEmailAlreadyRegistered.
//
// The index is partial: accounts without an email address (NULL or ”) keep
// working and are not constrained, including the many legacy rows created before
// email was collected.
//
// Existing deployments that already contain duplicates would fail the DDL. That
// must not abort startup (it would leave the gateway down after an upgrade), so
// the failure is reported with the remediation instead; registration keeps its
// own conflict check as a fallback until the data is cleaned up.
func createUsersEmailUniqueIndex(db *DB) error {
	statement := `CREATE UNIQUE INDEX IF NOT EXISTS ` + usersEmailUniqueIndex + ` ON users (LOWER(email)) WHERE email <> ''`
	if _, err := db.DB.Exec(statement); err != nil {
		// Deferred, not fatal: record no version so every restart retries, and
		// keep registration's own conflict check as the fallback until the data
		// is cleaned up. Aborting startup would leave the gateway down after an
		// upgrade because of two legacy rows sharing an address.
		return fmt.Errorf("%w: could not create the case-insensitive unique index on users.email (merge or clear duplicate users.email values, then restart): %v",
			errMigrationDeferred, err)
	}
	return nil
}
