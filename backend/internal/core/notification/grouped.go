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
	"context"
	"database/sql"
	"errors"
	"slices"
	"sort"
	"strings"

	"github.com/octobud-hq/octobud/backend/internal/db"
	"github.com/octobud-hq/octobud/backend/internal/models"
	"github.com/octobud-hq/octobud/backend/internal/query"
)

// ListRepositoryGroups lists the notifications matching a query grouped by repository, for the
// list's "group by repository" mode. Groups are ordered pinned first, then by latest activity,
// except that groups already on screen (PreviousOrder) keep their places. An expanded group
// carries its newest notifications (PerGroup, or its Limits entry); a collapsed group carries
// only its counts, so a view spanning many repositories stays cheap. The group of a
// notification being opened (Reveal) is expanded and carries enough to include it.
func (s *Service) ListRepositoryGroups(
	ctx context.Context,
	userID string,
	opts models.GroupedListOptions,
) (models.GroupedListResult, error) {
	dbQuery, err := query.BuildQueryWithOptions(opts.Query, 0, 0, false)
	if err != nil {
		return models.GroupedListResult{}, errors.Join(ErrInvalidQuery, err)
	}
	dbQuery = query.ApplyRepositoryFilter(dbQuery, opts.RepositoryIDs)

	counts, err := s.queries.CountNotificationsByRepository(ctx, userID, dbQuery)
	if err != nil {
		return models.GroupedListResult{}, errors.Join(ErrFailedToCountRepositories, err)
	}
	counts = orderRepositoryGroups(counts, opts.PinnedIDs, opts.PreviousOrder)

	// One repository index and hints evaluator serve every group's list.
	repoMap, err := s.IndexRepositories(ctx, userID)
	if err != nil {
		return models.GroupedListResult{}, errors.Join(ErrFailedToIndexRepositories, err)
	}
	evaluator := newHintsEvaluator(opts.Query)

	// The repository of a notification being opened; its group is checked for it below. An
	// unknown notification (deleted, or another user's) just isn't revealed.
	var revealRepositoryID int64
	if opts.Reveal != "" {
		opened, getErr := s.queries.GetNotificationByGithubID(ctx, userID, opts.Reveal)
		switch {
		case getErr == nil:
			revealRepositoryID = opened.RepositoryID
		case !errors.Is(getErr, sql.ErrNoRows):
			return models.GroupedListResult{}, errors.Join(ErrFailedToGetNotification, getErr)
		}
	}
	listGroup := func(repositoryID int64, limit int) ([]models.Notification, error) {
		list, err := s.listNotificationsWith(ctx, userID, models.ListOptions{
			Query:          opts.Query,
			Page:           1,
			PageSize:       limit,
			IncludeSubject: opts.IncludeSubject,
			RepositoryIDs:  []int64{repositoryID},
		}, repoMap, evaluator)
		return list.Notifications, err
	}

	result := models.GroupedListResult{Groups: make([]models.RepositoryGroup, 0, len(counts))}
	for position, count := range counts {
		group := models.RepositoryGroup{
			RepositoryCount: models.RepositoryCount{
				Repository: models.Repository{
					ID:             count.RepositoryID,
					Name:           count.Name,
					FullName:       count.FullName,
					OwnerLogin:     models.NullStringPtr(count.OwnerLogin),
					OwnerAvatarURL: models.NullStringPtr(count.OwnerAvatarURL),
					HTMLURL:        models.NullStringPtr(count.HTMLURL),
				},
				Total:            count.Total,
				Unread:           count.Unread,
				LatestActivityAt: count.LatestActivityAt.String,
			},
			Collapsed:     groupCollapsed(opts, count.RepositoryID, position),
			Notifications: []models.Notification{},
		}
		result.Total += count.Total

		limit := opts.PerGroup
		if override, ok := opts.Limits[count.RepositoryID]; ok && override > 0 {
			limit = override
		}
		if revealRepositoryID != 0 && count.RepositoryID == revealRepositoryID {
			// Look as deep as RevealDepth for the notification being opened; if it's there,
			// the group shows down to it (or its usual rows, if those go further)
			list, err := listGroup(count.RepositoryID, max(limit, opts.RevealDepth))
			if err != nil {
				return models.GroupedListResult{}, err
			}
			at := slices.IndexFunc(list, func(n models.Notification) bool {
				return n.GithubID == opts.Reveal
			})
			switch {
			case at >= 0:
				group.Collapsed = false
				group.Notifications = list[:min(len(list), max(limit, at+1))]
				result.RevealedRepositoryID = count.RepositoryID
			case !group.Collapsed:
				// Not in this list (e.g. archived): the group's usual rows are already here
				group.Notifications = list[:min(len(list), limit)]
			}
			result.Groups = append(result.Groups, group)
			continue
		}

		if !group.Collapsed {
			list, err := listGroup(count.RepositoryID, limit)
			if err != nil {
				return models.GroupedListResult{}, err
			}
			group.Notifications = list
		}

		result.Groups = append(result.Groups, group)
	}
	return result, nil
}

