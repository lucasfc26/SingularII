-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "liveAutoRegister" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "liveCheckinOpenedAt" TIMESTAMP(3);
