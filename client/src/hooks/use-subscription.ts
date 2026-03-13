import { useQuery } from "@tanstack/react-query";

/**
 * SECURITY: Zero-knowledge subscription hook
 * This hook NO LONGER contains internal subscription logic
 * It fetches capabilities from server and provides boolean flags only
 */

// Server response types (public API)
interface SubscriptionEntitlements {
  tier: string;
  isActive: boolean;
  campaignCount: number;
  ownedAccountCount: number;
  rentedAccountCount: number;
  currentUsage: {
    campaigns: number;
    ownedAccounts: number;
    rentedAccounts: number;
    pendingRentedRequests: number;
  };
  canCreateCampaign: boolean;
  canConnectAccount: boolean;
  canRequestRentedAccount: boolean;
  campaignsRemaining: number;
  ownedAccountsRemaining: number;
  rentedAccountsRemaining: number;
  accountsRemaining: number;
  isAdmin: boolean;
  aggregatedEntitlements: {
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
    ownedSlots: number;
    rentedSlots: number;
    onetimeSlots: number;
    hasCustomPlan: boolean;
    hasReachedAccountLimit?: boolean;
    hasReachedRentedLimit?: boolean;
    hasReachedCampaignLimit?: boolean;
  };
}

/**
 * SECURITY: Enhanced subscription hook
 * Provides server-calculated capabilities without exposing internal logic
 */
export function useSubscription() {
  const { data: entitlements, isLoading, error, refetch } = useQuery<SubscriptionEntitlements>({
    queryKey: ["/api/subscription/entitlements"],
    refetchOnWindowFocus: false,
    staleTime: 30000, // Cache for 30 seconds
  });

  return {
    // Server-provided subscription context
    subscription: entitlements,

    // Convenience flags (server-calculated)
    isActive: entitlements?.isActive ?? false,
    tier: entitlements?.tier ?? "free",
    isAdmin: entitlements?.isAdmin ?? false,

    // Capabilities (server-calculated)
    canCreateCampaign: entitlements?.canCreateCampaign ?? false,
    canConnectAccount: entitlements?.canConnectAccount ?? false,
    canRequestRentedAccount: entitlements?.canRequestRentedAccount ?? false,

    // Aggregated entitlements (for compatibility)
    entitlements: entitlements?.aggregatedEntitlements ?? {
      maxCampaigns: 0,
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
      ownedSlots: 0,
      rentedSlots: 0,
      onetimeSlots: 0,
      hasCustomPlan: false,
      hasReachedAccountLimit: false,
      hasReachedRentedLimit: false,
      hasReachedCampaignLimit: false,
    },

    // Usage stats
    currentUsage: entitlements?.currentUsage ?? {
      campaigns: 0,
      ownedAccounts: 0,
      rentedAccounts: 0,
      pendingRentedRequests: 0,
    },

    // Remaining capacity
    campaignsRemaining: entitlements?.campaignsRemaining ?? 0,

    // Query state
    isLoading,
    error,
    refetch,
  };
}
