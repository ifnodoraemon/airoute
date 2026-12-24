//go:build integration

package storage

import (
	"fmt"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestPostgresPaymentLifecycle(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	require.NoError(t, err)
	defer db.Close()
	paymentStorageSuite(t, db)
	checkPaymentQueues(t, db, fmt.Sprintf("queue-%d", time.Now().UnixNano()))
	testKeyRotation(t, NewRepository(db), NewBillingID())
}
