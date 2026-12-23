//go:build e2e

package e2e

import (
	"fmt"
	"testing"
	"time"
)

type changesPage struct {
	Data struct {
		Nodes    []string
		Channels []struct {
			ID, Base int64
			Timeout  int
		}
		Rollouts []struct {
			ID       int64
			Phase    string
			Receipts []struct{ Node, State string }
		}
	}
}

const changesAPI = "/api/v1/admin/system/changes"

func waitForChange(t *testing.T, token string, check func(changesPage) bool) changesPage {
	t.Helper()
	var page changesPage
	for end := time.Now().Add(15 * time.Second); time.Now().Before(end); time.Sleep(300 * time.Millisecond) {
		page = changesPage{}
		requestJSON(t, "GET", changesAPI, token, "", &page)
		if check(page) {
			return page
		}
	}
	t.Fatalf("change not confirmed by nodes: %+v", page)
	return page
}

func TestE2E_NodeReceipts(t *testing.T) {
	if getEnv("AIROUTE_E2E_ISOLATED", "") != "1" {
		t.Skip("isolated deployment only")
	}
	token := loginAdmin(t)
	page := waitForChange(t, token, func(p changesPage) bool { return len(p.Data.Nodes) == 2 && len(p.Data.Channels) > 0 })
	ch := page.Data.Channels[0]
	target := page.Data.Nodes[0]
	var start struct{ ID int64 }
	requestJSON(t, "POST", changesAPI+"/rollouts", token, fmt.Sprintf(`{"node":%q,"base":%d,"channel_id":%d,"candidate":%d}`, target, ch.Base, ch.ID, ch.Timeout+1), &start)
	applied := func(phase string, count int) func(changesPage) bool {
		return func(p changesPage) bool {
			for _, r := range p.Data.Rollouts {
				if r.ID != start.ID || r.Phase != phase || len(r.Receipts) != count {
					continue
				}
				for _, receipt := range r.Receipts {
					if receipt.State != "applied" || phase == "trial" && receipt.Node != target {
						return false
					}
				}
				return true
			}
			return false
		}
	}
	waitForChange(t, token, applied("trial", 1))
	requestJSON(t, "POST", fmt.Sprintf("%s/rollouts/%d/promote", changesAPI, start.ID), token, fmt.Sprintf(`{"confirm_id":%d}`, start.ID), nil)
	page = waitForChange(t, token, applied("promoted", 2))
	for _, updated := range page.Data.Channels {
		if updated.ID == ch.ID && updated.Timeout == ch.Timeout+1 && updated.Base > ch.Base {
			return
		}
	}
	t.Fatal("promoted channel does not reflect candidate version")
}
