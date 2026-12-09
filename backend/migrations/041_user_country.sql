-- Profil → Krajina. Until now the choice was never stored (no column, and the
-- frontend called an endpoint that does not exist). Nullable and additive: the
-- previous backend version ignores it; an unset country reads as SK in the app.
ALTER TABLE users ADD COLUMN IF NOT EXISTS country varchar(2);
