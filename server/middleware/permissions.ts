import { storage } from "../repositories/storage";
import type { User } from "@shared/schema";

/**
 * SECURITY: Feature keys are internal-only, never exposed to client
 */
export enum FeatureKey {
    CAMPAIGN_CREATE = "CAMPAIGN_CREATE",
    ACCOUNT_CONNECT_OWNED = "ACCOUNT_CONNECT_OWNED",
    ACCOUNT_REQUEST_RENTED = "ACCOUNT_REQUEST_RENTED",
    ANALYTICS_REALTIME = "ANALYTICS_REALTIME",
    FILTER_ADVANCED = "FILTER_ADVANCED",
    AI_CAMPAIGN_BUILDER = "AI_CAMPAIGN_BUILDER",
    COMPANY_PAGES = "COMPANY_PAGES",
    CUSTOM_FREQUENCY = "CUSTOM_FREQUENCY",
}

/**
 * SECURITY: Generic feature set exposed to client (no internal mapping)
 */
export interface PublicFeatureSet {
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
 * SECURITY: Generic access denial response (no internal details)
 */
export interface AccessDenialResponse {
    allowed: false;
    message: string;
    upgradeUrl: string;
}

/**
 * SECURITY: Centralized Permission Service
 * All feature access logic consolidated here (server-only)
 */
export class PermissionService {
    /**
     * Check if user can access a specific feature
     * Returns boolean only, no internal details exposed
     */
    async canAccessFeature(userId: string, feature: FeatureKey): Promise<boolean> {
        const context = await this.getSubscriptionContext(userId);

        // Admin bypass
        if (context.isAdmin) return true;

        // Check specific feature requirements
        switch (feature) {
            case FeatureKey.CAMPAIGN_CREATE:
                return context.aggregated.isActive; // Unlimited campaigns

            case FeatureKey.ACCOUNT_CONNECT_OWNED:
                const totalUsed = context.usage.ownedAccounts + context.usage.rentedAccounts;
                const totalSlots = context.aggregated.personalSlots + context.aggregated.companySlots + context.aggregated.onetimeSlots;
                return context.aggregated.canConnectOwnAccounts && totalUsed < totalSlots;

            case FeatureKey.ACCOUNT_REQUEST_RENTED:
                const totalAccountsUsed = context.usage.ownedAccounts + context.usage.rentedAccounts;
                const totalAccountSlots = context.aggregated.personalSlots + context.aggregated.companySlots + context.aggregated.onetimeSlots;
                return context.aggregated.canRequestRentedAccounts &&
                    totalAccountsUsed < totalAccountSlots &&
                    context.usage.rentedAccounts < context.aggregated.maxRentedAccounts;

            case FeatureKey.ANALYTICS_REALTIME:
                return context.aggregated.hasRealTimeAnalytics;

            case FeatureKey.FILTER_ADVANCED:
                return context.aggregated.hasAdvancedFilters;

            case FeatureKey.AI_CAMPAIGN_BUILDER:
                return context.aggregated.hasAiCampaignBuilder;

            case FeatureKey.COMPANY_PAGES:
                return context.aggregated.canUseCompanyPages;

            case FeatureKey.CUSTOM_FREQUENCY:
                return context.aggregated.hasCustomFrequency;

            default:
                return false;
        }
    }

    /**
     * Get user's available features (generic names only)
     * SECURITY: No internal tier/entitlement structure exposed
     */
    async getUserFeatures(userId: string): Promise<PublicFeatureSet> {
        const [
            campaignCreate,
            accountConnect,
            accountRequestRented,
            analyticsRealtime,
            filtersAdvanced,
            aiBuilder,
            companyPages,
            customFrequency,
        ] = await Promise.all([
            this.canAccessFeature(userId, FeatureKey.CAMPAIGN_CREATE),
            this.canAccessFeature(userId, FeatureKey.ACCOUNT_CONNECT_OWNED),
            this.canAccessFeature(userId, FeatureKey.ACCOUNT_REQUEST_RENTED),
            this.canAccessFeature(userId, FeatureKey.ANALYTICS_REALTIME),
            this.canAccessFeature(userId, FeatureKey.FILTER_ADVANCED),
            this.canAccessFeature(userId, FeatureKey.AI_CAMPAIGN_BUILDER),
            this.canAccessFeature(userId, FeatureKey.COMPANY_PAGES),
            this.canAccessFeature(userId, FeatureKey.CUSTOM_FREQUENCY),
        ]);

        return {
            campaign_create: campaignCreate,
            account_connect: accountConnect,
            account_request_rented: accountRequestRented,
            analytics_realtime: analyticsRealtime,
            filters_advanced: filtersAdvanced,
            ai_builder: aiBuilder,
            company_pages: companyPages,
            custom_frequency: customFrequency,
        };
    }

