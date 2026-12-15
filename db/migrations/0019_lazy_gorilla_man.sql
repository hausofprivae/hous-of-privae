CREATE TABLE "order_number_counter" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_number" integer NOT NULL,
	CONSTRAINT "order_number_counter_positive" CHECK ("order_number_counter"."last_number" > 0)
);
--> statement-breakpoint
ALTER TABLE "order_status_event" ADD COLUMN "shipment" jsonb;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "order_number" varchar(32) NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "courier_name" varchar(120);--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "tracking_number" varchar(100);--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "expected_delivery_date" date;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_order_number_unique" UNIQUE("order_number");--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_number_format" CHECK ("order"."order_number" ~ '^HOP-[0-9]{4}-[0-9]{5,}$');