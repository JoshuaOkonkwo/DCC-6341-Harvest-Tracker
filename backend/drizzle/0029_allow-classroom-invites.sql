ALTER TABLE "organization_invite" ALTER COLUMN "resource_role_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_invite" ADD COLUMN "classroom_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_invite" ADD CONSTRAINT "organization_invite_classroom_id_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classroom"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organization_invite_classroom_id_idx" ON "organization_invite" USING btree ("classroom_id");--> statement-breakpoint
ALTER TABLE "organization_invite" ADD CONSTRAINT "organization_invite_kind_check" CHECK (("organization_invite"."classroom_id" is null) <> ("organization_invite"."resource_role_id" is null));