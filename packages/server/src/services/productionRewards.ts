import { RewardRepository } from "../repositories/rewardRepository";
import { CosmeticInventoryRepository } from "../repositories/cosmeticInventoryRepository";
import { EssenceRepository } from "../repositories/essenceRepository";
import { CosmeticInventoryService } from "./cosmeticInventoryService";
import { EssenceService } from "./essenceService";
import { RewardService } from "./rewardService";

let shared: RewardService | undefined;

/** The reward service backed by PostgreSQL, built on first use. */
export function productionRewards(): RewardService {
  return (shared ??= new RewardService(
    new RewardRepository(),
    new EssenceService(new EssenceRepository()),
    new CosmeticInventoryService(new CosmeticInventoryRepository()),
  ));
}
