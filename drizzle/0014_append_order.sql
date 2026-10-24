ALTER TABLE "chat_messages" ADD COLUMN "seq" bigserial NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "seq" bigserial NOT NULL;--> statement-breakpoint
ALTER TABLE "task_events" ADD COLUMN "seq" bigserial NOT NULL;--> statement-breakpoint
-- Existing rows received sequence values in heap order; renumber them by timestamp so history reads in order.
WITH ordered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn FROM "chat_messages")
UPDATE "chat_messages" m SET seq = o.rn FROM ordered o WHERE m.id = o.id;--> statement-breakpoint
WITH ordered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn FROM "comments")
UPDATE "comments" c SET seq = o.rn FROM ordered o WHERE c.id = o.id;--> statement-breakpoint
WITH ordered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn FROM "task_events")
UPDATE "task_events" e SET seq = o.rn FROM ordered o WHERE e.id = o.id;--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('chat_messages', 'seq'), coalesce(max(seq), 0) + 1, false) FROM "chat_messages";--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('comments', 'seq'), coalesce(max(seq), 0) + 1, false) FROM "comments";--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('task_events', 'seq'), coalesce(max(seq), 0) + 1, false) FROM "task_events";
