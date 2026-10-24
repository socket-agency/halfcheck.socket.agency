-- Sign-in and member lookups now compare normalized (lowercased, trimmed) emails,
-- so rows written by the old app must be normalized too or those accounts lock out.
-- Pre-check in the runbook: no two rows may differ only by case or whitespace.
UPDATE "users" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
