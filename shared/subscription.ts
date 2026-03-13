export type SubscriptionTier = "free" | "personal" | "company" | "onetime" | "custom";

/**
 * SLOT SYSTEM DOCUMENTATION
 * ========================
 * 
 * WarmLike uses a slot-based system for campaign scheduling:
 * 
 * 1. SUBSCRIPTION SLOTS (Account Level):
 *    - Each subscription provides: 1 LinkedIn account + 4 campaign slots
 *    - Multiple subscriptions = multiplicative capacity
 *    - Example: 2 "owned" subscriptions = 2 accounts + 8 total campaign slots
 * 
 * 2. ACCOUNT CAPACITY UNITS (Campaign Level):
 *    - Each LinkedIn account has 4 execution units per hour
 *    - These units determine how many campaigns can run concurrently per account
 *    - Frequency mapping:
 *      - M15 (every 15 min) = 4 units (runs 4x/hour, uses entire capacity)
 *      - M30 (every 30 min) = 2 units (runs 2x/hour)
 *      - M60 (every 60 min) = 1 unit (runs 1x/hour)
 *    
 *    Examples:
 *    - 1x M15 campaign uses all 4 units (no room for more on that account)
 *    - 2x M30 campaigns use 4 units total (account at capacity)
 *    - 4x M60 campaigns use 4 units total (account at capacity)
 *    - 1x M30 + 2x M60 = 2+1+1 = 4 units (account at capacity)
 * 
 * 3. TERMINOLOGY CLARIFICATION:
 *    - "Slots" in dashboard = subscription-based capacity (accounts allowed)
 *    - "Units" in scheduler = per-account execution capacity
 *    - Both are based on the number 4, but serve different purposes
 */

/** Units consumed per campaign based on frequency */
export const FREQUENCY_UNITS: Record<number, number> = {
  15: 4, // M15: 4 executions/hour = 4 units
  30: 2, // M30: 2 executions/hour = 2 units
  60: 1, // M60: 1 execution/hour = 1 unit
};

/** Total capacity units per LinkedIn account per hour */
export const ACCOUNT_CAPACITY_UNITS = 4;

/** Calculate units required for a given frequency */
export function getUnitsForFrequency(frequency: number): number {
  return FREQUENCY_UNITS[frequency] || 4; // Default to maximum if unknown
}

/** Calculate remaining capacity on an account given existing campaigns */
export function calculateRemainingCapacity(existingCampaignFrequencies: number[]): number {
  const usedUnits = existingCampaignFrequencies.reduce((total, freq) => {
    return total + getUnitsForFrequency(freq);
  }, 0);
  return Math.max(0, ACCOUNT_CAPACITY_UNITS - usedUnits);
}

/** Check if a new campaign with given frequency can fit on an account */
export function canFitCampaign(existingCampaignFrequencies: number[], newFrequency: number): boolean {
  const remaining = calculateRemainingCapacity(existingCampaignFrequencies);
  const required = getUnitsForFrequency(newFrequency);
  return remaining >= required;
}

export interface SubscriptionEntitlements {
  maxCampaigns: number;
  maxOwnedAccounts: number;
  maxRentedAccounts: number;
  canConnectOwnAccounts: boolean;
  canRequestRentedAccounts: boolean;
  canUsePersonalProfile: boolean;
  canUseCompanyPages: boolean;
  hasAiCampaignBuilder: boolean;
  hasAdvancedFilters: boolean;
  hasRealTimeAnalytics: boolean;
  hasCustomFrequency: boolean;
  requiresModeration: boolean;
  isActive: boolean;
  maxDailyReactions: number;
}

