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

package db

import (
	"database/sql"
	"encoding/json"
	"time"
)

// Notification represents a notification
type Notification struct {
	ID                      int64
	UserID                  string
	GithubID                string
	RepositoryID            int64
	PullRequestID           sql.NullInt64
	SubjectType             string
	SubjectTitle            string
	SubjectURL              sql.NullString
	SubjectLatestCommentURL sql.NullString
	Reason                  sql.NullString
	Archived                bool
	GithubUnread            sql.NullBool
	GithubUpdatedAt         sql.NullTime
	GithubLastReadAt        sql.NullTime
	GithubURL               sql.NullString
	GithubSubscriptionURL   sql.NullString
	ImportedAt              time.Time
	Payload                 NullRawMessage
	SubjectRaw              NullRawMessage
	SubjectFetchedAt        sql.NullTime
	AuthorLogin             sql.NullString
	AuthorID                sql.NullInt64
	IsRead                  bool
	Muted                   bool
	SnoozedUntil            sql.NullTime
	EffectiveSortDate       time.Time
	SnoozedAt               sql.NullTime
	Starred                 bool
	Filtered                bool
	TagIDs                  []string // Changed from []int64 to []string for UUID tags
	SubjectNumber           sql.NullInt32
	SubjectState            sql.NullString
	SubjectMerged           sql.NullBool
	SubjectStateReason      sql.NullString
	SubjectDraft            sql.NullBool
	TimelineLastSeenAt      sql.NullTime
	// AuthorAvatarURL is the subject author's avatar from SubjectRaw. List queries, which leave
	// SubjectRaw out, select just this field of it; elsewhere it is read from SubjectRaw.
	AuthorAvatarURL sql.NullString
}

// ViewSettings are a view's display settings, stored as JSON so new ones need no migration.
// The zero value is the defaults, which is also what a view without stored settings has.
type ViewSettings struct {
	// GroupByRepository shows the view's list in one section per repository.
	GroupByRepository bool `json:"groupByRepository,omitempty"`
}

// NotificationLabel represents a GitHub label associated with a notification's subject.
type NotificationLabel struct {
	Name  string
	Color string
}

// NotificationAssignee represents a GitHub user assigned to a notification's subject.
type NotificationAssignee struct {
	Login     string
	GithubID  int64
	AvatarURL string
}

// NotificationReviewer represents a GitHub user involved in reviewing a notification's PR subject.
type NotificationReviewer struct {
	Login     string
	GithubID  int64
	Status    string // pending, approved, changes_requested, commented, dismissed
	AvatarURL string
}

// NotificationTeamReviewer represents a GitHub team requested as reviewer on a notification's PR subject.
type NotificationTeamReviewer struct {
	Slug     string
	GithubID int64
}

// NotificationMetadata holds the extracted junction table data for a notification.
type NotificationMetadata struct {
	Labels        []NotificationLabel
	Assignees     []NotificationAssignee
	Reviewers     []NotificationReviewer
	TeamReviewers []NotificationTeamReviewer
}

// EnrichmentRow represents a notification needing enrichment.
type EnrichmentRow struct {
	ID                int64
	GithubID          string
	SubjectType       string
	SubjectURL        string
	SubjectRaw        NullRawMessage
	EnrichmentVersion int32
}

// PullRequest represents a pull request
type PullRequest struct {
	ID           int64
	UserID       string
	RepositoryID int64
	GithubID     sql.NullInt64
	NodeID       sql.NullString
	Number       int32
	Title        sql.NullString
	State        sql.NullString
	Draft        sql.NullBool
	Merged       sql.NullBool
	AuthorLogin  sql.NullString
	AuthorID     sql.NullInt64
	CreatedAt    sql.NullTime
	UpdatedAt    sql.NullTime
	ClosedAt     sql.NullTime
	MergedAt     sql.NullTime
	Raw          NullRawMessage
}

// Repository represents a repository
type Repository struct {
	ID             int64
	UserID         string
	GithubID       sql.NullInt64
	NodeID         sql.NullString
	Name           string
	FullName       string
	OwnerLogin     sql.NullString
	OwnerID        sql.NullInt64
	Private        sql.NullBool
	Description    sql.NullString
	HTMLURL        sql.NullString
	Fork           sql.NullBool
	Visibility     sql.NullString
	DefaultBranch  sql.NullString
	Archived       sql.NullBool
	Disabled       sql.NullBool
	PushedAt       sql.NullTime
	CreatedAt      sql.NullTime
	UpdatedAt      sql.NullTime
	Raw            NullRawMessage
	OwnerAvatarURL sql.NullString
	OwnerHTMLURL   sql.NullString
}

// Rule represents a rule
type Rule struct {
	ID           string // UUID
	UserID       string
	Name         string
	Description  sql.NullString
	Query        sql.NullString
	Enabled      bool
	Actions      json.RawMessage
	DisplayOrder int32
	CreatedAt    time.Time
	UpdatedAt    time.Time
	ViewID       sql.NullString // References views.id (UUID)
}

// SyncState represents a sync state
type SyncState struct {
	ID                         int64
	UserID                     string
	LastSuccessfulPoll         sql.NullTime
	LastNotificationEtag       sql.NullString
	CreatedAt                  time.Time
	UpdatedAt                  time.Time
	LatestNotificationAt       sql.NullTime
	InitialSyncCompletedAt     sql.NullTime
	OldestNotificationSyncedAt sql.NullTime
}

// Tag represents a tag
type Tag struct {
	ID           string // UUID
	UserID       string
	Name         string
	Color        sql.NullString
	Description  sql.NullString
	CreatedAt    time.Time
	DisplayOrder int32
	Slug         string
}

// TagAssignment represents a tag assignment
type TagAssignment struct {
	ID         string // UUID
	UserID     string
	TagID      string // References tags.id (UUID)
	EntityType string
	EntityID   int64
	CreatedAt  time.Time
}

// User represents a user
type User struct {
	ID                   int64
	GithubUserID         sql.NullString
	GithubUsername       sql.NullString
	GithubTokenEncrypted sql.NullString
	CreatedAt            time.Time
	UpdatedAt            time.Time
	SyncSettings         NullRawMessage
	RetentionSettings    NullRawMessage
	UpdateSettings       NullRawMessage
	MutedUntil           sql.NullTime
}

// View represents a view
type View struct {
	ID           string // UUID
	UserID       string
	Name         string
	Description  sql.NullString
	IsDefault    bool
	CreatedAt    time.Time
	Icon         sql.NullString
	Slug         string
	Query        sql.NullString
	DisplayOrder int32
}
