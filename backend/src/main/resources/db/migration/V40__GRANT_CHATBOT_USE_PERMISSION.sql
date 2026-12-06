-- CHATBOT_USE was added to the Permission enum after roles were already seeded in every existing
-- environment. DataInitializer.createRoleIfNotExists() only creates a role's permission set once
-- (skip-if-exists) — it never syncs new permissions into an already-seeded role — so every
-- environment seeded before this change needs a one-time backfill. A fresh database seeded from
-- scratch already gets this permission correctly via DataInitializer; this migration only catches
-- up environments that pre-date it.
INSERT INTO role_permissions (role_id, permission)
SELECT id, 'CHATBOT_USE' FROM roles
ON CONFLICT (role_id, permission) DO NOTHING;
