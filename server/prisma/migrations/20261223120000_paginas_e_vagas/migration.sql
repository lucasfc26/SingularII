-- Main pages can be switched off by the superadmin
ALTER TABLE "Settings"
  ADD COLUMN "articlesEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "newsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "eventsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "liveEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "opportunitiesEnabled" BOOLEAN NOT NULL DEFAULT true;

-- Vagas (opportunities) and applications
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "organization" TEXT NOT NULL DEFAULT '',
    "levels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "modality" TEXT NOT NULL DEFAULT 'presencial',
    "location" TEXT NOT NULL DEFAULT '',
    "stipend" TEXT NOT NULL DEFAULT '',
    "workload" TEXT NOT NULL DEFAULT '',
    "vacancies" INTEGER,
    "deadline" TIMESTAMP(3),
    "externalUrl" TEXT,
    "applicationPrompt" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OpportunityApplication" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityApplication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Opportunity_slug_key" ON "Opportunity"("slug");
CREATE INDEX "Opportunity_status_createdAt_idx" ON "Opportunity"("status", "createdAt");
CREATE UNIQUE INDEX "OpportunityApplication_opportunityId_userId_key" ON "OpportunityApplication"("opportunityId", "userId");
CREATE INDEX "OpportunityApplication_userId_idx" ON "OpportunityApplication"("userId");

ALTER TABLE "OpportunityApplication" ADD CONSTRAINT "OpportunityApplication_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
