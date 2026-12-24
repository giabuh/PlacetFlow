-- SPDX-License-Identifier: Apache-2.0
-- "Để bạn biết" (D62): who marked a result as read. A result stands on the home page of the groups it is told to for 30 days or until
-- marked, so a mark older than that says nothing any more. Each new mark sweeps those (server/workspaces/routes.ts).
CREATE TABLE IF NOT EXISTS api.told_read (
  username text NOT NULL,
  case_id  text NOT NULL,
  read_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (username, case_id)
);
CREATE INDEX IF NOT EXISTS told_read_at ON api.told_read (read_at);
REVOKE ALL ON api.told_read FROM PUBLIC, anon, app_user;
GRANT SELECT, INSERT, DELETE ON api.told_read TO app_service;
NOTIFY pgrst, 'reload schema';
