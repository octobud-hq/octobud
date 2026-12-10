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

// View represents a view with unread count
type View struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Slug         string  `json:"slug"`
	Description  *string `json:"description,omitempty"`
	Icon         *string `json:"icon,omitempty"`
	IsDefault    bool    `json:"isDefault"`
	SystemView   bool    `json:"systemView,omitempty"`
	Query        string  `json:"query"`
	UnreadCount  int64   `json:"unreadCount"`
	DisplayOrder int     `json:"displayOrder"`
	// RepositoryIDs is the view's default repository selection (empty = all repositories).
	RepositoryIDs []int64 `json:"repositoryIds,omitempty"`
	// Settings are the view's display settings. Listing views fills them in; responses that
	// don't load them (create, update, reorder) leave them out rather than report defaults.
	Settings *ViewSettings `json:"settings,omitempty"`
}

// ViewSettings are a view's display settings (custom, system, and tag views alike).
type ViewSettings struct {
	// GroupByRepository shows the view's list in one section per repository.
	GroupByRepository bool `json:"groupByRepository"`
}

// ViewSettingsUpdate changes some of a view's settings; nil fields keep their value.
type ViewSettingsUpdate struct {
	GroupByRepository *bool
}

// ViewSettingsFromDB converts stored settings to their API form.
func ViewSettingsFromDB(settings db.ViewSettings) ViewSettings {
	return ViewSettings{GroupByRepository: settings.GroupByRepository}
}

// ViewSettingsPtrFromDB is ViewSettingsFromDB for the optional Settings fields of views and tags.
func ViewSettingsPtrFromDB(settings db.ViewSettings) *ViewSettings {
	converted := ViewSettingsFromDB(settings)
	return &converted
}

// SystemView represents a system view (inbox, everything, etc.)
type SystemView struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Icon        string `json:"icon"`
	Query       string `json:"query"`
	UnreadCount int64  `json:"unreadCount"`
}

// ViewFromDB converts a db.View to a View
func ViewFromDB(view db.View) View {
	query := ""
	if view.Query.Valid {
		query = view.Query.String
	}

	return View{
		ID:           view.ID, // Now a UUID string
		Name:         view.Name,
		Slug:         view.Slug,
		Description:  NullStringPtr(view.Description),
		Icon:         NullStringPtr(view.Icon),
		IsDefault:    view.IsDefault,
		Query:        query,
		DisplayOrder: int(view.DisplayOrder),
	}
}

// TagViewKey is the view_repository_defaults key for a tag's view. It uses the immutable
// tag id rather than the slug so renaming a tag keeps its default.
func TagViewKey(tagID string) string {
	return "tag-" + tagID
}
