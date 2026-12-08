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
	"net"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func closeAll(t *testing.T, listeners []net.Listener) {
	t.Helper()
	t.Cleanup(func() {
		for _, listener := range listeners {
			_ = listener.Close()
		}
	})
}

func TestListenDefaultHostUsesLoopbackOnly(t *testing.T) {
	listeners, err := Listen(context.Background(), DefaultListenHost, 0, t.Logf)
	require.NoError(t, err)
	closeAll(t, listeners)
	require.NotEmpty(t, listeners)

	var ports []int
	var sawIPv4 bool
	for _, listener := range listeners {
		addr, ok := listener.Addr().(*net.TCPAddr)
		require.True(t, ok)
		assert.True(t, addr.IP.IsLoopback(), "listening on non-loopback address %s", addr)
		sawIPv4 = sawIPv4 || addr.IP.To4() != nil
		ports = append(ports, addr.Port)
	}
	assert.True(t, sawIPv4, "expected a 127.0.0.1 listener")
	for _, port := range ports {
		assert.Equal(t, ports[0], port, "IPv4 and IPv6 listeners should share a port")
	}
}

func TestListenExplicitHost(t *testing.T) {
	listeners, err := Listen(context.Background(), "127.0.0.1", 0, nil)
	require.NoError(t, err)
	closeAll(t, listeners)

	require.Len(t, listeners, 1)
	addr, ok := listeners[0].Addr().(*net.TCPAddr)
	require.True(t, ok)
	assert.Equal(t, "127.0.0.1", addr.IP.String())
}

func TestListenReportsPortInUse(t *testing.T) {
	first, err := Listen(context.Background(), "127.0.0.1", 0, nil)
	require.NoError(t, err)
	closeAll(t, first)
	port := first[0].Addr().(*net.TCPAddr).Port

	_, err = Listen(context.Background(), DefaultListenHost, port, nil)
	assert.Error(t, err)
}

func TestListenFailsWhenIPv6LoopbackPortIsTaken(t *testing.T) {
	var lc net.ListenConfig
	other, err := lc.Listen(context.Background(), "tcp", "[::1]:0")
	if err != nil {
		t.Skipf("no IPv6 loopback: %v", err)
	}
	t.Cleanup(func() { _ = other.Close() })
	port := other.Addr().(*net.TCPAddr).Port

	listeners, err := Listen(context.Background(), DefaultListenHost, port, t.Logf)
	if err == nil {
		closeAll(t, listeners)
	}
	require.Error(t, err)
	assert.Contains(t, err.Error(), "in use by another program")

	// The IPv4 listener was closed again, so the port is free for a retry.
	retry, err := Listen(context.Background(), "127.0.0.1", port, nil)
	require.NoError(t, err)
	closeAll(t, retry)
}

func TestNormalizeListenHost(t *testing.T) {
	assert.Equal(t, "localhost", NormalizeListenHost(" LOCALHOST. "))
	assert.Equal(t, "::1", NormalizeListenHost("[::1]"))
	assert.Equal(t, "0.0.0.0", NormalizeListenHost("0.0.0.0"))
}

func TestLocalURL(t *testing.T) {
	assert.Equal(t, "http://localhost:8808", LocalURL("localhost", 8808))
	assert.Equal(t, "http://localhost:8808", LocalURL("0.0.0.0", 8808))
	assert.Equal(t, "http://localhost:8808", LocalURL("::", 8808))
	assert.Equal(t, "http://192.168.1.5:8808", LocalURL("192.168.1.5", 8808))
	assert.Equal(t, "http://[fd00::5]:8808", LocalURL("[fd00::5]", 8808))
}

func TestIsLoopbackHost(t *testing.T) {
	assert.True(t, IsLoopbackHost("LOCALHOST"))
	assert.True(t, IsLoopbackHost("[::1]"))
	assert.True(t, IsLoopbackHost("localhost"))
	assert.True(t, IsLoopbackHost("127.0.0.1"))
	assert.True(t, IsLoopbackHost("::1"))
	assert.False(t, IsLoopbackHost("0.0.0.0"))
	assert.False(t, IsLoopbackHost("::"))
	assert.False(t, IsLoopbackHost(""))
	assert.False(t, IsLoopbackHost("192.168.1.5"))
}
