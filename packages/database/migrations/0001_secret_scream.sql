CREATE TABLE "household_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"member_user_id" uuid,
	"name" text NOT NULL,
	"city" text,
	"invite_email" text,
	"invite_phone" text,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "camera_access_permissions" ADD COLUMN "permissions" text[] DEFAULT ARRAY['live_view','recordings','motion_alerts']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "cameras" ADD COLUMN "share_mode" text DEFAULT 'only_me' NOT NULL;--> statement-breakpoint
ALTER TABLE "cameras" ADD COLUMN "share_permissions" text[] DEFAULT ARRAY['live_view','recordings','motion_alerts']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "cameras" ADD COLUMN "share_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "camera_sharing_paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "household_connections" ADD CONSTRAINT "household_connections_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_connections" ADD CONSTRAINT "household_connections_member_user_id_users_id_fk" FOREIGN KEY ("member_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "household_owner_idx" ON "household_connections" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "household_member_idx" ON "household_connections" USING btree ("member_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "household_code_uq" ON "household_connections" USING btree ("code_hash");