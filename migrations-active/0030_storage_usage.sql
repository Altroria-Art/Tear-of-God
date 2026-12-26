-- Running total of bytes uploaded to R2, used to stop uploads before the free tier is exceeded.
-- Apply before deploying the upload.js that reads it: without the table, uploads fail.
-- Objects stored before this migration (about 3 MB on 2026-10-10) are not counted.
CREATE TABLE IF NOT EXISTS storage_usage (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bytes INTEGER NOT NULL DEFAULT 0 CHECK (bytes >= 0)
);

INSERT OR IGNORE INTO storage_usage (id, bytes) VALUES (1, 0);
