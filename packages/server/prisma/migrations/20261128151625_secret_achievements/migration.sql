-- CreateTable
CREATE TABLE "SecretAchievement" (
    "userId" UUID NOT NULL,
    "achievementId" VARCHAR(64) NOT NULL,
    "unlockedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecretAchievement_pkey" PRIMARY KEY ("userId","achievementId")
);

-- AddForeignKey
ALTER TABLE "SecretAchievement" ADD CONSTRAINT "SecretAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
