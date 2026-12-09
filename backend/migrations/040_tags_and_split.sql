-- Tags (N7): a label across categories for a trip or a project ("Chorvátsko
-- 2026"), optionally with its own budget. One tag per transaction.
CREATE TABLE IF NOT EXISTS tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name varchar(60) NOT NULL,
  color varchar(20),
  budget numeric(12,2),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tags_user_id_idx ON tags(user_id);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tag_id uuid REFERENCES tags(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS transactions_tag_id_idx ON transactions(tag_id);

-- Split payment (N6): one receipt split into several ordinary rows (each with
-- its own amount and category) that share the id of the row that was split.
-- Additive: the previous backend version ignores both columns.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS split_group uuid;
