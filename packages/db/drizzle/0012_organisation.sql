CREATE TABLE `organisation` (
	`id` integer PRIMARY KEY NOT NULL,
	`data` text DEFAULT '{}' NOT NULL,
	`iban_enc` text DEFAULT '' NOT NULL,
	`notify_attempts` integer DEFAULT 0 NOT NULL,
	`notify_next_at` integer
);