    /**
     * Get generic denial message (no internal details)
     * SECURITY: All messages are generic
     */
    getAccessDenialMessage(feature: FeatureKey): AccessDenialResponse {
        const messages: Record<FeatureKey, string> = {
            [FeatureKey.CAMPAIGN_CREATE]: "Active subscription required to create campaigns.",
            [FeatureKey.ACCOUNT_CONNECT_OWNED]: "Active subscription required to connect accounts.",
            [FeatureKey.ACCOUNT_REQUEST_RENTED]: "Upgrade your subscription to request rented accounts.",
            [FeatureKey.ANALYTICS_REALTIME]: "Upgrade your subscription to access real-time analytics.",
            [FeatureKey.FILTER_ADVANCED]: "Upgrade your subscription to use advanced filters.",
            [FeatureKey.AI_CAMPAIGN_BUILDER]: "Upgrade your subscription to use the AI campaign builder.",
            [FeatureKey.COMPANY_PAGES]: "Upgrade your subscription to use company pages.",
            [FeatureKey.CUSTOM_FREQUENCY]: "Upgrade your subscription to customize campaign frequency.",
        };

        return {
            allowed: false,
            message: messages[feature] || "Subscription required to access this feature.",
            upgradeUrl: "/subscription",
        };
    }

    /**
     * Log access attempt for audit
     */
    async logAccess(
        userId: string,
        resource: string,
        action: string,
        granted: boolean,
        reason?: string,
        metadata?: Record<string, any>
    ): Promise<void> {
        try {
            await storage.createAuditLog({
                userId,
                action: `${granted ? 'GRANTED' : 'DENIED'}: ${action}`,
                resourceType: resource,
                granted,
                denialReason: reason,
                metadata,
                responseStatus: granted ? 200 : 403,
            });
        } catch (error) {
            console.error("[PermissionService Audit] Failed to log access:", error);
        }
    }

    /**
     * Internal helper to get subscription context
     * (Reuses existing logic from subscription-middleware)
     */
    private async getSubscriptionContext(userId: string) {
        const [user, allSubscriptions, campaignCount, ownedAccountCount] = await Promise.all([
            storage.getUser(userId),
            storage.getAllSubscriptionsByUser(userId),
            storage.getCampaignCountByUser(userId),
            storage.getOwnedAccountCountByUser(userId),
        ]);

        const isAdmin = user?.isAdmin === true;

        // Get rented account count
        const allAccounts = await storage.getAllownedLinkedinAccountsByUser(userId);
        const rentedAccountCount = allAccounts.filter(a => a.accountType === 'rented').length;

        // Import aggregation logic (will be moved to server-only file)
        const { aggregateEntitlements } = await import("@shared/subscription");

        const subscriptionItems = allSubscriptions.map(sub => ({
            plan: sub.plan,
            quantity: sub.quantity || 1,
            status: sub.status,
            isTrialSubscription: sub.isTrialSubscription || false,
        }));

        const aggregated = aggregateEntitlements(subscriptionItems);

        // Admin override
        if (isAdmin) {
            return {
                isAdmin: true,
                aggregated: {
                    ...aggregated,
                    maxCampaigns: Infinity,
                    maxOwnedAccounts: Infinity,
                    maxRentedAccounts: Infinity,
                    isActive: true,
                },
                usage: {
                    campaigns: campaignCount,
                    ownedAccounts: ownedAccountCount,
                    rentedAccounts: rentedAccountCount,
                },
            };
        }

        return {
            isAdmin: false,
            aggregated,
            usage: {
                campaigns: campaignCount,
                ownedAccounts: ownedAccountCount,
                rentedAccounts: rentedAccountCount,
            },
        };
    }
}

// Singleton instance
export const permissionService = new PermissionService();
