-- AlterEnum
ALTER TYPE "credit_service" ADD VALUE 'doc_badge';

-- AlterTable
ALTER TABLE "professional_badges" ADD COLUMN     "revoked_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "professional_badge_passes" (
    "id" UUID NOT NULL,
    "badge_id" UUID NOT NULL,
    "credits" INTEGER NOT NULL,
    "movement_id" UUID NOT NULL,
    "value_usd" DECIMAL(20,6) NOT NULL,
    "valid_until" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "professional_badge_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "professional_badge_exports" (
    "id" UUID NOT NULL,
    "badge_id" UUID NOT NULL,
    "pass_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "charged" BOOLEAN NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "declaration_version" VARCHAR(20) NOT NULL,
    "declared_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "career_export_status" NOT NULL DEFAULT 'pending',
    "storage_key" VARCHAR(300),
    "size_bytes" INTEGER,
    "failure_reason" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "professional_badge_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "professional_badge_passes_movement_id_key" ON "professional_badge_passes"("movement_id");

-- CreateIndex
CREATE INDEX "professional_badge_passes_badge_id_created_at_idx" ON "professional_badge_passes"("badge_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "professional_badge_exports_badge_id_created_at_idx" ON "professional_badge_exports"("badge_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "professional_badge_exports_badge_id_idempotency_key_key" ON "professional_badge_exports"("badge_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "professional_badge_passes" ADD CONSTRAINT "professional_badge_passes_badge_id_fkey" FOREIGN KEY ("badge_id") REFERENCES "professional_badges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "professional_badge_passes" ADD CONSTRAINT "professional_badge_passes_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "credit_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "professional_badge_exports" ADD CONSTRAINT "professional_badge_exports_badge_id_fkey" FOREIGN KEY ("badge_id") REFERENCES "professional_badges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "professional_badge_exports" ADD CONSTRAINT "professional_badge_exports_pass_id_fkey" FOREIGN KEY ("pass_id") REFERENCES "professional_badge_passes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
