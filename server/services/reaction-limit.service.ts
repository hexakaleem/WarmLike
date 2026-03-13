import { storage } from "../repositories/storage";
import type { AggregatedEntitlements } from "@shared/subscription";

/**
 * Service for managing daily reaction limits
 */
export class ReactionLimitService {
  /**
   * Check if user has reached daily reaction limit
   * @param userId User ID
   * @param entitlements User's aggregated entitlements
   * @returns Object with limit check results
   */
  async checkDailyLimit(
    userId: string,
    entitlements: AggregatedEntitlements
  ): Promise<{
    hasReachedLimit: boolean;
    currentCount: number;
    maxCount: number;
    remaining: number;
  }> {
    // Unlimited for custom plans and admin users
    if (entitlements.maxDailyReactions === -1) {
      return {
        hasReachedLimit: false,
        currentCount: 0,
        maxCount: -1,
        remaining: -1,
      };
    }

    // Get today's reaction count
    const currentCount = await storage.getDailyReactionCount(userId);
    const hasReachedLimit = currentCount >= entitlements.maxDailyReactions;
    const remaining = Math.max(0, entitlements.maxDailyReactions - currentCount);

    return {
      hasReachedLimit,
      currentCount,
      maxCount: entitlements.maxDailyReactions,
      remaining,
    };
  }

  /**
   * Check if user can react to more posts today
   * @param userId User ID
   * @param entitlements User's aggregated entitlements
   * @param additionalReactions Number of additional reactions to check (default: 1)
   * @returns Whether user can react to additional posts
   */
  async canReact(
    userId: string,
    entitlements: AggregatedEntitlements,
    additionalReactions: number = 1
  ): Promise<boolean> {
    // Unlimited for custom plans and admin users
    if (entitlements.maxDailyReactions === -1) {
      return true;
    }

    const currentCount = await storage.getDailyReactionCount(userId);
    const total = currentCount + additionalReactions;

    return total <= entitlements.maxDailyReactions;
  }

  /**
   * Get daily reaction usage information
   * @param userId User ID
   * @param entitlements User's aggregated entitlements
   * @returns Usage information with percentage
   */
  async getUsageInfo(
    userId: string,
    entitlements: AggregatedEntitlements
  ): Promise<{
    current: number;
    max: number;
    remaining: number;
    percentage: number;
  }> {
    // Unlimited for custom plans and admin users
    if (entitlements.maxDailyReactions === -1) {
      return {
        current: 0,
        max: -1,
        remaining: -1,
        percentage: 0,
      };
    }

    const currentCount = await storage.getDailyReactionCount(userId);
    const remaining = Math.max(0, entitlements.maxDailyReactions - currentCount);
    const percentage = Math.min(100, Math.round((currentCount / entitlements.maxDailyReactions) * 100));

    return {
      current: currentCount,
      max: entitlements.maxDailyReactions,
      remaining,
      percentage,
    };
  }
}

export const reactionLimitService = new ReactionLimitService();
