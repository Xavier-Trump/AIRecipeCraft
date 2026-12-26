package main

import (
	"context"
	"net/http"
	"reflect"
	"sync"
	"time"
)

type provider func(context.Context, request) ([]byte, error)

type response struct {
	Usage     *modelUsage `json:"usage,omitempty"`
	Status    int         `json:"-"`
	RequestID string      `json:"requestId"`
	Source    string      `json:"source,omitempty"`
	Recipes   []recipe    `json:"recipes,omitempty"`
	Issues    []string    `json:"issues"`
	Code      string      `json:"code,omitempty"`
}

func failure(id string, status int, code string, issues ...string) response {
	if issues == nil {
		issues = []string{}
	}
	return response{Status: status, RequestID: id, Code: code, Issues: issues}
}

type limits struct {
	PerMinute int
	PerDay    int
	Timeout   time.Duration
}

type operation struct {
	input    request
	deadline time.Time
	done     chan struct{}
	cancel   context.CancelFunc
	waiters  int
	result   response
	expires  time.Time
}

type service struct {
	model      *service
	generate   provider
	limits     limits
	mu         sync.Mutex
	operations map[string]*operation
	recent     []time.Time
	day        string
	count      int
}

func newService(generate provider, config limits) *service {
	return &service{generate: generate, limits: config, operations: make(map[string]*operation)}
}

// Admission and registration share a lock. Only a new provider dispatch
// consumes a slot, including one later cancelled or timed out.
func (s *service) reserve(now time.Time) string {
	day := now.UTC().Format(time.DateOnly)
	if day != s.day {
		s.day, s.count = day, 0
	}
	if s.count >= s.limits.PerDay {
		return "daily_budget_exhausted"
	}
	cutoff := now.Add(-time.Minute)
	for len(s.recent) > 0 && !s.recent[0].After(cutoff) {
		s.recent = s.recent[1:]
	}
	if len(s.recent) >= s.limits.PerMinute {
		return "rate_limited"
	}
	s.recent = append(s.recent, now)
	s.count++
	return ""
}

func (s *service) submit(ctx context.Context, input request) response {
	id := input.RequestID
	if s.generate == nil {
		return failure(id, http.StatusServiceUnavailable, "not_configured")
	}
	s.mu.Lock()
	if ctx.Err() != nil {
		s.mu.Unlock()
		return response{}
	}
	now := time.Now()
	for key, op := range s.operations {
		if !op.expires.IsZero() && !op.expires.After(now) {
			delete(s.operations, key)
		}
	}
	op := s.operations[id]
	if op != nil {
		if !reflect.DeepEqual(op.input, input) {
			s.mu.Unlock()
			return failure(id, http.StatusConflict, "request_conflict")
		}
	} else {
		if code := s.reserve(now); code != "" {
			s.mu.Unlock()
			return failure(id, http.StatusTooManyRequests, code)
		}
		// A client disconnect must not cancel work still needed by a second caller.
		// Use microsecond precision so a sub-tick timeout expires immediately
		// even on platforms where the system clock advances in coarse steps.
		deadline := now.Add(s.limits.Timeout.Truncate(time.Microsecond))
		work, cancel := context.WithDeadline(context.Background(), deadline)
		op = &operation{input: input, deadline: deadline, done: make(chan struct{}), cancel: cancel}
		s.operations[id] = op
		context.AfterFunc(work, func() {
			if work.Err() == context.DeadlineExceeded {
				s.finish(op, failure(id, http.StatusGatewayTimeout, "timeout"))
			}
		})
		go s.run(work, op)
	}
	op.waiters++
	s.mu.Unlock()

	select {
	case <-op.done:
		return op.result
	case <-ctx.Done():
		s.mu.Lock()
		op.waiters--
		if op.waiters == 0 && op.expires.IsZero() {
			delete(s.operations, id)
			op.cancel()
		}
		s.mu.Unlock()
		return response{}
	}
}

func (s *service) run(ctx context.Context, op *operation) {
	id := op.input.RequestID
	raw, err := s.generate(ctx, op.input)
	if ctx.Err() != nil {
		return
	}
	if err != nil {
		code := "upstream_error"
		if known, ok := err.(providerError); ok {
			code = string(known)
		}
		s.finish(op, failure(id, http.StatusBadGateway, code))
		return
	}
	if op.input.Source == "deepseek" {
		s.finish(op, modelResult(op.input, raw))
		return
	}
	dishes, issues := candidates(op.input, raw)
	if len(dishes) == 0 {
		s.finish(op, failure(id, http.StatusBadGateway, "no_valid_recipes", issues...))
		return
	}
	s.finish(op, response{Status: http.StatusOK, RequestID: id, Source: "fixture", Recipes: dishes, Issues: issues})
}

func (s *service) finish(op *operation, result response) {
	s.mu.Lock()
	defer s.mu.Unlock()
	// A timed-out or abandoned invocation may still return late.
	if s.operations[op.input.RequestID] != op || !op.expires.IsZero() {
		return
	}
	// The timer callback may run after the provider returns. Check the actual
	// deadline under the same lock that publishes the result.
	now := time.Now()
	if !now.Before(op.deadline) {
		result = failure(op.input.RequestID, http.StatusGatewayTimeout, "timeout")
	}
	op.result = result
	op.expires = now.Add(5 * time.Minute)
	close(op.done)
	op.cancel()
}
