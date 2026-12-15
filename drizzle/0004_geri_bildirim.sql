CREATE TYPE "public"."feedback_kind" AS ENUM('useful', 'outdated');--> statement-breakpoint
CREATE TABLE "page_feedback" (
	"page_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"kind" "feedback_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_feedback_page_id_user_id_kind_pk" PRIMARY KEY("page_id","user_id","kind")
);
--> statement-breakpoint
ALTER TABLE "page_feedback" ADD CONSTRAINT "page_feedback_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_feedback" ADD CONSTRAINT "page_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "page_feedback" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON "page_feedback" FROM anon, authenticated;