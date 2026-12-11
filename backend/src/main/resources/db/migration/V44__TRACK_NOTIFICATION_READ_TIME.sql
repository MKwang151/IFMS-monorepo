ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMP;

-- Older rows lack the exact read time. Start their retention window at rollout.
UPDATE notifications SET read_at = LOCALTIMESTAMP WHERE is_read AND read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notification_read_at
    ON notifications (read_at) WHERE is_read;