export const TIER_ENTITLEMENTS: Record<SubscriptionTier, SubscriptionEntitlements> = {
  free: {
    maxCampaigns: -1,  // -1 = unlimited
    maxOwnedAccounts: 0,
    maxRentedAccounts: 0,
    canConnectOwnAccounts: false,
    canRequestRentedAccounts: false,
    canUsePersonalProfile: false,
    canUseCompanyPages: false,
    hasAiCampaignBuilder: false,
    hasAdvancedFilters: false,
    hasRealTimeAnalytics: false,
    hasCustomFrequency: false,
    requiresModeration: false,
    isActive: false,
    maxDailyReactions: 0,
  },
  personal: {
    maxCampaigns: -1,  // -1 = unlimited
    maxOwnedAccounts: 1,
    maxRentedAccounts: 0,
    canConnectOwnAccounts: true,
    canRequestRentedAccounts: false,
    canUsePersonalProfile: true,
    canUseCompanyPages: false,
    hasAiCampaignBuilder: true,
    hasAdvancedFilters: true,
    hasRealTimeAnalytics: true,
    hasCustomFrequency: true,
    requiresModeration: false,
    isActive: true,
    maxDailyReactions: 1000,
  },
  company: {
    maxCampaigns: -1,  // -1 = unlimited
    maxOwnedAccounts: 1,
    maxRentedAccounts: 1,
    canConnectOwnAccounts: true,
    canRequestRentedAccounts: true,
    canUsePersonalProfile: true,
    canUseCompanyPages: true,
    hasAiCampaignBuilder: true,
    hasAdvancedFilters: true,
    hasRealTimeAnalytics: true,
    hasCustomFrequency: true,
    requiresModeration: true,
    isActive: true,
    maxDailyReactions: 1000,
  },
  onetime: {
    maxCampaigns: -1,  // -1 = unlimited
    maxOwnedAccounts: 1,
    maxRentedAccounts: 0,
    canConnectOwnAccounts: true,
    canRequestRentedAccounts: false,
    canUsePersonalProfile: true,
    canUseCompanyPages: true,
    hasAiCampaignBuilder: true,
    hasAdvancedFilters: true,
    hasRealTimeAnalytics: true,
    hasCustomFrequency: true,
    requiresModeration: false,
    isActive: true,
    maxDailyReactions: 1000,
  },
  custom: {
    maxCampaigns: -1,  // -1 = unlimited (Infinity doesn't serialize to JSON)
    maxOwnedAccounts: -1,
    maxRentedAccounts: -1,
    canConnectOwnAccounts: true,
    canRequestRentedAccounts: true,
    canUsePersonalProfile: true,
    canUseCompanyPages: true,
    hasAiCampaignBuilder: true,
    hasAdvancedFilters: true,
    hasRealTimeAnalytics: true,
    hasCustomFrequency: true,
    requiresModeration: false,
    isActive: true,
    maxDailyReactions: -1,
  },
};

export function getEntitlements(tier: string | null | undefined): SubscriptionEntitlements {
  const normalizedTier = (tier?.toLowerCase() || "free") as SubscriptionTier;
  return TIER_ENTITLEMENTS[normalizedTier] || TIER_ENTITLEMENTS.free;
}

export function canCreateCampaign(tier: string | null | undefined, currentCampaignCount: number): boolean {
  const entitlements = getEntitlements(tier);
  return entitlements.isActive && currentCampaignCount < entitlements.maxCampaigns;
}

export function canConnectAccount(tier: string | null | undefined, currentAccountCount: number): boolean {
  const entitlements = getEntitlements(tier);
  return entitlements.canConnectOwnAccounts && currentAccountCount < entitlements.maxOwnedAccounts;
}

export function getUpgradeMessage(tier: string | null | undefined, feature: string): string {
  const entitlements = getEntitlements(tier);

  if (!entitlements.isActive) {
    return `Subscribe to a plan to ${feature}`;
  }

  return `Upgrade your plan to ${feature}`;
}

