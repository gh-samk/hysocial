CREATE TABLE `collection` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`public_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collection_public_id_unique` ON `collection` (`public_id`);--> statement-breakpoint
CREATE TABLE `collection_item` (
	`collection_id` text NOT NULL,
	`media_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`collection_id`, `media_id`),
	FOREIGN KEY (`collection_id`) REFERENCES `collection`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `collection_item_pos_idx` ON `collection_item` (`collection_id`,`position`);--> statement-breakpoint
CREATE TABLE `instance_profile` (
	`id` integer PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`language` text DEFAULT 'de' NOT NULL,
	`author` text,
	`category` text,
	`explicit` integer DEFAULT false NOT NULL,
	`cover_media_id` text,
	`embed_policy` text DEFAULT 'any' NOT NULL,
	`embed_origins` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cover_media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `media_tag` (
	`media_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`tag` text NOT NULL,
	PRIMARY KEY(`media_id`, `tag`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`owner_id`) REFERENCES `owner`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `media_tag_tag_idx` ON `media_tag` (`tag`);--> statement-breakpoint
ALTER TABLE `media` ADD `season` integer;--> statement-breakpoint
ALTER TABLE `media` ADD `episode` integer;--> statement-breakpoint
ALTER TABLE `media` ADD `explicit` integer DEFAULT false NOT NULL;