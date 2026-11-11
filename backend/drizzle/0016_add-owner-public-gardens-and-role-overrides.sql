CREATE TABLE "garden_role_override" (
	"garden_id" uuid NOT NULL,
	"resource_role_id" uuid NOT NULL,
	"access_role_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garden_role_override_garden_id_resource_role_id_pk" PRIMARY KEY("garden_id","resource_role_id")
);
--> statement-breakpoint
ALTER TABLE "garden_role_override" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "owner_user_id" uuid;--> statement-breakpoint
ALTER TABLE "resource_role" ADD COLUMN "rank" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "garden" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "garden_role_override" ADD CONSTRAINT "garden_role_override_garden_id_garden_id_fk" FOREIGN KEY ("garden_id") REFERENCES "public"."garden"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_role_override" ADD CONSTRAINT "garden_role_override_resource_role_id_resource_role_id_fk" FOREIGN KEY ("resource_role_id") REFERENCES "public"."resource_role"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garden_role_override" ADD CONSTRAINT "garden_role_override_access_role_id_resource_role_id_fk" FOREIGN KEY ("access_role_id") REFERENCES "public"."resource_role"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_owner_user_id_profile_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;