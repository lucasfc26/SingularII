-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "updates" JSONB,
ADD COLUMN     "committee" JSONB,
ADD COLUMN     "liveAttendancePercent" INTEGER,
ADD COLUMN     "liveCheckinOpen" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Comment" ADD COLUMN     "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "editedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LiveWatch" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkins" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "LiveWatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LiveWatch_eventId_idx" ON "LiveWatch"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "LiveWatch_eventId_userId_key" ON "LiveWatch"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "LiveWatch" ADD CONSTRAINT "LiveWatch_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveWatch" ADD CONSTRAINT "LiveWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
