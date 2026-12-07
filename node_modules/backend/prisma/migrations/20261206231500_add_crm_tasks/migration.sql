-- CreateTable
CREATE TABLE IF NOT EXISTS "crm_tasks" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assignedToId" TEXT NOT NULL,
    "createdById" TEXT,
    "contactId" TEXT,
    "conversationId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'FOLLOW_UP',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "dueDate" TIMESTAMP(3) NOT NULL,
    "reminderAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "outcomeNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "crm_tasks_organizationId_idx" ON "crm_tasks"("organizationId");
CREATE INDEX IF NOT EXISTS "crm_tasks_assignedToId_idx" ON "crm_tasks"("assignedToId");
CREATE INDEX IF NOT EXISTS "crm_tasks_contactId_idx" ON "crm_tasks"("contactId");
CREATE INDEX IF NOT EXISTS "crm_tasks_conversationId_idx" ON "crm_tasks"("conversationId");
CREATE INDEX IF NOT EXISTS "crm_tasks_status_idx" ON "crm_tasks"("status");
CREATE INDEX IF NOT EXISTS "crm_tasks_dueDate_idx" ON "crm_tasks"("dueDate");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_tasks_organizationId_fkey') THEN
        ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_tasks_assignedToId_fkey') THEN
        ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_tasks_createdById_fkey') THEN
        ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_tasks_contactId_fkey') THEN
        ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_tasks_conversationId_fkey') THEN
        ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
