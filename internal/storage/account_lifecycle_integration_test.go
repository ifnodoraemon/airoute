//go:build integration

package storage

import "testing"

func TestPostgresFlow63(t *testing.T) { checkAccountLifecycle(t, testPostgresURL(t)) }
