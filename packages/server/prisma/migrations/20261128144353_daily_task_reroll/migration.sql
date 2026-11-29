-- CreateTable
CREATE TABLE "DailyTaskReroll" (
    "userId" UUID NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "tier" VARCHAR(16) NOT NULL,
    "taskId" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyTaskReroll_pkey" PRIMARY KEY ("userId","day")
);

-- AddForeignKey
ALTER TABLE "DailyTaskReroll" ADD CONSTRAINT "DailyTaskReroll_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
