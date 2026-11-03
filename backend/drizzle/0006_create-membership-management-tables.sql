CREATE TABLE "capability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "capability_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "capability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "role_capability" (
	"resource_role_id" uuid NOT NULL,
	"capability_id" uuid NOT NULL,
	CONSTRAINT "role_capability_resource_role_id_capability_id_pk" PRIMARY KEY("resource_role_id","capability_id")
);
--> statement-breakpoint
ALTER TABLE "role_capability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "garden_permission" (
	"organization_membership_id" uuid NOT NULL,
	"garden_id" uuid NOT NULL,
	"resource_role_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garden_permission_organization_membership_id_garden_id_pk" PRIMARY KEY("organization_membership_id","garden_id")
);
--> statement-breakpoint
ALTER TABLE "garden_permission" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organization_invite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"resource_role_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone,
	"max_uses" integer,
	"use_count" integer DEFAULT 0 NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_invite_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "organization_invite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "role_capability" ADD CONSTRAINT "role_capability_resource_role_id_resource_role_id_fk" FOREIGN KEY ("resource_role_id") REFERENCES "public"."resource_role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_capability" ADD CONSTRAINT "role_capability_capability_id_capability_id_fk" FOREIGN KEY ("capability_id") REFERENCES "public"."capability"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_permission" ADD CONSTRAINT "garden_permission_organization_membership_id_organization_membership_id_fk" FOREIGN KEY ("organization_membership_id") REFERENCES "public"."organization_membership"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_permission" ADD CONSTRAINT "garden_permission_garden_id_garden_id_fk" FOREIGN KEY ("garden_id") REFERENCES "public"."garden"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_permission" ADD CONSTRAINT "garden_permission_resource_role_id_resource_role_id_fk" FOREIGN KEY ("resource_role_id") REFERENCES "public"."resource_role"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invite" ADD CONSTRAINT "organization_invite_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invite" ADD CONSTRAINT "organization_invite_resource_role_id_resource_role_id_fk" FOREIGN KEY ("resource_role_id") REFERENCES "public"."resource_role"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invite" ADD CONSTRAINT "organization_invite_created_by_user_id_profile_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garden_permission_garden_id_idx" ON "garden_permission" USING btree ("garden_id");--> statement-breakpoint
CREATE INDEX "organization_invite_organization_id_idx" ON "organization_invite" USING btree ("organization_id");