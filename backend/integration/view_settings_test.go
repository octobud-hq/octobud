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

//go:build test && integration

package integration

import (
	"context"
	"database/sql"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/octobud-hq/octobud/backend/integration/client"
	"github.com/octobud-hq/octobud/backend/integration/fixtures"
	"github.com/octobud-hq/octobud/backend/integration/testserver"
	"github.com/octobud-hq/octobud/backend/internal/db"
)

func TestViewSettings_RoundTripForEveryKindOfView(t *testing.T) {
	RunWithBackends(t, func(t *testing.T, ts *testserver.TestServer, c *client.Client) {
		ctx := context.Background()
		userID := ts.UserID

		custom, err := ts.Store.CreateView(ctx, userID, db.CreateViewParams{
			Name:  "Reviews",
			Slug:  "reviews",
			Query: sql.NullString{String: "is:unread", Valid: true},
		})
		require.NoError(t, err)
		tag := fixtures.NewTag().WithName("Bug Reports").Build(t, ctx, ts.Store, userID)

		viewSettings := func() map[string]client.ViewSettings {
			out := map[string]client.ViewSettings{}
			for _, v := range c.ListViews(t) {
				out[v.Slug] = v.Settings
			}
			return out
		}
		tagSettings := func() client.ViewSettings {
			for _, tg := range c.ListTags(t) {
				if tg.ID == tag.ID {
					return tg.Settings
				}
			}
			t.Fatalf("tag %s not listed", tag.ID)
			return client.ViewSettings{}
		}

		// Nothing stored: every view has the defaults
		for slug, settings := range viewSettings() {
			require.False(t, settings.GroupByRepository, slug)
		}
		require.False(t, tagSettings().GroupByRepository)

		// A system view (by slug), a custom view (by id), and a tag view ("tag-<id>")
		for _, key := range []string{"inbox", custom.ID, "tag-" + tag.ID} {
			status, stored := c.UpdateViewSettings(
				t,
				key,
				map[string]interface{}{"groupByRepository": true},
			)
			require.Equal(t, http.StatusOK, status, key)
			require.True(t, stored.GroupByRepository, key)
		}
		listed := viewSettings()
		require.True(t, listed["inbox"].GroupByRepository)
		require.True(t, listed["reviews"].GroupByRepository)
		require.False(t, listed["archive"].GroupByRepository, "other views keep the defaults")
		require.True(t, tagSettings().GroupByRepository)

		// An update that omits a setting leaves it alone; turning it off goes back to defaults
		status, stored := c.UpdateViewSettings(t, "inbox", map[string]interface{}{})
		require.Equal(t, http.StatusOK, status)
		require.True(t, stored.GroupByRepository)
		status, stored = c.UpdateViewSettings(
			t,
			"inbox",
			map[string]interface{}{"groupByRepository": false},
		)
		require.Equal(t, http.StatusOK, status)
		require.False(t, stored.GroupByRepository)
		require.False(t, viewSettings()["inbox"].GroupByRepository)

		// Keys naming nothing are rejected rather than stored (a custom view is keyed by id)
		status, _ = c.UpdateViewSettings(
			t,
			"reviews",
			map[string]interface{}{"groupByRepository": true},
		)
		require.Equal(t, http.StatusNotFound, status)
		status, _ = c.UpdateViewSettings(
			t,
			"tag-nope",
			map[string]interface{}{"groupByRepository": true},
		)
		require.Equal(t, http.StatusNotFound, status)

		// Deleting a custom view or a tag drops its settings
		resp, err := c.HTTPClient.Do(
			mustRequest(t, "DELETE", c.BaseURL+"/api/views/"+custom.ID, ""),
		)
		require.NoError(t, err)
		require.Less(t, resp.StatusCode, 300)
		resp.Body.Close()
		resp, err = c.HTTPClient.Do(mustRequest(t, "DELETE", c.BaseURL+"/api/tags/"+tag.ID, ""))
		require.NoError(t, err)
		require.Less(t, resp.StatusCode, 300)
		resp.Body.Close()

		remaining, err := ts.Store.ListViewSettings(ctx, userID)
		require.NoError(t, err)
		require.Empty(t, remaining)
	})
}

func TestViewSettings_AnUnreadableRowIsReplacedOnTheNextSave(t *testing.T) {
	RunWithBackends(t, func(t *testing.T, ts *testserver.TestServer, c *client.Client) {
		_, err := ts.DB.Exec(
			`INSERT INTO view_settings (user_id, view_key, settings, updated_at) VALUES (?, 'inbox', '{not json', '2026-01-01T00:00:00Z')`,
			ts.UserID,
		)
		require.NoError(t, err)

		// Listed with the defaults, and saving over it works
		for _, v := range c.ListViews(t) {
			if v.Slug == "inbox" {
				require.False(t, v.Settings.GroupByRepository)
			}
		}
		status, stored := c.UpdateViewSettings(
			t,
			"inbox",
			map[string]interface{}{"groupByRepository": true},
		)
		require.Equal(t, http.StatusOK, status)
		require.True(t, stored.GroupByRepository)
	})
}
