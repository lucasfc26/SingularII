-- AlterTable
ALTER TABLE "User" ADD COLUMN     "handle" TEXT,
ADD COLUMN     "tag" TEXT,
ADD COLUMN     "position" TEXT,
ADD COLUMN     "affiliation" TEXT,
ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "links" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "User_tag_key" ON "User"("tag");

-- CreateIndex
CREATE INDEX "User_handle_idx" ON "User"("handle");
