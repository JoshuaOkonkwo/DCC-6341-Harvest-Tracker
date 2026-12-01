CREATE TABLE "discussion_post" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"body" text NOT NULL,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_post_body_not_blank_check" CHECK (btrim("discussion_post"."body") <> '')
);
--> statement-breakpoint
ALTER TABLE "discussion_post" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "discussion_post_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"planting_id" uuid,
	"growth_observation_id" uuid,
	"harvest_id" uuid,
	"position" integer NOT NULL,
	CONSTRAINT "discussion_post_link_post_position_key" UNIQUE("post_id","position"),
	CONSTRAINT "discussion_post_link_one_record_check" CHECK (num_nonnulls("discussion_post_link"."planting_id", "discussion_post_link"."growth_observation_id", "discussion_post_link"."harvest_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "discussion_post_link" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "discussion_post_photo" (
	"post_id" uuid NOT NULL,
	"stored_file_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "discussion_post_photo_post_id_stored_file_id_pk" PRIMARY KEY("post_id","stored_file_id"),
	CONSTRAINT "discussion_post_photo_storedFileId_unique" UNIQUE("stored_file_id"),
	CONSTRAINT "discussion_post_photo_post_position_key" UNIQUE("post_id","position")
);
--> statement-breakpoint
ALTER TABLE "discussion_post_photo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "discussion_reply" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"body" text NOT NULL,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_reply_body_not_blank_check" CHECK (btrim("discussion_reply"."body") <> '')
);
--> statement-breakpoint
ALTER TABLE "discussion_reply" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "discussion_post" ADD CONSTRAINT "discussion_post_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post" ADD CONSTRAINT "discussion_post_author_user_id_profile_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post_link" ADD CONSTRAINT "discussion_post_link_post_id_discussion_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."discussion_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post_link" ADD CONSTRAINT "discussion_post_link_planting_id_planting_id_fk" FOREIGN KEY ("planting_id") REFERENCES "public"."planting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post_link" ADD CONSTRAINT "discussion_post_link_growth_observation_id_growth_observation_id_fk" FOREIGN KEY ("growth_observation_id") REFERENCES "public"."growth_observation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post_link" ADD CONSTRAINT "discussion_post_link_harvest_id_harvest_id_fk" FOREIGN KEY ("harvest_id") REFERENCES "public"."harvest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post_photo" ADD CONSTRAINT "discussion_post_photo_post_id_discussion_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."discussion_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_post_photo" ADD CONSTRAINT "discussion_post_photo_stored_file_id_stored_file_id_fk" FOREIGN KEY ("stored_file_id") REFERENCES "public"."stored_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_reply" ADD CONSTRAINT "discussion_reply_post_id_discussion_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."discussion_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_reply" ADD CONSTRAINT "discussion_reply_author_user_id_profile_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discussion_post_organization_created_idx" ON "discussion_post" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE INDEX "discussion_post_link_post_id_idx" ON "discussion_post_link" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "discussion_post_link_planting_id_idx" ON "discussion_post_link" USING btree ("planting_id");--> statement-breakpoint
CREATE INDEX "discussion_post_link_growth_observation_id_idx" ON "discussion_post_link" USING btree ("growth_observation_id");--> statement-breakpoint
CREATE INDEX "discussion_post_link_harvest_id_idx" ON "discussion_post_link" USING btree ("harvest_id");--> statement-breakpoint
CREATE INDEX "discussion_reply_post_created_idx" ON "discussion_reply" USING btree ("post_id","created_at","id");