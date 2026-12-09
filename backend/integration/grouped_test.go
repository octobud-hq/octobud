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
	"fmt"
	"net/url"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/octobud-hq/octobud/backend/integration/client"
	"github.com/octobud-hq/octobud/backend/integration/fixtures"
	"github.com/octobud-hq/octobud/backend/integration/testserver"
)

func groupNames(groups []client.RepositoryGroup) []string {
	names := make([]string, 0, len(groups))
	for _, group := range groups {
		names = append(names, group.Repository.FullName)
	}
	return names
}

func TestGroupedNotifications(t *testing.T) {
	RunWithBackends(t, func(t *testing.T, ts *testserver.TestServer, c *client.Client) {
		ctx := context.Background()
		userID := ts.UserID
		now := time.Now()

		alpha := fixtures.NewRepository().WithFullName("org/alpha").Build(t, ctx, ts.Store, userID)
		beta := fixtures.NewRepository().WithFullName("org/beta").Build(t, ctx, ts.Store, userID)
		gamma := fixtures.NewRepository().WithFullName("org/gamma").Build(t, ctx, ts.Store, userID)
		delta := fixtures.NewRepository().WithFullName("org/delta").Build(t, ctx, ts.Store, userID)

		add := func(repoID int64, id string, age time.Duration) {
			fixtures.NewNotification(repoID).WithGithubID(id).
				WithGithubUpdatedAt(now.Add(-age)).Build(t, ctx, ts.Store, userID)
		}
		// alpha: oldest activity, three notifications. beta: newest. gamma: in between.
		add(alpha.ID, "a1", 3*time.Hour)
		add(alpha.ID, "a2", 4*time.Hour)
		add(alpha.ID, "a3", 5*time.Hour)
		add(beta.ID, "b1", 1*time.Hour)
		add(beta.ID, "b2", 6*time.Hour)
		add(gamma.ID, "g1", 2*time.Hour)
		// delta has only an archived notification, so it is not in the inbox at all.
		fixtures.NewNotification(delta.ID).
			WithGithubID("d1").
			WithArchived(true).
			Build(t, ctx, ts.Store, userID)

		base := url.Values{"query": {"in:inbox"}}

		grouped := c.ListGroupedNotifications(t, base)
		require.Equal(t, []string{"org/beta", "org/gamma", "org/alpha"}, groupNames(grouped.Groups))
		require.Equal(t, int64(6), grouped.Total)
		alphaGroup := grouped.Groups[2]
		require.False(t, alphaGroup.Collapsed)
		require.Equal(t, int64(3), alphaGroup.Total)
		require.NotEmpty(t, alphaGroup.LatestActivityAt)
		require.Len(t, alphaGroup.Notifications, 3)
		require.Equal(t, "a1", alphaGroup.Notifications[0].GithubID, "newest first within a group")

		// Pinned repositories come first, in pin order.
		pinned := c.ListGroupedNotifications(t, url.Values{
			"query":  {"in:inbox"},
			"pinned": {fmt.Sprintf("%d,%d", alpha.ID, gamma.ID)},
		})
		require.Equal(t, []string{"org/alpha", "org/gamma", "org/beta"}, groupNames(pinned.Groups))

		// perGroup caps items per group; limits overrides it for one group; totals are unaffected.
		limited := c.ListGroupedNotifications(t, url.Values{
			"query":    {"in:inbox"},
			"perGroup": {"1"},
			"limits":   {fmt.Sprintf("%d:3,bogus,%d:x", alpha.ID, beta.ID)},
		})
		require.Len(t, limited.Groups[0].Notifications, 1) // beta
		require.Equal(t, int64(2), limited.Groups[0].Total)
		require.Len(t, limited.Groups[2].Notifications, 3) // alpha

		// Explicit collapse wins; groups past defaultExpanded are collapsed unless expanded.
		collapsed := c.ListGroupedNotifications(t, url.Values{
			"query":           {"in:inbox"},
			"defaultExpanded": {"1"},
			"collapsed":       {fmt.Sprint(beta.ID)},
			"expanded":        {fmt.Sprint(alpha.ID)},
		})
		require.True(t, collapsed.Groups[0].Collapsed) // beta: explicitly collapsed
		require.Empty(t, collapsed.Groups[0].Notifications)
		require.True(t, collapsed.Groups[1].Collapsed)  // gamma: past defaultExpanded
		require.False(t, collapsed.Groups[2].Collapsed) // alpha: explicitly expanded
		require.Len(t, collapsed.Groups[2].Notifications, 3)

		// The on-screen order is kept, and default expansion follows it: with alpha shown
		// first, alpha is the one expanded group, even though beta has the newest activity.
		ordered := c.ListGroupedNotifications(t, url.Values{
			"query":           {"in:inbox"},
			"order":           {fmt.Sprintf("%d,%d,%d", alpha.ID, gamma.ID, beta.ID)},
			"defaultExpanded": {"1"},
		})
		require.Equal(t, []string{"org/alpha", "org/gamma", "org/beta"}, groupNames(ordered.Groups))
		require.False(t, ordered.Groups[0].Collapsed)
		require.True(t, ordered.Groups[1].Collapsed)
		require.True(t, ordered.Groups[2].Collapsed)

		// The repository filter limits the groups.
		filtered := c.ListGroupedNotifications(t, url.Values{
			"query": {"in:inbox"},
			"repos": {fmt.Sprint(gamma.ID)},
		})
		require.Equal(t, []string{"org/gamma"}, groupNames(filtered.Groups))
		require.Equal(t, int64(1), filtered.Total)
	})
}
