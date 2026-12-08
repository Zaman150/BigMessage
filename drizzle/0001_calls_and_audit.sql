CREATE TABLE `call_participants` (
	`call_id` text NOT NULL,
	`user_id` text NOT NULL,
	`tab_id` text NOT NULL,
	`joined_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`left_at` integer,
	PRIMARY KEY(`call_id`, `user_id`),
	FOREIGN KEY (`call_id`) REFERENCES `calls`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `calls` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`started_by_id` text NOT NULL,
	`media` text NOT NULL,
	`message_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`started_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `calls_channel_idx` ON `calls` (`channel_id`,`ended_at`);--> statement-breakpoint
CREATE TABLE `message_events` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`author_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`before` text DEFAULT '' NOT NULL,
	`after` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `message_events_time_idx` ON `message_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `message_events_message_idx` ON `message_events` (`message_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `access` text DEFAULT 'member' NOT NULL;--> statement-breakpoint
UPDATE `users` SET `access` = 'admin' WHERE `id` = 'u-ayesha';--> statement-breakpoint
UPDATE `users` SET `access` = 'manager' WHERE `id` = 'u-bilal';
