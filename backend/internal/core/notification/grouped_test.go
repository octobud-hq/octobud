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

package notification

import (
	"database/sql"
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/octobud-hq/octobud/backend/internal/db"
)

// groupCounts builds counts with the given IDs; earlier IDs have newer activity.
func groupCounts(ids ...int64) []db.RepositoryNotificationCount {
	counts := make([]db.RepositoryNotificationCount, 0, len(ids))
	for i, id := range ids {
		counts = append(counts, db.RepositoryNotificationCount{
			RepositoryID: id,
			LatestActivityAt: sql.NullString{
				String: []string{"2026-01-09", "2026-01-08", "2026-01-07", "2026-01-06", "2026-01-05"}[i] + "T00:00:00Z",
				Valid:  true,
			},
		})
	}
	return counts
}

func groupIDs(counts []db.RepositoryNotificationCount) []int64 {
	ids := make([]int64, 0, len(counts))
	for _, count := range counts {
		ids = append(ids, count.RepositoryID)
	}
	return ids
}

func TestOrderRepositoryGroups(t *testing.T) {
	// Activity order is 1, 2, 3, 4.
	t.Run("first load: pinned first, then newest activity", func(t *testing.T) {
		got := orderRepositoryGroups(groupCounts(1, 2, 3, 4), []int64{3}, nil)
		assert.Equal(t, []int64{3, 1, 2, 4}, groupIDs(got))
	})

	t.Run("groups on screen keep their places when activity reorders them", func(t *testing.T) {
		got := orderRepositoryGroups(groupCounts(1, 2, 3, 4), nil, []int64{4, 3, 2, 1})
		assert.Equal(t, []int64{4, 3, 2, 1}, groupIDs(got))
	})

	t.Run("new activity goes to the top; groups that are gone drop out", func(t *testing.T) {
		got := orderRepositoryGroups(groupCounts(1, 2, 3), nil, []int64{3, 9, 2})
		assert.Equal(t, []int64{1, 3, 2}, groupIDs(got))
	})

	t.Run("groups not on screen go where their activity puts them", func(t *testing.T) {
		// 1 is newer than everything on screen, 3 falls between 2 and 4, 5 is the oldest.
		got := orderRepositoryGroups(groupCounts(1, 2, 3, 4, 5), nil, []int64{2, 4})
		assert.Equal(t, []int64{1, 2, 3, 4, 5}, groupIDs(got))
	})

	t.Run("an unpinned group drops back to its place by activity", func(t *testing.T) {
		// 3 was pinned, so the client left it out of the previous order; it is no longer pinned.
		got := orderRepositoryGroups(groupCounts(1, 2, 3, 4), nil, []int64{1, 2, 4})
		assert.Equal(t, []int64{1, 2, 3, 4}, groupIDs(got))
	})

	t.Run("pinned groups stay first even if the screen had them elsewhere", func(t *testing.T) {
		got := orderRepositoryGroups(groupCounts(1, 2, 3), []int64{2}, []int64{3, 1, 2})
		assert.Equal(t, []int64{2, 3, 1}, groupIDs(got))
	})
}
