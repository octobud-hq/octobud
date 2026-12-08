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

package main

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestServerAllowedHosts(t *testing.T) {
	// The menu bar app calls the API through --frontend-url, so its host must be served.
	cfg := appConfig{
		host:         "octobud.lan",
		allowedHosts: []string{"proxy.example"},
		frontendURL:  "http://octobud.local:8808",
	}

	assert.Equal(
		t,
		[]string{"proxy.example", "octobud.local", "octobud.lan"},
		serverAllowedHosts(cfg),
	)
}

func TestSplitList(t *testing.T) {
	assert.Equal(t, []string{"a.example", "b.example"}, splitList(" a.example, ,b.example,"))
	assert.Nil(t, splitList(""))
}