export function customPlanToEntitlements(plan: any): SubscriptionEntitlements {
  return {
    maxCampaigns: plan.maxCampaigns ?? -1,
    maxOwnedAccounts: plan.maxOwnedAccounts ?? -1,
    maxRentedAccounts: plan.maxRentedAccounts ?? -1,
    canConnectOwnAccounts: plan.canConnectOwnAccounts ?? true,
    canRequestRentedAccounts: plan.canRequestRentedAccounts ?? true,
    canUsePersonalProfile: plan.canUsePersonalProfile ?? true,
    canUseCompanyPages: plan.canUseCompanyPages ?? true,
    hasAiCampaignBuilder: plan.hasAiCampaignBuilder ?? true,
    hasAdvancedFilters: plan.hasAdvancedFilters ?? true,
    hasRealTimeAnalytics: plan.hasRealTimeAnalytics ?? true,
    hasCustomFrequency: plan.hasCustomFrequency ?? true,
    requiresModeration: plan.requiresModeration ?? false,
    isActive: true,
    maxDailyReactions: plan.dailyReactionLimit ?? -1,
  };
}

export function getTierDisplayName(tier: string | null | undefined): string {
  switch (tier?.toLowerCase()) {
    case "personal":
      return "Personal";
    case "company":
      return "Company";
    case "onetime":
      return "One-time";
    case "custom":
      return "Custom Enterprise";
    default:
      return "Free";
  }
}

// Subscription item for aggregation (matches database subscription with quantity)
export interface SubscriptionItem {
  plan: string;
  quantity: number;
  status: string;
  isTrialSubscription?: boolean;
}

// Aggregated entitlements calculated from multiple subscriptions
export interface AggregatedEntitlements {
  maxCampaigns: number;
  maxOwnedAccounts: number;
  maxRentedAccounts: number;
  canConnectOwnAccounts: boolean;
  canRequestRentedAccounts: boolean;
  canUsePersonalProfile: boolean;
  canUseCompanyPages: boolean;
  hasAiCampaignBuilder: boolean;
  hasAdvancedFilters: boolean;
  hasRealTimeAnalytics: boolean;
  hasCustomFrequency: boolean;
  requiresModeration: boolean;
  isActive: boolean;
  maxDailyReactions: number;
  // Breakdown by plan
  personalSlots: number;
  companySlots: number;
  onetimeSlots: number;
  hasCustomPlan: boolean;
  // Server-calculated limit checks (zero-knowledge frontend)
  hasReachedAccountLimit?: boolean;
  hasReachedRentedLimit?: boolean;
  hasReachedCampaignLimit?: boolean;
  hasReachedDailyReactionLimit?: boolean;
}

