CREATE TABLE `note` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`public_id` text NOT NULL,
	`body` text NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `note_public_id_unique` ON `note` (`public_id`);--> statement-breakpoint
CREATE INDEX `note_list_idx` ON `note` (`owner_id`,`visibility`,`created_at`);--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `notes_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `autoplay` integer DEFAULT true NOT NULL;