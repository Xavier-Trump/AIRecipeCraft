package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

func post(ctx context.Context, handler http.Handler, body []byte) *httptest.ResponseRecorder {
	req := httptest.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	record := httptest.NewRecorder()
	handler.ServeHTTP(record, req)
	return record
}

func TestHTTPBatch(t *testing.T) {
	generate, err := fixtures("../web/src/menus.json")
	if err != nil {
		t.Fatal(err)
	}
	handler := newService(generate, limits{PerMinute: 10, PerDay: 10, Timeout: time.Second}).handler()
	t.Run("four servings", func(t *testing.T) {
		input := a04Request()
		input.Servings = 4
		rec := post(t.Context(), handler, jsonBytes(t, input))
		var out response
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		if rec.Code != 200 || len(out.Recipes) != 3 || out.Recipes[0].Servings != 4 ||
			*out.Recipes[0].Needs[0].Amount != 4 || !strings.Contains(out.Recipes[0].Steps[2], "1200mL") {
			t.Fatal("expected scaled soup recipe for four")
		}
	})
	for _, tc := range []struct {
		name  string
		limit int
		want  int
		ids   []string
	}{
		{"normal", 20, 200, []string{"light-soup", "light-steam", "light-pepper"}},
		{"partial", 16, 200, []string{"light-soup", "light-pepper"}},
		{"empty", 10, 502, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := a04Request()
			input.RequestID = tc.name
			input.Filters.Limit = tc.limit
			rec := post(t.Context(), handler, jsonBytes(t, input))
			var out response
			if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
				t.Fatal(err)
			}
			if rec.Code != tc.want || out.RequestID != tc.name || !slices.Equal(recipeIDs(out.Recipes), tc.ids) {
				t.Fatal(rec.Code, out.Code, recipeIDs(out.Recipes))
			}
			if rec.Code == 200 && out.Source != "fixture" {
				t.Fatal(out.Source)
			}
			if len(tc.ids) < 3 && !slices.Contains(out.Issues, "insufficient_recipes") {
				t.Fatal(out.Issues)
			}
		})
	}
}

func TestRejectionsBeforeDispatch(t *testing.T) {
	input := a04Request()
	valid := jsonBytes(t, input)
	var calls atomic.Int32
	svc := newService(func(context.Context, request) ([]byte, error) { calls.Add(1); return light, nil }, limits{1, 1, time.Second})
	handler := svc.handler()
	input.Stock[0].Amount = testAmount(-1)
	for _, bad := range [][]byte{jsonBytes(t, input), []byte("{}"), append(valid, valid...), []byte("null"), bytes.Repeat([]byte(" "), 129<<10)} {
		if rec := post(t.Context(), handler, bad); rec.Code != 400 {
			t.Fatalf("bad input: %d", rec.Code)
		}
	}
	if calls.Load() != 0 {
		t.Fatal("invalid request dispatched")
	}
	if rec := post(t.Context(), handler, valid); rec.Code != 200 {
		t.Fatal(rec.Code)
	}
	if calls.Load() != 1 {
		t.Fatal("valid dispatch count", calls.Load())
	}
}

func TestSharedGeneration(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		release := make(chan struct{})
		var calls atomic.Int32
		svc := newService(func(ctx context.Context, _ request) ([]byte, error) {
			calls.Add(1)
			select {
			case <-release:
				return light, nil
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}, limits{1, 1, time.Minute})
		handler := svc.handler()
		input := a04Request()
		raw := jsonBytes(t, input)
		first, cancel := context.WithCancel(t.Context())
		defer cancel()
		firstDone := make(chan struct{})
		go func() { post(first, handler, raw); close(firstDone) }()
		synctest.Wait()
		results := make(chan int, 8)
		for range cap(results) {
			go func() { results <- post(t.Context(), handler, raw).Code }()
		}
		synctest.Wait()
		input.Servings = 3
		if rec := post(t.Context(), handler, jsonBytes(t, input)); rec.Code != 409 {
			t.Fatal(rec.Code)
		}
		cancel()
		<-firstDone
		synctest.Wait()
		if len(results) != 0 {
			t.Fatal("other clients lost their pending result")
		}
		close(release)
		for range cap(results) {
			if code := <-results; code != 200 {
				t.Fatal(code)
			}
		}
		if rec := post(t.Context(), handler, raw); rec.Code != 200 || calls.Load() != 1 {
			t.Fatal("replay", rec.Code, calls.Load())
		}
	})
}

