package controlplane

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestVideoWorkerPollsOnlyPinnedChannel(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	repo := storage.NewRepository(db)
	u := &storage.UserRecord{Username: "video-test", Role: "user", Status: "active"}
	require.NoError(t, repo.CreateUser(u))
	ctx := context.Background()
	task := storage.VideoTask{ID: "vid_1", Owner: fmt.Sprintf("user:%d:key:42", u.ID), UpstreamID: "upstream-task", ChannelName: "video", BaseURL: "https://video.invalid/v1", Model: "sora"}
	require.NoError(t, repo.SaveVideoTask(ctx, &task))
	previous := provider.SharedDefaultHTTPClient
	defer func() { provider.SharedDefaultHTTPClient = previous }()
	calls := 0
	provider.SharedDefaultHTTPClient = &http.Client{Transport: regressionTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		require.Equal(t, "GET", r.Method)
		require.Equal(t, "https://video.invalid/v1/videos/upstream-task", r.URL.String())
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"id":"upstream-task","object":"video","status":"completed","progress":100}`))}, nil
	})}
	h := AdminHandler{repo: repo, dispatcher: router.NewDispatcher([]model.ChannelConfig{{Name: "video", BaseURL: task.BaseURL, Status: "active", Protocols: []string{"videos"}, Models: []string{"sora"}, Weight: 1}})}
	h.pollVideo(ctx, task)
	require.Equal(t, 1, calls)
	tasks, _, err := repo.ListVideoTasks(ctx, task.Owner, "", 20, false)
	require.NoError(t, err)
	require.Equal(t, "completed", tasks[0].Status)
	require.Equal(t, 100, tasks[0].Progress)
	counts, err := repo.NotificationUnreadCounts(ctx, u.ID)
	require.NoError(t, err)
	require.EqualValues(t, 1, counts.UnreadCount)
}
