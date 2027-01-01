-- New PINs have 6 digits. The length is stored so the lock screen knows how many
-- digits to ask for; NULL = a PIN from before this change, 4 digits.
-- Additive: the previous backend version ignores the column.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_length integer;
