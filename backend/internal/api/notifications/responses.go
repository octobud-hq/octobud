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

package notifications

import (
	"time"

	"github.com/octobud-hq/octobud/backend/internal/models"
)

// NotificationResponse is the response type for a single notification
type NotificationResponse = models.Notification

// RepositoryResponse is the response type for a repository
type RepositoryResponse = models.Repository

// TagResponse is the response type for a tag
type TagResponse = models.Tag

// ActionHints is the response type for action hints
type ActionHints = models.ActionHints

// ThreadItem represents either a comment, review, or timeline event in the unified response.
type ThreadItem struct {
	Type        string       `json:"type"` // "comment", "review", "committed", "merged", etc.
	ID          interface{}  `json:"id"`
	Body        string       `json:"body"`
	Author      ThreadAuthor `json:"author"`
	CreatedAt   *string      `json:"createdAt,omitempty"`   // For comments
	UpdatedAt   *string      `json:"updatedAt,omitempty"`   // For comments
	SubmittedAt *string      `json:"submittedAt,omitempty"` // For reviews
	State       *string      `json:"state,omitempty"`       // For reviews
	Message     *string      `json:"message,omitempty"`     // For commits
	SHA         *string      `json:"sha,omitempty"`         // For commits
	HTMLURL     string       `json:"htmlUrl"`
	Timestamp   time.Time    `json:"-"` // Internal field for sorting
	// Event-specific metadata
	Assignee          *string       `json:"assignee,omitempty"`          // For assigned/unassigned
	RequestedReviewer *string       `json:"requestedReviewer,omitempty"` // For review_requested
	Label             *ThreadLabel  `json:"label,omitempty"`             // For labeled/unlabeled
	Milestone         *string       `json:"milestone,omitempty"`         // For milestoned/demilestoned
	Rename            *ThreadRename `json:"rename,omitempty"`            // For renamed
	// Cross-reference source
	Source *ThreadCrossReference `json:"source,omitempty"` // For cross-referenced
	// Discussion replies
	Replies        []ThreadReply `json:"replies,omitempty"`
	ReplyCount     *int          `json:"replyCount,omitempty"`
	HasMoreReplies *bool         `json:"hasMoreReplies,omitempty"`
}

// ThreadLabel represents a label in timeline events.
type ThreadLabel struct {
	Name  string `json:"name"`
	Color string `json:"color"`
}

// ThreadRename represents rename metadata in timeline events.
type ThreadRename struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// ThreadAuthor represents the author of a comment, review, or event.
type ThreadAuthor struct {
	Login     string `json:"login"`
	AvatarURL string `json:"avatarUrl"`
}

// ThreadCrossReference represents the source of a cross-reference event.
type ThreadCrossReference struct {
	Type    string `json:"type"` // "Issue" or "PullRequest"
	Number  int    `json:"number"`
	Title   string `json:"title"`
	HTMLURL string `json:"htmlUrl"`
}

// ThreadReviewComment represents an inline review comment on a PR diff.
type ThreadReviewComment struct {
	ID        string                `json:"id"`
	Body      string                `json:"body"`
	Path      string                `json:"path"`
	DiffHunk  string                `json:"diffHunk,omitempty"`
	Outdated  bool                  `json:"outdated"`
	Author    ThreadAuthor          `json:"author"`
	CreatedAt *string               `json:"createdAt,omitempty"`
	HTMLURL   string                `json:"htmlUrl"`
	Replies   []ThreadReviewComment `json:"replies,omitempty"`
}

// ThreadReply represents a reply to a discussion comment.
type ThreadReply struct {
	ID        string       `json:"id"`
	Body      string       `json:"body"`
	Author    ThreadAuthor `json:"author"`
	CreatedAt *string      `json:"createdAt,omitempty"`
	UpdatedAt *string      `json:"updatedAt,omitempty"`
	HTMLURL   string       `json:"htmlUrl"`
}

// TimelineResponse is the response structure for the timeline endpoint.
type TimelineResponse struct {
	Items   []ThreadItem `json:"items"`
	Total   int          `json:"total"`
	Page    int          `json:"page"`
	PerPage int          `json:"perPage"`
	HasMore bool         `json:"hasMore"`
}

// listNotificationsResponse is the response type for a list of notifications
type listNotificationsResponse struct {
	Notifications []NotificationResponse `json:"notifications"`
	Total         int64                  `json:"total"`
	Page          int                    `json:"page"`
	PageSize      int                    `json:"pageSize"`
}

// listRepositoryCountsResponse lists the repositories matching a query with their counts
type listRepositoryCountsResponse struct {
	Repositories []models.RepositoryCount `json:"repositories"`
}

type listGroupedNotificationsResponse struct {
	Groups []models.RepositoryGroup `json:"groups"`
	Total  int64                    `json:"total"`
	// RevealedRepositoryID is the group expanded to show the requested reveal, if any.
	RevealedRepositoryID *int64 `json:"revealedRepositoryId,omitempty"`
}

type notificationDetailResponse struct {
	Notification NotificationResponse `json:"notification"`
}

type refreshNotificationSubjectResponse struct {
	Notification NotificationResponse `json:"notification"`
}

type notificationActionResponse struct {
	Notification NotificationResponse `json:"notification"`
}

type bulkNotificationsResponse struct {
	Count int `json:"count"`
}

// PollNotificationResponse contains only the minimal fields needed for polling
type PollNotificationResponse struct {
	ID                int64  `json:"id"`
	GithubID          string `json:"githubId"`
	EffectiveSortDate string `json:"effectiveSortDate"`
	Archived          bool   `json:"archived"`
	Muted             bool   `json:"muted"`
	// Fields needed for desktop notifications
	RepoFullName string  `json:"repoFullName,omitempty"`
	SubjectTitle string  `json:"subjectTitle,omitempty"`
	SubjectType  string  `json:"subjectType,omitempty"`
	Reason       *string `json:"reason,omitempty"`
}

// listPollNotificationsResponse is the response type for poll notification polling
type listPollNotificationsResponse struct {
	Notifications []PollNotificationResponse `json:"notifications"`
	Total         int64                      `json:"total"`
	Page          int                        `json:"page"`
	PageSize      int                        `json:"pageSize"`
}
