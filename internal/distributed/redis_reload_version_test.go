package distributed

import "testing"

func TestReconcileLocalConfigVersionSkipsOwnPublish(t *testing.T) {
	local := int64(185)
	handleOwnReloadEvent(&local, 186, 186)
	if local != 186 {
		t.Fatalf("localVersion = %d after own broadcast, want 186", local)
	}
	if reconcileLocalConfigVersion(&local, 186, 186) {
		t.Fatal("own published version triggered spurious self-healing reload")
	}

	// Even when the local pub/sub echo was lost, publishedVer suppresses self-reload.
	lagging := int64(185)
	if reconcileLocalConfigVersion(&lagging, 186, 186) {
		t.Fatal("reconcile triggered self-healing reload against own publishedVer")
	}
	if lagging != 186 {
		t.Fatalf("lagging localVersion = %d, want 186", lagging)
	}

	// A peer node advancing the version to 187 must still trigger self-healing.
	if !reconcileLocalConfigVersion(&lagging, 186, 187) {
		t.Fatal("peer version bump 187 did not trigger self-healing reload")
	}
	if lagging != 187 {
		t.Fatalf("localVersion = %d after peer heal, want 187", lagging)
	}
}

func TestAdvancePublishedVersionIsMonotonic(t *testing.T) {
	var client Client
	client.advancePublishedVersion(10)
	client.advancePublishedVersion(8)
	client.advancePublishedVersion(12)
	if got := client.publishedVer.Load(); got != 12 {
		t.Fatalf("publishedVer = %d, want 12", got)
	}
}
