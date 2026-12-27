CREATE TABLE "question_quota" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "slot" integer NOT NULL,
  "day_start" timestamptz NOT NULL,
  "reservation" uuid NOT NULL,
  "expires_at" timestamptz,
  PRIMARY KEY ("user_id", "slot")
);
