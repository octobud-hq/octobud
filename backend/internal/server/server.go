// Copyright (C) 2025 Austin Beattie
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

// Package server provides common HTTP server setup utilities shared between entrypoints.
package server

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/octobud-hq/octobud/backend/internal/api/helpers"
)

// Config holds server configuration options.
type Config struct {
	// RequestLogging enables chi's request logger middleware (typically for development/production server)
	RequestLogging bool

	// CORSOrigins is a list of allowed CORS origins. If empty, defaults to localhost origins.
	CORSOrigins []string

	// AllowedHosts are extra names accepted in the Host header, on top of IP literals,
	// localhost, *.localhost and the names in the system hosts file. A leading dot
	// (".example.com") accepts the domain and all of its subdomains.
	AllowedHosts []string

	// HostsFile overrides the hosts file consulted for allowed names. Empty means the
	// platform's hosts file (/etc/hosts).
	HostsFile string

	// Logf receives a line for blocked requests (throttled); nil discards them.
	Logf func(format string, args ...any)
}

// DefaultConfig returns a Config with sensible defaults for local development.
func DefaultConfig() Config {
	return Config{
		RequestLogging: false,
		CORSOrigins:    []string{"http://localhost:*", "http://127.0.0.1:*"},
	}
}

// NewRouter creates a new chi router with standard middleware configured.
func NewRouter(cfg Config) chi.Router {
	router := chi.NewRouter()

	// Core middleware
	router.Use(middleware.RequestID)
	router.Use(middleware.Recoverer)

	// Optional request logging
	if cfg.RequestLogging {
		router.Use(middleware.Logger)
	}

	// Security middleware
	router.Use(helpers.SecurityHeadersMiddleware)
	// Reject unknown Host names (DNS rebinding) before doing any work. Runs after the security
	// headers so the rejection is still served with nosniff.
	router.Use(
		newHostGuard(
			cfg.AllowedHosts,
			cfg.HostsFile,
			throttleLogf(cfg.Logf, 10*time.Second),
		).middleware,
	)
	router.Use(helpers.BodyLimitMiddleware(helpers.DefaultMaxBodySize))

	// CORS
	origins := cfg.CORSOrigins
	if len(origins) == 0 {
		origins = []string{"http://localhost:*", "http://127.0.0.1:*"}
	}
	router.Use(cors.New(cors.Options{
		AllowedOrigins:   origins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}).Handler)

	// Reject state-changing requests sent by pages on other sites (CSRF).
	router.Use(crossOriginGuard(throttleLogf(cfg.Logf, 10*time.Second)))

	// Health check
	router.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if _, err := w.Write([]byte("ok")); err != nil {
			// Best effort - status already written
			_ = err
		}
	})

	return router
}

// NewHTTPServer creates an http.Server with standard timeout configuration.
func NewHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:         addr,
		Handler:      handler,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}
}
