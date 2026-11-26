ALTER TABLE `note` ADD `created_via` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE `note` ADD `created_by_token_id` text REFERENCES ai_token(id) ON DELETE set null;