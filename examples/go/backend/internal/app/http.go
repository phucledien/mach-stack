package app

import (
	"encoding/json"
	"net/http"
	"strconv"

	"example.com/mach/go-backend/internal/domain"
)

func NewHandler(unitPriceCents int64) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /quote", func(w http.ResponseWriter, r *http.Request) {
		qty, err := strconv.ParseInt(r.URL.Query().Get("quantity"), 10, 64)
		if err != nil {
			http.Error(w, "invalid quantity", http.StatusBadRequest)
			return
		}
		total, err := domain.TotalCents(qty, unitPriceCents)
		if err != nil {
			http.Error(w, "invalid quote", http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(struct {
			TotalCents int64 `json:"totalCents"`
		}{TotalCents: total})
	})
	return mux
}
