CREATE TABLE `exchange_items` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`wanted` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `exchange_items_status_time` ON `exchange_items` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `exchange_items_owner` ON `exchange_items` (`owner`);--> statement-breakpoint
CREATE TABLE `exchange_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`exchange_id` text NOT NULL,
	`sender` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`exchange_id`) REFERENCES `exchanges`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sender`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `exchange_messages_thread` ON `exchange_messages` (`exchange_id`,`id`);--> statement-breakpoint
CREATE TABLE `exchanges` (
	`id` text PRIMARY KEY NOT NULL,
	`offered_item` text NOT NULL,
	`requested_item` text NOT NULL,
	`proposer` text NOT NULL,
	`recipient` text NOT NULL,
	`proposer_accepted` integer DEFAULT false NOT NULL,
	`recipient_accepted` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`offered_item`) REFERENCES `exchange_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_item`) REFERENCES `exchange_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`proposer`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recipient`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `exchanges_proposer_time` ON `exchanges` (`proposer`,`updated_at`);--> statement-breakpoint
CREATE INDEX `exchanges_recipient_time` ON `exchanges` (`recipient`,`updated_at`);--> statement-breakpoint
CREATE INDEX `exchanges_offered_status` ON `exchanges` (`offered_item`,`status`);--> statement-breakpoint
CREATE INDEX `exchanges_requested_status` ON `exchanges` (`requested_item`,`status`);