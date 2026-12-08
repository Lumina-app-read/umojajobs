-- CreateTable
CREATE TABLE "business_cards" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "language" "locale" NOT NULL,
    "template_key" VARCHAR(40) NOT NULL,
    "content" JSONB NOT NULL,
    "logo_storage_key" VARCHAR(300),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "business_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_cards_user_id_deleted_at_updated_at_idx" ON "business_cards"("user_id", "deleted_at", "updated_at" DESC);

-- AddForeignKey
ALTER TABLE "business_cards" ADD CONSTRAINT "business_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
