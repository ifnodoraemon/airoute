package controlplane

import (
	"context"
	"encoding/base64"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestInvoiceRefundReview(t *testing.T) {
	ctx := context.Background()
	f := newPaymentFixture(t)
	require.Equal(t, 200, f.create("invoice-payment", 50).Code)
	f.paid()
	f.due()
	f.h.reconcileStripePayments(ctx)
	o := f.order()
	i := storage.Invoice{Number: o.OrderNo, Title: "company", TaxID: "request"}
	require.Error(t, f.repo.ChangeInvoice(ctx, "another", "apply", i, ""))
	require.NoError(t, f.repo.ChangeInvoice(ctx, o.Username, "apply", i, ""))
	require.Error(t, f.repo.ChangeInvoice(ctx, o.Username, "apply", i, ""))
	list, err := f.repo.Invoices(ctx, o.Username, "", 0)
	require.NoError(t, err)
	require.Len(t, list, 1)
	i = list[0]
	doc := base64.StdEncoding.EncodeToString([]byte("%PDF-1.7\nsynthetic\n%%EOF"))
	require.True(t, validInvoice(i, "issue", doc))
	require.NoError(t, f.repo.ChangeInvoice(ctx, "operator", "issue", i, doc))
	_, err = f.repo.InvoicePDF(ctx, "another", o.OrderNo)
	require.Error(t, err)
	pdf, err := f.repo.InvoicePDF(ctx, o.Username, o.OrderNo)
	require.NoError(t, err)
	require.Equal(t, doc, pdf)
	f.provider.refunds = []map[string]any{{"id": "re_payment", "amount": 500, "currency": "cny", "payment_intent": "pi_payment", "status": "succeeded"}}
	f.due()
	f.h.reconcileStripePayments(ctx)
	_, err = f.repo.InvoicePDF(ctx, o.Username, o.OrderNo)
	require.Error(t, err)
	rows, err := f.repo.Invoices(ctx, o.Username, "", 0)
	require.NoError(t, err)
	require.Equal(t, "review", rows[0].Status)
}
