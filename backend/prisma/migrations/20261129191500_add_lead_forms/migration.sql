-- CreateTable
CREATE TABLE IF NOT EXISTS "lead_forms" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "bannerUrl" TEXT,
    "accentColor" TEXT NOT NULL DEFAULT '#0284c7',
    "fields" JSONB NOT NULL,
    "targetStageId" INTEGER,
    "autoAssignTag" TEXT,
    "assignedAgentId" TEXT,
    "successMessage" TEXT DEFAULT '¡Gracias por registrarte! Nos pondremos en contacto contigo pronto.',
    "whatsappRedirectUrl" TEXT,
    "viewsCount" INTEGER NOT NULL DEFAULT 0,
    "submissionsCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_forms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "form_submissions" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "contactId" TEXT,
    "payload" JSONB NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "lead_forms_slug_key" ON "lead_forms"("slug");
CREATE INDEX IF NOT EXISTS "lead_forms_organizationId_idx" ON "lead_forms"("organizationId");
CREATE INDEX IF NOT EXISTS "lead_forms_slug_idx" ON "lead_forms"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "form_submissions_formId_idx" ON "form_submissions"("formId");
CREATE INDEX IF NOT EXISTS "form_submissions_contactId_idx" ON "form_submissions"("contactId");
CREATE INDEX IF NOT EXISTS "form_submissions_createdAt_idx" ON "form_submissions"("createdAt");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'lead_forms_organizationId_fkey'
    ) THEN
        ALTER TABLE "lead_forms" ADD CONSTRAINT "lead_forms_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'lead_forms_targetStageId_fkey'
    ) THEN
        ALTER TABLE "lead_forms" ADD CONSTRAINT "lead_forms_targetStageId_fkey" FOREIGN KEY ("targetStageId") REFERENCES "stages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'lead_forms_assignedAgentId_fkey'
    ) THEN
        ALTER TABLE "lead_forms" ADD CONSTRAINT "lead_forms_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'form_submissions_formId_fkey'
    ) THEN
        ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_formId_fkey" FOREIGN KEY ("formId") REFERENCES "lead_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'form_submissions_contactId_fkey'
    ) THEN
        ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
