package api

import "github.com/ifnodoraemon/airoute/internal/storage"

func init() {
	storage.EnableSQLiteTemplateCache()
}
