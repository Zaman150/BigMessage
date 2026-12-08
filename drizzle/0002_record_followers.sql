CREATE TABLE `record_followers` (
	`record_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`record_id`, `user_id`),
	FOREIGN KEY (`record_id`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `records` ADD `contact_id` text;--> statement-breakpoint
ALTER TABLE `records` ADD `company_id` text;--> statement-breakpoint
-- Existing workspaces: everyone already in a deal or client chat (other than the owner) becomes a follower.
INSERT OR IGNORE INTO `record_followers` (`record_id`, `user_id`, `created_at`)
SELECT c.`record_id`, cm.`user_id`, c.`created_at` FROM `channels` c
JOIN `channel_members` cm ON cm.`channel_id` = c.`id`
JOIN `records` r ON r.`id` = c.`record_id`
WHERE c.`kind` = 'record' AND cm.`user_id` != r.`owner_id`;--> statement-breakpoint
UPDATE `records` SET `contact_id` = 'r-sara' WHERE `id` = 'r-northwind' AND EXISTS (SELECT 1 FROM `records` WHERE `id` = 'r-sara');