func TestCancellationAndLateResponse(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var calls atomic.Int32
		late := make(chan struct{})
		cancelled := make(chan struct{})
		svc := newService(func(ctx context.Context, _ request) ([]byte, error) {
			if calls.Add(1) == 1 {
				<-ctx.Done()
				close(cancelled)
				<-late
				return []byte("[]"), nil
			}
			return light, nil
		}, limits{3, 2, time.Minute})
		input := a04Request()
		ctx, cancel := context.WithCancel(t.Context())
		go svc.submit(ctx, input)
		synctest.Wait()
		cancel()
		<-cancelled
		if out := svc.submit(t.Context(), input); out.Status != 200 {
			t.Fatal(out.Code)
		}
		close(late)
		synctest.Wait()
		if out := svc.submit(t.Context(), input); out.Status != 200 {
			t.Fatal("late result replaced retry")
		}
		input.RequestID = "another"
		if out := svc.submit(t.Context(), input); out.Code != "daily_budget_exhausted" || calls.Load() != 2 {
			t.Fatal(out.Code, calls.Load())
		}
	})
}

func TestTimeoutAndLimits(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		svc := newService(func(ctx context.Context, _ request) ([]byte, error) {
			<-ctx.Done()
			time.Sleep(time.Second)
			return light, nil
		}, limits{1, 2, 2 * time.Second})
		input := a04Request()
		start := time.Now()
		if out := svc.submit(t.Context(), input); out.Status != 504 || time.Since(start) != 2*time.Second {
			t.Fatal(out.Code, time.Since(start))
		}
		time.Sleep(time.Second)
		if out := svc.submit(t.Context(), input); out.Status != 504 {
			t.Fatal("late success")
		}
		input.RequestID = "second"
		if out := svc.submit(t.Context(), input); out.Code != "rate_limited" {
			t.Fatal(out.Code)
		}
		time.Sleep(time.Minute)
		if out := svc.submit(t.Context(), input); out.Status != 504 {
			t.Fatal(out.Code)
		}
		time.Sleep(6 * time.Minute)
		if out := svc.submit(t.Context(), input); out.Code != "daily_budget_exhausted" {
			t.Fatal(out.Code)
		}
		time.Sleep(24 * time.Hour)
		if out := svc.submit(t.Context(), input); out.Status != 504 {
			t.Fatal(out.Code)
		}
		// Let the deliberately late provider finish before the fake clock stops.
		time.Sleep(time.Second)
		synctest.Wait()
	})
}

func TestExpiredDeadlineBeatsFastProvider(t *testing.T) {
	svc := newService(func(context.Context, request) ([]byte, error) { return light, nil }, limits{1, 1, time.Nanosecond})
	if out := svc.submit(t.Context(), a04Request()); out.Status != 504 {
		t.Fatalf("expired request returned %d", out.Status)
	}
}

func TestProviderErrors(t *testing.T) {
	broken := func(context.Context, request) ([]byte, error) { return nil, errors.New("private provider details") }
	for status, generate := range map[int]provider{502: broken, 503: nil} {
		api := newService(generate, limits{1, 1, time.Second}).handler()
		rec := post(t.Context(), api, jsonBytes(t, a04Request()))
		if rec.Code != status || strings.Contains(rec.Body.String(), "private") {
			t.Fatal(rec.Code)
		}
	}
}
