package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestQuote(t *testing.T) {
	handler := NewHandler(1299)
	for _, tt := range []struct {
		query string
		code  int
	}{
		{"quantity=2", http.StatusOK},
		{"quantity=0", http.StatusBadRequest},
		{"quantity=101", http.StatusBadRequest},
		{"quantity=abc", http.StatusBadRequest},
		{"", http.StatusBadRequest},
	} {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/quote?"+tt.query, nil))
		if w.Code != tt.code {
			t.Fatalf("%s: status %d, want %d", tt.query, w.Code, tt.code)
		}
		if w.Code == http.StatusOK && strings.TrimSpace(w.Body.String()) != `{"totalCents":2598}` {
			t.Fatalf("unexpected response: %s", w.Body.String())
		}
	}
}
