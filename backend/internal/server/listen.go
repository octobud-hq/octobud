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
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"syscall"
)

// DefaultListenHost is the listen host that keeps Octobud reachable from this machine only.
const DefaultListenHost = "localhost"

// NormalizeListenHost canonicalizes a --host value: lowercase, without IPv6 brackets or a
// trailing dot, so "LOCALHOST", "localhost." and "[::1]" behave like their plain spellings.
func NormalizeListenHost(host string) string {
	host = strings.TrimSuffix(strings.TrimPrefix(strings.TrimSpace(host), "["), "]")
	return strings.TrimSuffix(strings.ToLower(host), ".")
}

// Listen opens the server's listeners for host and port.
//
// For "localhost" (the default) it listens on both loopback addresses, 127.0.0.1 and ::1, so
// other machines cannot connect and "localhost" works whichever address it resolves to first.
// (Listening on the name itself would bind only one of them.) The ::1 listener is skipped,
// with a log line, when the system has no usable IPv6 loopback. If ::1 is taken by another
// program, Listen fails instead: browsers try ::1 first for localhost, so they would reach that
// program rather than Octobud. Any other host is listened on as given, for example "0.0.0.0" or
// "::" to accept connections from the network.
func Listen(
	ctx context.Context,
	host string,
	port int,
	logf func(string, ...any),
) ([]net.Listener, error) {
	var lc net.ListenConfig
	host = NormalizeListenHost(host)
	if host != DefaultListenHost {
		listener, err := lc.Listen(ctx, "tcp", net.JoinHostPort(host, strconv.Itoa(port)))
		if err != nil {
			return nil, err
		}
		return []net.Listener{listener}, nil
	}

	ipv4, err := lc.Listen(ctx, "tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	if err != nil {
		return nil, err
	}
	// Reuse the IPv4 port so both listeners agree even when port is 0 (pick any free port).
	boundPort := port
	if addr, ok := ipv4.Addr().(*net.TCPAddr); ok {
		boundPort = addr.Port
	}
	ipv6, err := lc.Listen(ctx, "tcp", net.JoinHostPort("::1", strconv.Itoa(boundPort)))
	if err != nil {
		if errors.Is(err, syscall.EADDRINUSE) {
			err = fmt.Errorf("[::1]:%d is in use by another program: %w", boundPort, err)
			return nil, errors.Join(err, ipv4.Close())
		}
		if logf != nil {
			logf("Not listening on [::1]:%d (%v); serving on 127.0.0.1 only", boundPort, err)
		}
		return []net.Listener{ipv4}, nil
	}
	return []net.Listener{ipv4, ipv6}, nil
}

// IsLoopbackHost reports whether listening on host keeps the server off the network.
func IsLoopbackHost(host string) bool {
	host = NormalizeListenHost(host)
	if host == DefaultListenHost {
		return true
	}
	addr, err := netip.ParseAddr(host)
	return err == nil && addr.IsLoopback()
}

// IsWildcardHost reports whether host listens on every interface ("", "0.0.0.0" or "::").
func IsWildcardHost(host string) bool {
	host = NormalizeListenHost(host)
	if host == "" {
		return true
	}
	addr, err := netip.ParseAddr(host)
	return err == nil && addr.IsUnspecified()
}

// LocalURL is the URL this machine uses to reach a server listening on host and port: localhost
// for loopback and wildcard hosts, otherwise the host itself, since nothing else answers.
func LocalURL(host string, port int) string {
	if IsLoopbackHost(host) || IsWildcardHost(host) {
		return fmt.Sprintf("http://localhost:%d", port)
	}
	return "http://" + net.JoinHostPort(NormalizeListenHost(host), strconv.Itoa(port))
}
