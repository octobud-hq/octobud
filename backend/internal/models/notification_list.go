// Copyright (C) 2025 Austin Beattie
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A GENERAL PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

package models

import (
	"github.com/octobud-hq/octobud/backend/internal/db"
)

// ListOptions captures the available filtering and pagination controls for listing notifications.
type ListOptions struct {
	//nolint:lll // Long comment with example
	Query          string // Combined query string with key-value pairs and free text (e.g., "repo:cli/cli urgent PR -author:bot")
	Page           int
	PageSize       int
	IncludeSubject bool // Whether to include subjectRaw in the response (default: false to reduce payload size)
	// RepositoryIDs, when non-empty, restricts results to these repositories on top of Query.
	RepositoryIDs []int64
}

// GroupedListOptions configures a list grouped by repository.
type GroupedListOptions struct {
	Query          string
	IncludeSubject bool
	// RepositoryIDs, when non-empty, limits the groups to these repositories.
	RepositoryIDs []int64
	// PinnedIDs are ordered first, in this order.
	PinnedIDs []int64
	// PreviousOrder is the order the unpinned groups are on screen in, if any. Groups keep
	// those positions (after the pinned ones), and groups new to the screen are placed among
	// them by activity, so a refresh never moves the section being worked in.
	PreviousOrder []int64
	// PerGroup is how many notifications an expanded group carries unless Limits overrides it.
	PerGroup int
	// DefaultExpanded is how many groups, in order, are expanded unless listed in Collapsed;
	// later groups are collapsed unless listed in Expanded.
	DefaultExpanded int
	Collapsed       map[int64]bool
	Expanded        map[int64]bool
	// Limits overrides PerGroup per repository (the group's "show more" state).
	Limits map[int64]int
	// Reveal is the github_id of a notification being opened (from a link or a desktop
	// notification). If it's in the list, its group is expanded and carries as many
	// notifications as it takes to include it, up to RevealDepth.
	Reveal      string
	RevealDepth int
}

// RepositoryGroup is one repository's section in a grouped list.
type RepositoryGroup struct {
	RepositoryCount
	// Collapsed groups carry counts only; Notifications is then empty.
	Collapsed     bool           `json:"collapsed"`
	Notifications []Notification `json:"notifications"`
}

// GroupedListResult is the output of a list grouped by repository.
type GroupedListResult struct {
	Groups []RepositoryGroup
	// Total is the number of matching notifications across all groups.
	Total int64
	// RevealedRepositoryID is the group that was expanded to show Reveal (0: none).
	RevealedRepositoryID int64
}

// ListResult is the normalized output of a filtered list request.
type ListResult struct {
	Notifications []db.Notification
	Total         int64
	Page          int
	PageSize      int
}

// ListDetailsResult is the output of a filtered list request with enriched notification data.
type ListDetailsResult struct {
	Notifications []Notification
	Total         int64
	Page          int
	PageSize      int
}

// ListPollResult is the output of a filtered list request with only essential fields for polling.
type ListPollResult struct {
	Notifications []PollNotification
	Total         int64
	Page          int
	PageSize      int
}
