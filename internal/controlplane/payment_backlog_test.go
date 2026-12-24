package controlplane

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestPendingPaymentProgressDuringStalledRecovery(t *testing.T) {
	f := newPaymentFixture(t)
	_, err := f.repo.GetDB().Exec(`WITH RECURSIVE batch(n) AS (
 SELECT 1 UNION ALL SELECT n+1 FROM batch WHERE n<1500)
 INSERT INTO recharge_orders(order_no,username,amount,currency,channel,status,idempotency_key,payment_mode,stripe_session_id)
 SELECT 'old-'||n,'history',50,'CNY','stripe','paid','key-'||n,'test','stalled-'||n FROM batch`)
	require.NoError(t, err)
	for i := range 20 {
		_, err := f.repo.SaveStripeEvent(storage.StripeEventRecord{ID: fmt.Sprint(i), Type: "checkout.session.completed", Mode: "test", ObjectID: fmt.Sprintf("stalled-event-%d", i)})
		require.NoError(t, err)
	}
	require.Equal(t, 200, f.create("new-pending", 50).Code)
	f.paid()
	f.due()
	stalled := make(chan string, 2)
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "stalled-") {
			select {
			case stalled <- r.URL.Path:
			case <-r.Context().Done():
			}
			<-r.Context().Done()
			return
		}
		f.provider.ServeHTTP(w, r)
	}))
	defer provider.Close()
	t.Setenv("STRIPE_API_BASE", provider.URL)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	done := make(chan struct{})
	go func() { defer close(done); f.h.reconcileStripePayments(ctx) }()
	defer func() { cancel(); <-done }()
	for range 2 {
		select {
		case <-stalled:
		case <-ctx.Done():
			t.Fatal("both slow queues should be active")
		}
	}
	require.Eventually(t, func() bool { return f.balance() == 60 }, 5*time.Second, 25*time.Millisecond)
}
