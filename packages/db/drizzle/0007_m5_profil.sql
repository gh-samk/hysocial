ALTER TABLE `instance_profile` ADD `images_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `reels_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `videos_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `podcasts_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `bio` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `profile_links` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `avatar_key` text;