// groupCollapsed applies the collapse rules: an explicit choice wins, otherwise the first
// DefaultExpanded groups are expanded.
func groupCollapsed(opts models.GroupedListOptions, repositoryID int64, position int) bool {
	if opts.Collapsed[repositoryID] {
		return true
	}
	if opts.Expanded[repositoryID] {
		return false
	}
	return position >= opts.DefaultExpanded
}

// orderRepositoryGroups returns the groups in display order: pinned first (in pin order), then
// the rest by latest activity, newest first. Groups already on screen (previousOrder) keep
// their places relative to each other, so sections don't move while the user works; a group
// that was not on screen is placed where its activity puts it among them: before the first
// one with older activity. That covers a repository with new activity (usually the top) and
// a section just unpinned (the client leaves pinned groups out of previousOrder), which drops
// back to where it would be had it never been pinned. Collapse defaults are applied in this
// order, so they follow the positions the user sees.
func orderRepositoryGroups(
	counts []db.RepositoryNotificationCount,
	pinnedIDs, previousOrder []int64,
) []db.RepositoryNotificationCount {
	byActivity := slices.Clone(counts)
	sortRepositoryGroups(byActivity, pinnedIDs)
	if len(previousOrder) == 0 {
		return byActivity
	}

	pinned := make(map[int64]bool, len(pinnedIDs))
	for _, id := range pinnedIDs {
		pinned[id] = true
	}
	previousRank := make(map[int64]int, len(previousOrder))
	for rank, id := range previousOrder {
		if _, seen := previousRank[id]; !seen {
			previousRank[id] = rank
		}
	}

	var pinnedGroups, known, arriving []db.RepositoryNotificationCount
	for _, count := range byActivity {
		_, onScreen := previousRank[count.RepositoryID]
		switch {
		case pinned[count.RepositoryID]:
			pinnedGroups = append(pinnedGroups, count)
		case onScreen:
			known = append(known, count)
		default:
			arriving = append(arriving, count) // newest activity first
		}
	}
	sort.SliceStable(known, func(i, j int) bool {
		return previousRank[known[i].RepositoryID] < previousRank[known[j].RepositoryID]
	})

	// Insert each arriving group before the first group with older activity. Arriving groups
	// come newest first, so each one lands after those inserted before it.
	rest := known
	for _, count := range arriving {
		at := len(rest)
		for i, other := range rest {
			if activityBefore(count, other) {
				at = i
				break
			}
		}
		rest = slices.Insert(rest, at, count)
	}
	return append(pinnedGroups, rest...)
}

// activityBefore reports whether a sorts before b by activity: newer first, then by name.
// Effective sort dates share one RFC 3339 layout, so they compare as strings.
func activityBefore(a, b db.RepositoryNotificationCount) bool {
	if x, y := a.LatestActivityAt.String, b.LatestActivityAt.String; x != y {
		return x > y
	}
	return strings.ToLower(a.FullName) < strings.ToLower(b.FullName)
}

// sortRepositoryGroups orders groups pinned first (in pin order), then by latest activity,
// newest first, then by name.
func sortRepositoryGroups(counts []db.RepositoryNotificationCount, pinnedIDs []int64) {
	pinRank := make(map[int64]int, len(pinnedIDs))
	for rank, id := range pinnedIDs {
		pinRank[id] = rank
	}
	sort.SliceStable(counts, func(i, j int) bool {
		rankI, pinnedI := pinRank[counts[i].RepositoryID]
		rankJ, pinnedJ := pinRank[counts[j].RepositoryID]
		if pinnedI != pinnedJ {
			return pinnedI
		}
		if pinnedI && rankI != rankJ {
			return rankI < rankJ
		}
		return activityBefore(counts[i], counts[j])
	})
}