// Calculate aggregate entitlements from multiple subscriptions
export function aggregateEntitlements(subscriptions: any[]): AggregatedEntitlements {
  // Filter to only active/trialing subscriptions
  const activeSubscriptions = subscriptions.filter(s =>
    s.status === 'active' || s.status === 'trialing'
  );

  // Sum up slots by plan type
  let personalSlots = 0;
  let companySlots = 0;
  let onetimeSlots = 0;
  let hasCustomPlan = false;
  let totalDailyReactions = 0;
  
  // Custom plan settings - will use the first custom plan's settings
  let customSettings: any = null;

  for (const sub of activeSubscriptions) {
    const qty = sub.quantity || 1;
    
    // If subscription has a plan reference, use the plan details
    if (sub.planId && sub.plan) {
      const plan = sub.plan; // This is the plan object from the join
      
      if (plan.planType === 'custom') {
        hasCustomPlan = true;
        if (!customSettings) {
          customSettings = {
            dailyReactionLimit: plan.dailyReactionLimit,
            maxOwnedAccounts: plan.maxOwnedAccounts,
            maxRentedAccounts: plan.maxRentedAccounts,
            maxCampaigns: plan.maxCampaigns,
            canConnectOwnAccounts: plan.canConnectOwnAccounts,
            canRequestRentedAccounts: plan.canRequestRentedAccounts,
            canUsePersonalProfile: plan.canUsePersonalProfile,
            canUseCompanyPages: plan.canUseCompanyPages,
            hasAiCampaignBuilder: plan.hasAiCampaignBuilder,
            hasAdvancedFilters: plan.hasAdvancedFilters,
            hasRealTimeAnalytics: plan.hasRealTimeAnalytics,
            hasCustomFrequency: plan.hasCustomFrequency,
            requiresModeration: plan.requiresModeration,
          };
        }
        
        // For custom plans, use the custom settings instead of default calculation
        if (plan.dailyReactionLimit === -1) {
          totalDailyReactions = -1; // Unlimited
        } else if (plan.dailyReactionLimit !== null) {
          totalDailyReactions = plan.dailyReactionLimit;
        }
      } else {
        // For standard plans, use the default tier entitlements
        switch (plan.planType.toLowerCase() || sub.plan.toLowerCase()) {
          case 'personal':
            personalSlots += qty;
            totalDailyReactions += qty * TIER_ENTITLEMENTS.personal.maxDailyReactions;
            break;
          case 'company':
            companySlots += qty;
            totalDailyReactions += qty * TIER_ENTITLEMENTS.company.maxDailyReactions;
            break;
          case 'onetime':
            onetimeSlots += qty;
            totalDailyReactions += qty * TIER_ENTITLEMENTS.onetime.maxDailyReactions;
            break;
        }
      }
    } else {
      // Legacy subscriptions without plan references (backward compatibility)
      switch (sub.plan.toLowerCase()) {
        case 'personal':
          personalSlots += qty;
          totalDailyReactions += qty * TIER_ENTITLEMENTS.personal.maxDailyReactions;
          break;
        case 'company':
          companySlots += qty;
          totalDailyReactions += qty * TIER_ENTITLEMENTS.company.maxDailyReactions;
          break;
        case 'onetime':
          onetimeSlots += qty;
          totalDailyReactions += qty * TIER_ENTITLEMENTS.onetime.maxDailyReactions;
          break;
        case 'custom':
          hasCustomPlan = true;
          if (!customSettings) {
            customSettings = {
              dailyReactionLimit: sub.dailyReactionLimit,
              maxOwnedAccounts: sub.maxOwnedAccounts,
              maxRentedAccounts: sub.maxRentedAccounts,
              maxCampaigns: sub.maxCampaigns,
              canConnectOwnAccounts: sub.canConnectOwnAccounts,
              canRequestRentedAccounts: sub.canRequestRentedAccounts,
              canUsePersonalProfile: sub.canUsePersonalProfile,
              canUseCompanyPages: sub.canUseCompanyPages,
              hasAiCampaignBuilder: sub.hasAiCampaignBuilder,
              hasAdvancedFilters: sub.hasAdvancedFilters,
              hasRealTimeAnalytics: sub.hasRealTimeAnalytics,
              hasCustomFrequency: sub.hasCustomFrequency,
              requiresModeration: sub.requiresModeration,
            };
          }
          // For custom plans, use the custom settings instead of default calculation
          if (sub.dailyReactionLimit === -1) {
            totalDailyReactions = -1; // Unlimited
          } else if (sub.dailyReactionLimit !== null) {
            totalDailyReactions = sub.dailyReactionLimit;
          }
          break;
      }
    }
  }

  const hasAnyPaidPlan = personalSlots > 0 || companySlots > 0 || onetimeSlots > 0 || hasCustomPlan;

  // Each subscription = 1 account + 4 campaigns (four 15-min slots)
  // Personal plan = 1 personal account per subscription
  // Company plan = 1 personal + 1 virtual account per subscription
  // Onetime plan = 1 personal account per subscription
  const totalSubscriptions = personalSlots + companySlots + onetimeSlots;

  // For owned accounts: personal + onetime plans give owned account slots
  // Company plans also allow 1 owned account
  const maxOwned = personalSlots + onetimeSlots + companySlots;

  return {
    // Unlimited campaigns for all plans unless custom limit specified
    maxCampaigns: hasCustomPlan && customSettings.maxCampaigns !== null ? customSettings.maxCampaigns : -1,
    // Each subscription allows 1 account unless custom limit specified
    maxOwnedAccounts: hasCustomPlan && customSettings.maxOwnedAccounts !== null ? customSettings.maxOwnedAccounts : (hasCustomPlan ? -1 : maxOwned),
    // Rented accounts only from company plan subscriptions unless custom limit specified
    maxRentedAccounts: hasCustomPlan && customSettings.maxRentedAccounts !== null ? customSettings.maxRentedAccounts : (hasCustomPlan ? -1 : companySlots),
    // Can connect own accounts if have any subscription unless custom setting specified
    canConnectOwnAccounts: hasCustomPlan && customSettings.canConnectOwnAccounts !== null ? customSettings.canConnectOwnAccounts : (totalSubscriptions > 0 || hasCustomPlan),
    canRequestRentedAccounts: hasCustomPlan && customSettings.canRequestRentedAccounts !== null ? customSettings.canRequestRentedAccounts : (companySlots > 0 || hasCustomPlan),
    canUsePersonalProfile: hasCustomPlan && customSettings.canUsePersonalProfile !== null ? customSettings.canUsePersonalProfile : hasAnyPaidPlan,
    canUseCompanyPages: hasCustomPlan && customSettings.canUseCompanyPages !== null ? customSettings.canUseCompanyPages : hasAnyPaidPlan,
    hasAiCampaignBuilder: hasCustomPlan && customSettings.hasAiCampaignBuilder !== null ? customSettings.hasAiCampaignBuilder : hasAnyPaidPlan,
    hasAdvancedFilters: hasCustomPlan && customSettings.hasAdvancedFilters !== null ? customSettings.hasAdvancedFilters : hasAnyPaidPlan,
    hasRealTimeAnalytics: hasCustomPlan && customSettings.hasRealTimeAnalytics !== null ? customSettings.hasRealTimeAnalytics : hasAnyPaidPlan,
    hasCustomFrequency: hasCustomPlan && customSettings.hasCustomFrequency !== null ? customSettings.hasCustomFrequency : hasAnyPaidPlan,
    requiresModeration: hasCustomPlan && customSettings.requiresModeration !== null ? customSettings.requiresModeration : companySlots > 0,
    isActive: hasAnyPaidPlan,
    // Daily reaction limit
    maxDailyReactions: hasCustomPlan ? -1 : totalDailyReactions,
    // Breakdown
    personalSlots,
    companySlots,
    onetimeSlots,
    hasCustomPlan,
  };
}

