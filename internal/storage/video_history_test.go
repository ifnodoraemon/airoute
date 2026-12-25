package storage

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestVideoHistoryScopeLimitAndCursor(t *testing.T) {
	dsn := os.Getenv("AIROUTE_VIDEO_TEST_DSN")
	if dsn == "" {
		dsn = filepath.Join(t.TempDir(), "video.db")
	}
	db, err := OpenDB(dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := NewRepository(db)
	ctx := context.Background()
	owner := NewBillingID()
	defer db.Exec("DELETE FROM video_tasks WHERE owner IN (?, ?)", owner, owner+"other")
	for i := 0; i < 52; i++ {
		task := &VideoTask{ID: fmt.Sprintf("%s-%02d", owner, i), Owner: owner, Model: "video"}
		if i == 51 {
			task.Owner += "other"
		}
		if err := repo.SaveVideoTask(ctx, task); err != nil {
			t.Fatal(err)
		}
	}
	tasks, hasMore, err := repo.ListVideoTasks(ctx, owner, "", 50, false)
	if err != nil || len(tasks) != 50 || !hasMore || tasks[0].ID != owner+"-50" || tasks[49].ID != owner+"-01" || tasks[0].CreatedAt == 0 {
		t.Fatalf("history: %v %v %v", tasks, hasMore, err)
	}
	// The cursor is exclusive and the owner scope still holds.
	next, more, err := repo.ListVideoTasks(ctx, owner, owner+"-40", 5, false)
	if err != nil || len(next) != 5 || !more || next[0].ID != owner+"-39" {
		t.Fatalf("cursor page: %v %v %v", next, more, err)
	}
	// order=asc returns the oldest first.
	asc, _, err := repo.ListVideoTasks(ctx, owner, "", 3, true)
	if err != nil || len(asc) != 3 || asc[0].ID != owner+"-00" {
		t.Fatalf("asc page: %v %v", asc, err)
	}
}
