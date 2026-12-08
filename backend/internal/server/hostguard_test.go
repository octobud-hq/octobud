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

package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func writeHostsFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "hosts")
	require.NoError(t, os.WriteFile(path, []byte(content), 0o600))
	return path
}

func TestHostGuardAllows(t *testing.T) {
	hostsFile := writeHostsFile(t, `
##
# Host Database
##
127.0.0.1	localhost
::1             localhost
127.0.0.1	octobud.local octobud   # friendly names for Octobud
192.168.1.20	nas.home
not-an-ip	bogus.example
`)
	guard := newHostGuard(
		[]string{
			"octobud.lan",
			".example.com",
			"proxy.test:8443",
			"http://pasted.example:8808/",
			"*.wild.example",
		},
		hostsFile,
		nil,
	)

	tests := []struct {
		host string
		want bool
	}{
		{"", true}, // HTTP/1.0 without Host
		{"localhost", true},
		{"localhost:8808", true},
		{"LOCALHOST:8808", true},
		{"localhost.:8808", true},
		{"octobud.localhost:8808", true},
		{"127.0.0.1:8808", true},
		{"[::1]:8808", true},
		{"[::1]", true},
		{"192.168.1.5:8808", true}, // IP literals cannot be rebinding targets
		{"octobud.local:8808", true},
		{"octobud:8808", true},
		{"nas.home", true},
		{"octobud.lan:8808", true},
		{"example.com", true},
		{"app.example.com:8808", true},
		{"proxy.test", true},
		{"pasted.example:8808", true},
		{"wild.example", true},
		{"a.wild.example", true},
		{"http", false}, // a pasted URL must not allow its scheme as a hostname
		{"evil.com:8808", false},
		{"evil.com.:8808", false},
		{"localhost.evil.com:8808", false},
		{"badexample.com", false},
		{"bogus.example", false},
		{"[not-a-host", false},
	}
	for _, tt := range tests {
		t.Run(tt.host, func(t *testing.T) {
			assert.Equal(t, tt.want, guard.allows(tt.host))
		})
	}
}

func TestHostGuardPicksUpHostsFileChanges(t *testing.T) {
	hostsFile := writeHostsFile(t, "127.0.0.1 localhost\n")
	guard := newHostGuard(nil, hostsFile, nil)
	assert.False(t, guard.allows("octobud.local:8808"))

	require.NoError(
		t,
		os.WriteFile(hostsFile, []byte("127.0.0.1 localhost octobud.local\n"), 0o600),
	)
	// Make the change visible even on filesystems with coarse modification times.
	later := time.Now().Add(time.Minute)
	require.NoError(t, os.Chtimes(hostsFile, later, later))

	assert.True(t, guard.allows("octobud.local:8808"))
}

func TestHostGuardWithoutHostsFile(t *testing.T) {
	guard := newHostGuard(nil, filepath.Join(t.TempDir(), "missing"), nil)

	assert.True(t, guard.allows("localhost:8808"))
	assert.False(t, guard.allows("octobud.local:8808"))
}

func TestHostGuardMiddlewareRejectsUnknownHost(t *testing.T) {
	var logged []string
	guard := newHostGuard(
		nil,
		filepath.Join(t.TempDir(), "missing"),
		func(format string, args ...any) {
			logged = append(logged, format)
		},
	)
	handler := guard.middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/api/notifications", http.NoBody)
	req.Host = "attacker.example:8808"
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusForbidden, rec.Code)
	assert.Equal(t, "text/plain; charset=utf-8", rec.Header().Get("Content-Type"))
	assert.Contains(t, rec.Body.String(), `"attacker.example"`)
	assert.Contains(t, rec.Body.String(), "--allowed-hosts=attacker.example")
	assert.Len(t, logged, 1)

	req = httptest.NewRequest(http.MethodGet, "/api/notifications", http.NoBody)
	req.Host = "localhost:8808"
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
}

