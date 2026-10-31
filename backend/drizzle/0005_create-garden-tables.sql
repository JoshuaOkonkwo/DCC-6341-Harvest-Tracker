CREATE TABLE "garden" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid,
	"organization_id" uuid,
	"name" text NOT NULL,
	"description" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garden_exactly_one_owner_check" CHECK (num_nonnulls("garden"."owner_user_id", "garden"."organization_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "garden" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "garden_bed" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"garden_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"qr_identifier" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garden_bed_qrIdentifier_unique" UNIQUE("qr_identifier")
);
--> statement-breakpoint
ALTER TABLE "garden_bed" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "garden" ADD CONSTRAINT "garden_owner_user_id_profile_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden" ADD CONSTRAINT "garden_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden" ADD CONSTRAINT "garden_created_by_user_id_profile_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD CONSTRAINT "garden_bed_garden_id_garden_id_fk" FOREIGN KEY ("garden_id") REFERENCES "public"."garden"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_bed" ADD CONSTRAINT "garden_bed_created_by_user_id_profile_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garden_owner_user_id_idx" ON "garden" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "garden_organization_id_idx" ON "garden" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "garden_bed_garden_id_idx" ON "garden_bed" USING btree ("garden_id");