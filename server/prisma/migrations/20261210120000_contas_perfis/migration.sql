-- AlterTable
ALTER TABLE "Author" ADD COLUMN     "avatar" TEXT,
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "links" JSONB,
ADD COLUMN     "slug" TEXT,
ADD COLUMN     "userId" TEXT,
ALTER COLUMN "role" SET DEFAULT '',
ALTER COLUMN "affiliation" SET DEFAULT '',
ALTER COLUMN "bio" SET DEFAULT '',
ALTER COLUMN "hue" SET DEFAULT '#6C8CFF';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatar" TEXT,
ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthToken_userId_kind_idx" ON "AuthToken"("userId", "kind");

-- Backfill: existing profiles get a slug from their id; existing accounts count as verified
UPDATE "Author" SET "slug" = "id" WHERE "slug" IS NULL;
ALTER TABLE "Author" ALTER COLUMN "slug" SET NOT NULL;
UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Author_slug_key" ON "Author"("slug");

-- AddForeignKey
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

