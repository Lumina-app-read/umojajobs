-- AlterEnum
ALTER TYPE "credit_service" ADD VALUE 'doc_business_card';

-- CreateTable
CREATE TABLE "business_card_passes" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "credits" INTEGER NOT NULL,
    "movement_id" UUID NOT NULL,
    "value_usd" DECIMAL(20,6) NOT NULL,
    "valid_until" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_card_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_card_exports" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "pass_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "charged" BOOLEAN NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "declaration_version" VARCHAR(20) NOT NULL,
    "declared_at" TIMESTAMPTZ(3) NOT NULL,
    "format" VARCHAR(10) NOT NULL DEFAULT 'card',
    "status" "career_export_status" NOT NULL DEFAULT 'pending',
    "storage_key" VARCHAR(300),
    "size_bytes" INTEGER,
    "failure_reason" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "business_card_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_card_passes_movement_id_key" ON "business_card_passes"("movement_id");

-- CreateIndex
CREATE INDEX "business_card_passes_card_id_created_at_idx" ON "business_card_passes"("card_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "business_card_exports_card_id_created_at_idx" ON "business_card_exports"("card_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "business_card_exports_card_id_idempotency_key_key" ON "business_card_exports"("card_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "business_card_passes" ADD CONSTRAINT "business_card_passes_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "business_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_card_passes" ADD CONSTRAINT "business_card_passes_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "credit_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_card_exports" ADD CONSTRAINT "business_card_exports_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "business_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_card_exports" ADD CONSTRAINT "business_card_exports_pass_id_fkey" FOREIGN KEY ("pass_id") REFERENCES "business_card_passes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
