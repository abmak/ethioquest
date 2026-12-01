-- CreateTable
CREATE TABLE "QuizIntegrityReport" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "riskScore" INTEGER NOT NULL DEFAULT 0,
    "level" TEXT NOT NULL DEFAULT 'CLEAR',
    "signals" JSONB NOT NULL DEFAULT '{}',
    "reasons" JSONB NOT NULL DEFAULT '[]',
    "interactions" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizIntegrityReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuizIntegrityReport_attemptId_key" ON "QuizIntegrityReport"("attemptId");

-- CreateIndex
CREATE INDEX "QuizIntegrityReport_level_createdAt_idx" ON "QuizIntegrityReport"("level", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "QuizIntegrityReport_status_createdAt_idx" ON "QuizIntegrityReport"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "QuizIntegrityReport_userId_createdAt_idx" ON "QuizIntegrityReport"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "QuizIntegrityReport_day_idx" ON "QuizIntegrityReport"("day");

-- AddForeignKey
ALTER TABLE "QuizIntegrityReport" ADD CONSTRAINT "QuizIntegrityReport_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QuizAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizIntegrityReport" ADD CONSTRAINT "QuizIntegrityReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
