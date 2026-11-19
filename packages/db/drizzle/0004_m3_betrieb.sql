CREATE TABLE `stat_daily` (
	`media_id` text NOT NULL,
	`day` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`plays` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`media_id`, `day`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `stat_daily_day_idx` ON `stat_daily` (`day`);--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `theme` text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE `instance_profile` ADD `stats_enabled` integer DEFAULT true NOT NULL;