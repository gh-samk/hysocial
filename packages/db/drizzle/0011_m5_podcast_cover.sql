PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_instance_profile` (
	`id` integer PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`language` text DEFAULT 'de' NOT NULL,
	`author` text,
	`category` text,
	`explicit` integer DEFAULT false NOT NULL,
	`cover_key` text,
	`cover_px` integer,
	`embed_policy` text DEFAULT 'any' NOT NULL,
	`embed_origins` text DEFAULT '[]' NOT NULL,
	`theme` text DEFAULT 'standard' NOT NULL,
	`stats_enabled` integer DEFAULT true NOT NULL,
	`notes_enabled` integer DEFAULT false NOT NULL,
	`autoplay` integer DEFAULT true NOT NULL,
	`images_enabled` integer DEFAULT true NOT NULL,
	`reels_enabled` integer DEFAULT true NOT NULL,
	`videos_enabled` integer DEFAULT true NOT NULL,
	`podcasts_enabled` integer DEFAULT true NOT NULL,
	`bio` text DEFAULT '' NOT NULL,
	`profile_links` text DEFAULT '[]' NOT NULL,
	`avatar_key` text,
	`ai_enabled` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_instance_profile`("id", "owner_id", "title", "description", "language", "author", "category", "explicit", "embed_policy", "embed_origins", "theme", "stats_enabled", "notes_enabled", "autoplay", "images_enabled", "reels_enabled", "videos_enabled", "podcasts_enabled", "bio", "profile_links", "avatar_key", "ai_enabled", "updated_at") SELECT "id", "owner_id", "title", "description", "language", "author", "category", "explicit", "embed_policy", "embed_origins", "theme", "stats_enabled", "notes_enabled", "autoplay", "images_enabled", "reels_enabled", "videos_enabled", "podcasts_enabled", "bio", "profile_links", "avatar_key", "ai_enabled", "updated_at" FROM `instance_profile`;--> statement-breakpoint
DROP TABLE `instance_profile`;--> statement-breakpoint
ALTER TABLE `__new_instance_profile` RENAME TO `instance_profile`;--> statement-breakpoint
PRAGMA foreign_keys=ON;