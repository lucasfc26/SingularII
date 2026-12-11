-- Event short/detailed descriptions written in the block editor
ALTER TABLE "Event" ADD COLUMN "summaryBlocks" JSONB, ADD COLUMN "descriptionBlocks" JSONB;
