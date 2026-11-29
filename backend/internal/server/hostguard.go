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
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/octobud-hq/octobud/backend/internal/api/helpers"
)

// blockedHostMessage is the body of a request rejected by the host guard. It is what a user sees
// after pointing a browser at Octobud under a name it does not know, so it says how to allow it.
const blockedHostMessage = `Blocked request: Octobud does not accept requests for host %q.

This protects your local Octobud from websites that try to reach it through DNS rebinding.
To use this name, map it in your hosts file (for example "127.0.0.1 %s") or start Octobud
with --allowed-hosts=%s. http://localhost always works.
`

// hostGuard rejects requests whose Host header names a host Octobud does not know.
//
// Octobud has no login: anything that can reach its port can read and change your
// notifications. Listening on loopback keeps other machines out, but a website open in your own
// browser can still get in through DNS rebinding: it serves a page from its own domain, then
// points that domain at 127.0.0.1, and the browser lets the page talk to Octobud as if it were
// same-origin. The Host header still carries the attacker's name, so only known names pass:
//   - IP literals, since rebinding needs a hostname the attacker controls.
//   - localhost and *.localhost, which always resolve to loopback (RFC 6761).
//   - Names in the system hosts file. Only an administrator can add them, and the hosts file
//     takes precedence over DNS, so an attacker cannot point one at their own server first.
//   - Names configured explicitly (--allowed-hosts, the --frontend-url host).
//
// "Resolves to loopback" is deliberately not a criterion: that is exactly what rebinding fakes.
type hostGuard struct {
	exact    map[string]struct{}
	suffixes []string // ".example.com" entries: the domain and all of its subdomains
	hosts    *hostsFileNames
	logf     func(format string, args ...any)
}

func newHostGuard(
	allowedHosts []string,
	hostsFilePath string,
	logf func(string, ...any),
) *hostGuard {
	if hostsFilePath == "" {
		hostsFilePath = defaultHostsFilePath()
	}
	guard := &hostGuard{
		exact: make(map[string]struct{}),
		hosts: &hostsFileNames{path: hostsFilePath},
		logf:  logf,
	}
	for _, entry := range allowedHosts {
		name := allowedHostName(entry)
		switch {
		case name == "":
			continue
		case strings.HasPrefix(name, "."):
			guard.suffixes = append(guard.suffixes, name)
		default:
			guard.exact[name] = struct{}{}
		}
	}
	return guard
}

// allowedHostName reads an --allowed-hosts entry. Besides "name" and "name:port" it accepts the
// spellings people paste: a URL ("http://octobud.lan:8808") and a wildcard ("*.example.com",
// stored as ".example.com", which covers the domain and its subdomains).
func allowedHostName(entry string) string {
	entry = strings.TrimSpace(entry)
	if strings.Contains(entry, "://") {
		if parsed, err := url.Parse(entry); err == nil {
			entry = parsed.Host
		}
	}
	if strings.HasPrefix(entry, "*.") {
		entry = entry[1:]
	}
	return hostnameFromHostHeader(entry)
}

// allows reports whether a request carrying this Host header may be served.
func (g *hostGuard) allows(hostHeader string) bool {
	if hostHeader == "" {
		// HTTP/1.0 clients may omit Host. Browsers never do, so this is no rebinding vector.
		return true
	}
	name := hostnameFromHostHeader(hostHeader)
	if name == "" {
		return false
	}
	if _, err := netip.ParseAddr(name); err == nil {
		return true
	}
	if isLocalhostName(name) {
		return true
	}
	if _, ok := g.exact[name]; ok {
		return true
	}
	for _, suffix := range g.suffixes {
		if name == suffix[1:] || strings.HasSuffix(name, suffix) {
			return true
		}
	}
	return g.hosts.contains(name)
}

func (g *hostGuard) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if g.allows(r.Host) {
			next.ServeHTTP(w, r)
			return
		}
		name := hostnameFromHostHeader(r.Host)
		if g.logf != nil {
			g.logf("Blocked request for unknown host %q (%s %s)", name, r.Method, r.URL.Path)
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusForbidden)
		if _, err := fmt.Fprintf(w, blockedHostMessage, name, name, name); err != nil {
			// Best effort - status already written
			_ = err
		}
	})
}

