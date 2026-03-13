/**
 * SECURITY: Server-only subscription logic
 * This file should NEVER be imported by client code
 * All internal entitlements, pricing, and tier logic lives here
 */

import type { SubscriptionTier, SubscriptionEntitlements } from "@shared/subscription";

/**
 * Internal tier entitlements (server-only)
 * DO NOT EXPORT TO CLIENT
 */
export const TIER_ENTITLEMENTS_INTERNAL: Record<SubscriptionTier, SubscriptionEntitlements> = {
    free: {
        maxCampaigns: Infinity,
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
        maxCampaigns: Infinity,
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
        maxCampaigns: Infinity,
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
        maxCampaigns: Infinity,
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
        maxCampaigns: Infinity,
        maxOwnedAccounts: Infinity,
        maxRentedAccounts: Infinity,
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
        maxDailyReactions: Infinity,
    },
};

/**
 * Internal pricing (server-only)
 * DO NOT EXPORT TO CLIENT
 */
export const PLAN_BASE_PRICES_INTERNAL: Record<string, number> = {
    personal: 4900,   // $49/month
    company: 9900,  // $99/month
    onetime: 49900 // $499 one-time
};

export const PLAN_MIN_PRICES_INTERNAL: Record<string, number> = {
    personal: 2500,   // $25/month minimum
    company: 5000,  // $50/month minimum
    onetime: 49900 // No discount for one-time
};

export const VOLUME_DISCOUNT_RATE_INTERNAL = 0.05;

/**
 * Server-only pricing calculation
 */
export function calculateSlotPriceInternal(
    plan: string,
    existingCount: number,
    position: number = 0
): number {
    const basePrice = PLAN_BASE_PRICES_INTERNAL[plan];
    const minPrice = PLAN_MIN_PRICES_INTERNAL[plan];

    if (basePrice === undefined || minPrice === undefined) {
        return 0;
    }

    if (plan === 'onetime') {
        return basePrice;
    }

    const slotNumber = existingCount + position;
    const discountPercent = slotNumber * VOLUME_DISCOUNT_RATE_INTERNAL;
    const discountedPrice = Math.round(basePrice * (1 - discountPercent));

    return Math.max(discountedPrice, minPrice);
}

/**
 * Server-only progressive pricing calculation
 */
export function calculateProgressiveTotalInternal(
    plan: string,
    quantity: number,
    existingCount: number = 0
): {
    totalCents: number;
    averagePriceCents: number;
    savingsCents: number;
    breakdown: { slot: number; priceCents: number; discountPercent: number }[];
} {
    const basePrice = PLAN_BASE_PRICES_INTERNAL[plan] || 0;
    const breakdown: { slot: number; priceCents: number; discountPercent: number }[] = [];
    let totalCents = 0;

    for (let i = 0; i < quantity; i++) {
        const slotPrice = calculateSlotPriceInternal(plan, existingCount, i);
        const slotNumber = existingCount + i + 1;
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
    const averagePriceCents = quantity > 0 ? Math.round(totalCents / quantity) : 0;

    return {
        totalCents,
        averagePriceCents,
        savingsCents,
        breakdown
    };
}
