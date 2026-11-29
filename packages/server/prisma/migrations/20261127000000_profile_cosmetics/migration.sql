-- The dice a player rolls with, the picture behind their profile and the title under their name.
ALTER TABLE "Profile" ADD COLUMN "dice" VARCHAR(32);
ALTER TABLE "Profile" ADD COLUMN "backdrop" VARCHAR(32);
ALTER TABLE "Profile" ADD COLUMN "title" VARCHAR(48);
-- A sticker sent in a private message instead of words; the body is then empty.
ALTER TABLE "DirectMessage" ADD COLUMN "sticker" VARCHAR(32);
