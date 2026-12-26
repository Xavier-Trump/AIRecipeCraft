package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"time"
)

const endpoint = "/api/v1/recipes/generate"

//go:embed light.json
var light []byte

// Read the same recipes used by the preview, plus the A04 light meals.
func fixtures(path string) (provider, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var menus []struct {
		Recipes []recipe `json:"recipes"`
	}
	if err := json.Unmarshal(raw, &menus); err != nil {
		return nil, err
	}
	var dishes []recipe
	for _, menu := range menus {
		dishes = append(dishes, menu.Recipes...)
	}
	var extra []recipe
	if err := json.Unmarshal(light, &extra); err != nil {
		return nil, err
	}
	dishes = append(dishes, extra...)
	return func(ctx context.Context, input request) ([]byte, error) {
		matches := []recipe{}
		for _, dish := range dishes {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			dish = forServings(dish, input.Servings)
			if dish.matches(input) {
				matches = append(matches, dish)
			}
		}
		return json.Marshal(matches)
	}, nil
}

func writeJSON(w http.ResponseWriter, out response) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(out.Status)
	json.NewEncoder(w).Encode(out)
}

func (s *service) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST "+endpoint, func(w http.ResponseWriter, r *http.Request) {
		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mediaType != "application/json" {
			writeJSON(w, failure("", http.StatusUnsupportedMediaType, "expected_json"))
			return
		}
		body := http.MaxBytesReader(w, r.Body, 128<<10)
		decoder := json.NewDecoder(body)
		decoder.DisallowUnknownFields()
		var input request
		if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF {
			writeJSON(w, failure(input.RequestID, http.StatusBadRequest, "invalid_json"))
			return
		}
		if field := input.validate(); field != "" {
			writeJSON(w, failure(input.RequestID, http.StatusBadRequest, "invalid_request", field))
			return
		}
		result := s.submit(r.Context(), input)
		if r.Context().Err() == nil {
			writeJSON(w, result)
		}
	})
	return mux
}

func main() {
	var config limits
	port := flag.Int("port", 8080, "loopback port")
	source := flag.String("source", "fixture", "fixture or off (simulate missing configuration)")
	path := flag.String("menus", "../web/src/menus.json", "preview recipe data")
	flag.IntVar(&config.PerMinute, "per-minute", 30, "dispatches per rolling minute")
	flag.IntVar(&config.PerDay, "per-day", 300, "dispatches per UTC day")
	flag.DurationVar(&config.Timeout, "timeout", 15*time.Second, "generation timeout")
	flag.Parse()
	if *port < 1 || *port > 65535 || config.Timeout <= 0 || config.PerMinute < 0 || config.PerDay < 0 {
		log.Fatal("invalid port, timeout or quota")
	}
	var generate provider
	switch *source {
	case "fixture":
		var err error
		generate, err = fixtures(*path)
		if err != nil {
			log.Fatal("cannot load fixture recipes; check -menus and JSON format")
		}
	case "off":
	default:
		log.Fatal("source must be fixture or off")
	}
	api := newService(generate, config)
	server := http.Server{
		Addr: fmt.Sprintf("127.0.0.1:%d", *port), Handler: api.handler(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: config.Timeout + 15*time.Second, IdleTimeout: 60 * time.Second,
	}
	log.Printf("%s · POST http://%s%s", *source, server.Addr, endpoint)
	log.Fatal(server.ListenAndServe())
}
