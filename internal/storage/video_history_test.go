package storage

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestVideoHistoryScopeAndLimit(t *testing.T) {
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
	tasks, err := repo.ListVideoTasks(ctx, owner)
	if err != nil || len(tasks) != 50 || tasks[0].ID != owner+"-50" || tasks[49].ID != owner+"-01" || tasks[0].CreatedAt.IsZero() {
		t.Fatalf("history: %v %v", tasks, err)
	}
}
