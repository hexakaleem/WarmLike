/**
 * SECURITY: Public types safe to share with client
 * These types contain NO internal implementation details
 */

/**
 * User's subscription status (generic, no tier details)
 */
export interface PublicSubscriptionStatus {
    isActive: boolean;
    canCreateCampaign: boolean;
    canConnectAccount: boolean;
    canRequestRentedAccount: boolean;
    campaignsRemaining: number;
    accountsRemaining: number;
}

/**
 * Available features for current user (boolean flags only)
 */
export interface PublicFeatureAvailability {
    campaign_create: boolean;
    account_connect: boolean;
    account_request_rented: boolean;
    analytics_realtime: boolean;
    filters_advanced: boolean;
    ai_builder: boolean;
    company_pages: boolean;
    custom_frequency: boolean;
}

/**
 * Generic access denial response
 */
export interface AccessDenial {
    allowed: false;
    message: string;
    upgradeUrl: string;
}

/**
 * Subscription plan info (public-facing only)
 */
export interface PublicPlanInfo {
    id: string;
    name: string;
    description: string;
    priceDisplay: string;
    period: string;
    features: string[];
    featured?: boolean;
}

/**
 * Current usage statistics (no internal limits exposed)
 */
export interface UsageStats {
    campaigns: number;
    ownedAccounts: number;
    rentedAccounts: number;
}
