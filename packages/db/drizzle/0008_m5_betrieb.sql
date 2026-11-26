CREATE TABLE `backup_target` (
	`id` integer PRIMARY KEY NOT NULL,
	`target` text DEFAULT 'local' NOT NULL,
	`endpoint` text DEFAULT '' NOT NULL,
	`region` text DEFAULT 'us-east-1' NOT NULL,
	`bucket` text DEFAULT '' NOT NULL,
	`prefix` text DEFAULT '' NOT NULL,
	`access_key` text DEFAULT '' NOT NULL,
	`secret_enc` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `note_stat_daily` (
	`note_id` text NOT NULL,
	`day` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`note_id`, `day`),
	FOREIGN KEY (`note_id`) REFERENCES `note`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_stat_daily_day_idx` ON `note_stat_daily` (`day`);--> statement-breakpoint
ALTER TABLE `media` ADD `poster_source` text DEFAULT 'auto' NOT NULL;