func TestCrossOriginGuard(t *testing.T) {
	handler := crossOriginGuard(nil)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	tests := []struct {
		name    string
		method  string
		headers map[string]string
		want    int
	}{
		{
			name:   "form post from another site",
			method: http.MethodPost,
			headers: map[string]string{
				"Sec-Fetch-Site": "cross-site",
				"Origin":         "https://evil.example",
			},
			want: http.StatusForbidden,
		},
		{
			name:    "post from another site in a browser without Sec-Fetch-Site",
			method:  http.MethodPost,
			headers: map[string]string{"Origin": "https://evil.example"},
			want:    http.StatusForbidden,
		},
		{
			name:   "the app itself",
			method: http.MethodPost,
			headers: map[string]string{
				"Sec-Fetch-Site": "same-origin",
				"Origin":         "http://localhost:8808",
			},
			want: http.StatusOK,
		},
		{
			name:   "frontend dev server on another loopback port",
			method: http.MethodDelete,
			headers: map[string]string{
				"Sec-Fetch-Site": "same-site",
				"Origin":         "http://localhost:5173",
			},
			want: http.StatusOK,
		},
		{
			name:   "loopback IP origin",
			method: http.MethodPut,
			headers: map[string]string{
				"Sec-Fetch-Site": "same-site",
				"Origin":         "http://127.0.0.1:5173",
			},
			want: http.StatusOK,
		},
		{
			name:   "non-browser client (curl, menu bar app)",
			method: http.MethodPost,
			want:   http.StatusOK,
		},
		{
			name:   "cross-site read",
			method: http.MethodGet,
			headers: map[string]string{
				"Sec-Fetch-Site": "cross-site",
				"Origin":         "https://evil.example",
			},
			want: http.StatusOK,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(
				tt.method,
				"http://localhost:8808/api/notifications/1/archive",
				http.NoBody,
			)
			for key, value := range tt.headers {
				req.Header.Set(key, value)
			}
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			assert.Equal(t, tt.want, rec.Code)
		})
	}
}

func TestNewRouterAppliesHostAndOriginChecks(t *testing.T) {
	cfg := DefaultConfig()
	cfg.HostsFile = filepath.Join(t.TempDir(), "missing")
	cfg.AllowedHosts = []string{"octobud.lan"}
	router := NewRouter(cfg)
	router.Post("/api/thing", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})

	serve := func(method, target, host string, headers map[string]string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, target, http.NoBody)
		req.Host = host
		for key, value := range headers {
			req.Header.Set(key, value)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	assert.Equal(t, http.StatusOK, serve(http.MethodGet, "/healthz", "localhost:8808", nil).Code)
	assert.Equal(t, http.StatusOK, serve(http.MethodGet, "/healthz", "octobud.lan:8808", nil).Code)

	rebound := serve(http.MethodGet, "/healthz", "rebound.example:8808", nil)
	assert.Equal(t, http.StatusForbidden, rebound.Code)
	assert.Equal(t, "nosniff", rebound.Header().Get("X-Content-Type-Options"))

	crossSite := serve(http.MethodPost, "/api/thing", "localhost:8808", map[string]string{
		"Sec-Fetch-Site": "cross-site",
		"Origin":         "https://evil.example",
	})
	assert.Equal(t, http.StatusForbidden, crossSite.Code)
	assert.True(t, strings.HasPrefix(crossSite.Header().Get("Content-Type"), "application/json"))

	assert.Equal(
		t,
		http.StatusNoContent,
		serve(http.MethodPost, "/api/thing", "localhost:8808", nil).Code,
	)
}

func TestThrottleLogf(t *testing.T) {
	var lines []string
	logf := throttleLogf(func(format string, _ ...any) {
		lines = append(lines, format)
	}, time.Hour)

	logf("first")
	logf("second")
	logf("third")

	require.Len(t, lines, 1)
	assert.Equal(t, "first", lines[0])
	assert.Nil(t, throttleLogf(nil, time.Second))
}