// Check if user can add more of a specific plan (for quantity increments)
export function canAddPlan(
  aggregated: AggregatedEntitlements,
  plan: string,
  currentUsage: { campaigns: number; ownedAccounts: number; rentedAccounts: number }
): boolean {
  // Always allow adding more subscriptions
  return true;
}

// Check if trial is eligible (only for owned plan, only once, no existing paid subscriptions)
export function isTrialEligible(
  subscriptions: SubscriptionItem[],
  trialRedeemed: boolean
): boolean {
  if (trialRedeemed) return false;

  // Check if user has any paid subscriptions (even cancelled ones count)
  const hasAnyPaidHistory = subscriptions.some(s =>
    s.status === 'active' || s.status === 'trialing' || s.status === 'cancelled' || s.status === 'canceled'
  );

  return !hasAnyPaidHistory;
}

// =====================================================
// Progressive Volume Discount Pricing
// =====================================================

// Base prices in cents
export const PLAN_BASE_PRICES: Record<string, number> = {
  personal: 4900,   // $49/month
  company: 9900,  // $99/month
  onetime: 49900 // $499 one-time
};

// Minimum prices in cents (floor for discounts)
export const PLAN_MIN_PRICES: Record<string, number> = {
  personal: 2500,   // $25/month minimum
  company: 5000,  // $50/month minimum
  onetime: 49900 // No discount for one-time (same as base)
};