// crossOriginGuard rejects state-changing requests that pages on other sites send to Octobud, the
// classic CSRF: a website you visit auto-submitting a form to http://localhost:8808/api/.... CORS
// does not stop that, because a POST with a form or text body needs no preflight, and the API acts
// on it before the browser hides the response. Sec-Fetch-Site (or Origin) identifies such requests.
//
// Pages served from loopback origins stay trusted, as the CORS policy already trusts them. That
// keeps a frontend dev server on another localhost port working when it calls the API directly.
// Requests without either header (curl, the menu bar app) are not browser requests and pass.
func crossOriginGuard(logf func(string, ...any)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		protection := http.NewCrossOriginProtection()
		protection.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if logf != nil {
				logf(
					"Blocked cross-origin %s %s from origin %q",
					r.Method,
					r.URL.Path,
					r.Header.Get("Origin"),
				)
			}
			helpers.WriteError(w, http.StatusForbidden, "Cross-origin request blocked")
		}))
		protected := protection.Handler(next)

		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isLoopbackOrigin(r.Header.Get("Origin")) {
				next.ServeHTTP(w, r)
				return
			}
			protected.ServeHTTP(w, r)
		})
	}
}

// isLoopbackOrigin reports whether an Origin header names a page served from this machine's
// loopback interface.
func isLoopbackOrigin(origin string) bool {
	if origin == "" {
		return false
	}
	parsed, err := url.Parse(origin)
	if err != nil {
		return false
	}
	name := normalizeHostname(parsed.Hostname())
	if isLocalhostName(name) {
		return true
	}
	addr, err := netip.ParseAddr(name)
	return err == nil && addr.IsLoopback()
}

// throttleLogf wraps logf so a flood of blocked requests (a hostile page retrying in a loop)
// cannot fill the log: at most one line per interval. The number dropped is reported on the
// next line that gets through, so a final burst's count can go unlogged.
func throttleLogf(logf func(string, ...any), interval time.Duration) func(string, ...any) {
	if logf == nil {
		return nil
	}
	var (
		mu         sync.Mutex
		last       time.Time
		suppressed int
	)
	return func(format string, args ...any) {
		mu.Lock()
		defer mu.Unlock()
		now := time.Now()
		if !last.IsZero() && now.Sub(last) < interval {
			suppressed++
			return
		}
		if suppressed > 0 {
			format += fmt.Sprintf(" (%d more blocked requests not logged)", suppressed)
			suppressed = 0
		}
		last = now
		logf(format, args...)
	}
}

func isLocalhostName(name string) bool {
	return name == "localhost" || strings.HasSuffix(name, ".localhost")
}

// hostnameFromHostHeader returns the lowercase hostname from a Host header value ("name",
// "name:port", "[::1]:port" or "[::1]"), without a trailing dot.
func hostnameFromHostHeader(hostHeader string) string {
	host, _, err := net.SplitHostPort(hostHeader)
	if err != nil {
		host = strings.TrimSuffix(strings.TrimPrefix(hostHeader, "["), "]")
	}
	return normalizeHostname(host)
}

func normalizeHostname(name string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(name)), ".")
}

// hostsFileNames answers whether a name appears in the system hosts file. The file is re-read
// whenever it changes, so a newly added entry works without restarting Octobud.
type hostsFileNames struct {
	path string

	mu      sync.Mutex
	loaded  bool
	modTime time.Time
	size    int64
	names   map[string]struct{}
}

func (h *hostsFileNames) contains(name string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()

	info, err := os.Stat(h.path)
	if err != nil {
		h.loaded, h.names = false, nil
		return false
	}
	if !h.loaded || !info.ModTime().Equal(h.modTime) || info.Size() != h.size {
		data, err := os.ReadFile(h.path)
		if err != nil {
			h.loaded, h.names = false, nil
			return false
		}
		h.loaded, h.modTime, h.size, h.names = true, info.ModTime(), info.Size(), parseHostsFile(
			data,
		)
	}
	_, ok := h.names[name]
	return ok
}

// parseHostsFile returns every hostname in a hosts file ("address name [aliases...]" lines).
func parseHostsFile(data []byte) map[string]struct{} {
	names := make(map[string]struct{})
	for line := range strings.Lines(string(data)) {
		if comment := strings.IndexByte(line, '#'); comment >= 0 {
			line = line[:comment]
		}
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		if _, err := netip.ParseAddr(fields[0]); err != nil {
			continue
		}
		for _, field := range fields[1:] {
			if name := normalizeHostname(field); name != "" {
				names[name] = struct{}{}
			}
		}
	}
	return names
}

func defaultHostsFilePath() string {
	if runtime.GOOS == "windows" {
		root := os.Getenv("SystemRoot")
		if root == "" {
			root = `C:\Windows`
		}
		return filepath.Join(root, "System32", "drivers", "etc", "hosts")
	}
	return "/etc/hosts"
}
