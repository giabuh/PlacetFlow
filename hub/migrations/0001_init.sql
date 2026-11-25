-- SPDX-License-Identifier: Apache-2.0
CREATE TABLE users (id INTEGER PRIMARY KEY, login TEXT NOT NULL, name TEXT, avatar_url TEXT, created_at TEXT NOT NULL);
CREATE TABLE names (kind TEXT NOT NULL CHECK (kind IN ('plugin','pack')), slug TEXT NOT NULL, owner_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY (kind, slug));
CREATE TABLE entries (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('plugin','pack')), slug TEXT NOT NULL, version TEXT NOT NULL,
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', search TEXT NOT NULL,
  content TEXT NOT NULL, sha256 TEXT NOT NULL, needs TEXT, graphs TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','revoked')), reason TEXT,
  uploader_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, decided_at TEXT, decided_by INTEGER,
  UNIQUE (kind, slug, version));
CREATE INDEX entries_status ON entries (status, kind);
CREATE INDEX entries_uploader ON entries (uploader_id, created_at);
CREATE TABLE catalog (id INTEGER PRIMARY KEY CHECK (id = 1), index_text TEXT NOT NULL, sig TEXT NOT NULL, generated_at TEXT NOT NULL);
CREATE TABLE log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor_id INTEGER NOT NULL, action TEXT NOT NULL, entry_id TEXT, reason TEXT);
