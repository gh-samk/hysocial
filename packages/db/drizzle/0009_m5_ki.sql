CREATE TABLE `ai_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`token_id` text NOT NULL,
	`at` integer NOT NULL,
	`tool` text NOT NULL,
	`result` text NOT NULL,
	`meta` text DEFAULT '{}' NOT NULL,
	FOREIGN KEY (`token_id`) REFERENCES `ai_token`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_activity_at_idx` ON `ai_activity` (`at`);--> statement-breakpoint
CREATE TABLE `ai_token` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`last4` text NOT NULL,
	`scope` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer,
	`last_used_at` integer,
	`revoked_at` integer,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_token_token_hash_unique` ON `ai_token` (`token_hash`);--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `ai_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `media` ADD `created_via` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE `media` ADD `created_by_token_id` text REFERENCES ai_token(id) ON DELETE set null;