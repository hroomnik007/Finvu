-- A finished savings goal can be put in the archive: it leaves the list, the
-- overview, the notifications and the monthly e-mail, its deposits stay.
-- Additive: the previous backend version ignores the column.
ALTER TABLE savings_goals ADD COLUMN IF NOT EXISTS archived_at timestamp;
