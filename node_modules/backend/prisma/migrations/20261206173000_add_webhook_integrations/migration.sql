-- CreateTable
CREATE TABLE IF NOT EXISTS "webhook_integrations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "n8nApiTokenHash" TEXT,
    "n8nApiTokenPrefix" TEXT,
    "outgoingWebhookUrl" TEXT,
    "outgoingWebhookSecretCipher" TEXT,
    "webhookEvents" JSONB,
    "isWebhookActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "webhook_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_integrations_organizationId_key" ON "webhook_integrations"("organizationId");
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_integrations_n8nApiTokenHash_key" ON "webhook_integrations"("n8nApiTokenHash");
CREATE INDEX IF NOT EXISTS "webhook_integrations_n8nApiTokenHash_idx" ON "webhook_integrations"("n8nApiTokenHash");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'webhook_integrations_organizationId_fkey'
    ) THEN
        ALTER TABLE "webhook_integrations" ADD CONSTRAINT "webhook_integrations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
