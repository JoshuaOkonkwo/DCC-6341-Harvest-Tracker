CREATE TYPE "public"."classroom_role" AS ENUM('educator', 'student');--> statement-breakpoint
CREATE TYPE "public"."classroom_status" AS ENUM('active', 'archived');--> statement-breakpoint
CREATE TABLE "classroom" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"section_label" text,
	"description" text,
	"color" text DEFAULT 'green' NOT NULL,
	"status" "classroom_status" DEFAULT 'active' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "classroom_archived_at_check" CHECK (("classroom"."status" = 'archived') = ("classroom"."archived_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "classroom" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "classroom_garden" (
	"classroom_id" uuid NOT NULL,
	"garden_id" uuid NOT NULL,
	"added_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "classroom_garden_classroom_id_garden_id_pk" PRIMARY KEY("classroom_id","garden_id")
);
--> statement-breakpoint
ALTER TABLE "classroom_garden" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "classroom_membership" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"classroom_id" uuid NOT NULL,
	"organization_membership_id" uuid NOT NULL,
	"role" "classroom_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "classroom_membership_classroom_member_key" UNIQUE("classroom_id","organization_membership_id")
);
--> statement-breakpoint
ALTER TABLE "classroom_membership" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "classroom" ADD CONSTRAINT "classroom_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom" ADD CONSTRAINT "classroom_created_by_user_id_profile_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_garden" ADD CONSTRAINT "classroom_garden_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_garden" ADD CONSTRAINT "classroom_garden_garden_id_garden_id_fk" FOREIGN KEY ("garden_id") REFERENCES "public"."garden"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_garden" ADD CONSTRAINT "classroom_garden_added_by_user_id_profile_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_membership" ADD CONSTRAINT "classroom_membership_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom_membership" ADD CONSTRAINT "classroom_membership_organization_membership_id_organization_membership_id_fk" FOREIGN KEY ("organization_membership_id") REFERENCES "public"."organization_membership"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "classroom_organization_id_idx" ON "classroom" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "classroom_garden_garden_id_idx" ON "classroom_garden" USING btree ("garden_id");--> statement-breakpoint
CREATE INDEX "classroom_membership_organization_membership_id_idx" ON "classroom_membership" USING btree ("organization_membership_id");