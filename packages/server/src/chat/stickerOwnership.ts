import { isFreeStickerId, type StickerId } from "rules";

/**
 * Whether a player may send a sticker: the free ones are everyone's, a pack sticker needs its
 * pack. Room chat and private messages both ask before a sticker goes out.
 */
export interface StickerOwnership {
  ownsSticker(userId: string, sticker: StickerId): Promise<boolean>;
}

/** Without an inventory (tests, a server without a database) only the free stickers can be sent. */
export const freeStickersOnly: StickerOwnership = {
  ownsSticker: async (_userId, sticker) => isFreeStickerId(sticker),
};
