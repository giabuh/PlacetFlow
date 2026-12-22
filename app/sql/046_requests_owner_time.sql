-- SPDX-License-Identifier: Apache-2.0
-- RLS restricts the request list to one owner before taking the newest 50 rows.
CREATE INDEX IF NOT EXISTS requests_owner_time ON api.requests(owner, created_at DESC);
