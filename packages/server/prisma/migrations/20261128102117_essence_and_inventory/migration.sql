-- CreateEnum
CREATE TYPE "EssenceReason" AS ENUM ('ACHIEVEMENT', 'DAILY', 'RATING_PEAK', 'SHOP_PURCHASE', 'PURCHASE', 'GRANT');

-- CreateEnum
CREATE TYPE "CosmeticKind" AS ENUM ('FRAME', 'SEAL', 'DICE', 'BACKDROP', 'TITLE', 'STICKER');

-- CreateEnum
CREATE TYPE "CosmeticSource" AS ENUM ('GRANDFATHERED', 'ACHIEVEMENT', 'SHOP', 'GRANT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "essence" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "EssenceTransaction" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" "EssenceReason" NOT NULL,
    "idempotencyKey" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EssenceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnedCosmetic" (
    "userId" UUID NOT NULL,
    "kind" "CosmeticKind" NOT NULL,
    "itemId" VARCHAR(48) NOT NULL,
    "source" "CosmeticSource" NOT NULL,
    "acquiredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnedCosmetic_pkey" PRIMARY KEY ("userId","kind","itemId")
);

-- CreateIndex
CREATE UNIQUE INDEX "EssenceTransaction_idempotencyKey_key" ON "EssenceTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EssenceTransaction_userId_createdAt_idx" ON "EssenceTransaction"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "EssenceTransaction" ADD CONSTRAINT "EssenceTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnedCosmetic" ADD CONSTRAINT "OwnedCosmetic_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A balance never goes below zero, and a ledger row always moves something.
ALTER TABLE "User" ADD CONSTRAINT "User_essence_nonnegative" CHECK ("essence" >= 0);
ALTER TABLE "EssenceTransaction" ADD CONSTRAINT "EssenceTransaction_amount_nonzero" CHECK ("amount" <> 0);
ALTER TABLE "EssenceTransaction" ADD CONSTRAINT "EssenceTransaction_balance_nonnegative" CHECK ("balanceAfter" >= 0);

-- Grandfathering. Before this migration every cosmetic was free to choose. The seal used to
-- default to crimson-star and now defaults to crimson-eagle, so players who stamped the old
-- default (null) keep crimson-star by name. Then everything a player has equipped that is now
-- earned or bought is granted to them, so nobody loses what they wear. The id lists are this
-- release's non-free items (rules cosmetics/unlocks.ts).
UPDATE "Profile" SET "seal" = 'crimson-star' WHERE "seal" IS NULL;

INSERT INTO "OwnedCosmetic" ("userId", "kind", "itemId", "source")
SELECT "userId", 'FRAME'::"CosmeticKind", "figureFrame", 'GRANDFATHERED'::"CosmeticSource" FROM "Profile"
WHERE "figureFrame" IN ('blood-iron', 'arcane', 'bone-thorns')
UNION ALL
SELECT "userId", 'SEAL', "seal", 'GRANDFATHERED' FROM "Profile"
WHERE "seal" IN ('crimson-star', 'night-pact', 'sovereign-sun', 'arcane-eye', 'serpent')
UNION ALL
SELECT "userId", 'DICE', "dice", 'GRANDFATHERED' FROM "Profile"
WHERE "dice" IN ('blood-iron', 'moonsilver', 'amber', 'runestone')
UNION ALL
SELECT "userId", 'BACKDROP', "backdrop", 'GRANDFATHERED' FROM "Profile"
WHERE "backdrop" IN ('night-library', 'ember-forge', 'serpent-marsh', 'moon-sanctum', 'stained-glass')
UNION ALL
SELECT "userId", 'TITLE', "title", 'GRANDFATHERED' FROM "Profile"
WHERE "title" IN ('keeper-of-the-night-pact', 'reader-of-runes', 'iron-oath', 'ash-walker',
  'crowned-in-ember', 'dragon-hunter', 'voice-of-the-arcane')
ON CONFLICT DO NOTHING;
