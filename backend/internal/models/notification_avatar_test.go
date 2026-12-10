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

package models

import (
	"database/sql"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/octobud-hq/octobud/backend/internal/db"
)

func TestNotificationFromDB_AuthorAvatarURL(t *testing.T) {
	raw := func(s string) db.NullRawMessage { return db.NullRawMessage{RawMessage: []byte(s), Valid: true} }
	tests := []struct {
		name         string
		notification db.Notification
		want         *string
	}{
		{
			name: "selected by a list query",
			notification: db.Notification{
				AuthorAvatarURL: sql.NullString{
					String: "https://avatars.githubusercontent.com/in/29110?v=4",
					Valid:  true,
				},
			},
			want: new("https://avatars.githubusercontent.com/in/29110?v=4"),
		},
		{
			name: "read from a REST subject",
			notification: db.Notification{
				SubjectRaw: raw(`{"user":{"avatar_url":"https://a/u/1"}}`),
			},
			want: new("https://a/u/1"),
		},
		{
			name: "read from a GraphQL discussion",
			notification: db.Notification{
				SubjectRaw: raw(`{"author":{"avatarUrl":"https://a/u/2"}}`),
			},
			want: new("https://a/u/2"),
		},
		{name: "no subject", notification: db.Notification{}},
		{name: "malformed subject", notification: db.Notification{SubjectRaw: raw(`{nope`)}},
		{
			name:         "subject without an author",
			notification: db.Notification{SubjectRaw: raw(`{"number":3}`)},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, NotificationFromDB(tt.notification).AuthorAvatarURL)
		})
	}
}
