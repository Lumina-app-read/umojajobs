-- CreateTable
CREATE TABLE "professional_badges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "language" "locale" NOT NULL,
    "template_key" VARCHAR(40) NOT NULL,
    "content" JSONB NOT NULL,
    "photo_storage_key" VARCHAR(300),
    "logo_storage_key" VARCHAR(300),
    "secondary_logo_storage_key" VARCHAR(300),
    "verification_token" VARCHAR(64) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "professional_badges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "professional_badges_verification_token_key" ON "professional_badges"("verification_token");

-- CreateIndex
CREATE INDEX "professional_badges_user_id_deleted_at_updated_at_idx" ON "professional_badges"("user_id", "deleted_at", "updated_at" DESC);

-- AddForeignKey
ALTER TABLE "professional_badges" ADD CONSTRAINT "professional_badges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