// Discount rate per additional subscription (5% per subscription)
export const VOLUME_DISCOUNT_RATE = 0.05;

/**
 * Calculate the price for a specific subscription slot position
 * @param plan - The plan type (owned, rented, onetime)
 * @param existingCount - Number of existing same-type subscriptions the user already has
 * @param position - Position within the new quantity being purchased (0-indexed)
 * @returns Price in cents for this slot
 */
export function calculateSlotPrice(
  plan: string,
  existingCount: number,
  position: number = 0
): number {
  const basePrice = PLAN_BASE_PRICES[plan];
  const minPrice = PLAN_MIN_PRICES[plan];

  // Return 0 for unsupported plans (custom, free, etc.)
  if (basePrice === undefined || minPrice === undefined) {
    return 0;
  }

  // One-time purchases don't get volume discounts
  if (plan === 'onetime') {
    return basePrice;
  }

  // Calculate the slot number (1-indexed for user display, 0-indexed internally)
  // existingCount = 0 means this is first subscription, existingCount = 1 means second, etc.
  const slotNumber = existingCount + position;

  // First slot (slotNumber 0) is full price, each subsequent slot gets additional 5% off
  // slotNumber 0 = 0% off, slotNumber 1 = 5% off, slotNumber 2 = 10% off, etc.
  const discountPercent = slotNumber * VOLUME_DISCOUNT_RATE;
  const discountedPrice = Math.round(basePrice * (1 - discountPercent));

  // Apply minimum price floor
  return Math.max(discountedPrice, minPrice);
}

/**
 * Calculate total price for a quantity of subscriptions with progressive discounts
 * @param plan - The plan type (owned, rented, onetime)
 * @param quantity - Number of subscriptions to purchase
 * @param existingCount - Number of existing same-type subscriptions the user already has
 * @returns Object with total price, average price, and breakdown by slot
 */
export function calculateProgressiveTotal(
  plan: string,
  quantity: number,
  existingCount: number = 0
): {
  totalCents: number;
  averagePriceCents: number;
  savingsCents: number;
  breakdown: { slot: number; priceCents: number; discountPercent: number }[];
} {
  const basePrice = PLAN_BASE_PRICES[plan] || 0;
  const breakdown: { slot: number; priceCents: number; discountPercent: number }[] = [];
  let totalCents = 0;

  for (let i = 0; i < quantity; i++) {
    const slotPrice = calculateSlotPrice(plan, existingCount, i);
    const slotNumber = existingCount + i + 1; // 1-indexed for display
    // Avoid division by zero - if basePrice is 0, discount is 0%
    const discountPercent = basePrice > 0 ? Math.round((1 - slotPrice / basePrice) * 100) : 0;

    breakdown.push({
      slot: slotNumber,
      priceCents: slotPrice,
      discountPercent
    });

    totalCents += slotPrice;
  }

  const fullPrice = basePrice * quantity;
  const savingsCents = fullPrice - totalCents;
  // Avoid division by zero for quantity
  const averagePriceCents = quantity > 0 ? Math.round(totalCents / quantity) : 0;

  return {
    totalCents,
    averagePriceCents,
    savingsCents,
    breakdown
  };
}

/**
 * Format cents to display price string
 */
export function formatPriceCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Get discount info message for a plan
 */
export function getVolumeDiscountMessage(plan: string): string | null {
  if (plan === 'onetime') {
    return null;
  }
  const minPrice = PLAN_MIN_PRICES[plan];
  if (!minPrice) return null;

  return `Volume discount: 5% off per additional subscription (min ${formatPriceCents(minPrice)}/mo)`;
}
