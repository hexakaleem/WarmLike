import { Request, Response, NextFunction } from "express";
import { storage } from "../repositories/storage";
import { getEntitlements, aggregateEntitlements, type SubscriptionTier, type AggregatedEntitlements, type SubscriptionItem } from "@shared/subscription";

// Convert plan to subscription entitlements
function customPlanToEntitlements(plan: any): ReturnType<typeof getEntitlements> {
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

export interface SubscriptionContext {
  tier: SubscriptionTier;
  isActive: boolean;
  campaignCount: number;
  ownedAccountCount: number;
  rentedAccountCount: number;
  entitlements: ReturnType<typeof getEntitlements>;
  // New aggregated entitlements from multiple subscriptions
  aggregatedEntitlements: AggregatedEntitlements;
  subscriptions: SubscriptionItem[];
  isAdmin: boolean;
}

// Admin unlimited entitlements (-1 indicates unlimited, Infinity doesn't serialize to JSON)
const ADMIN_UNLIMITED_ENTITLEMENTS: AggregatedEntitlements = {
  maxCampaigns: -1,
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
  personalSlots: -1,
  companySlots: -1,
  onetimeSlots: 0,
  hasCustomPlan: true,
};

export async function getSubscriptionContext(userId: string): Promise<SubscriptionContext> {
  const [user, allSubscriptions, campaignCount, ownedAccountCount] = await Promise.all([
    storage.getUser(userId),
    storage.getUserSubscriptionsWithPlans(userId),
    storage.getCampaignCountByUser(userId),
    storage.getOwnedAccountCountByUser(userId),
  ]);

  // Check if user is admin - admins get unlimited everything
  const isAdmin = user?.isAdmin === true;

  // Get rented account count - count UNIQUE virtual accounts assigned to this user
  // This is the correct source of truth for page-only/rented accounts
  const assignedVirtualAccounts = await storage.getVirtualAccountsByUser(userId);
  const rentedAccountCount = assignedVirtualAccounts.length;

  // If admin, return unlimited context
  if (isAdmin) {
    return {
      tier: "custom" as SubscriptionTier,
      isActive: true,
      campaignCount,
      ownedAccountCount,
      rentedAccountCount,
      entitlements: getEntitlements("custom"),
      aggregatedEntitlements: ADMIN_UNLIMITED_ENTITLEMENTS,
      subscriptions: [],
      isAdmin: true,
    };
  }

  // Check if user has any active custom plans (plan type = "custom")
  const activeCustomSubscriptions = allSubscriptions.filter((sub: any) => 
    (sub.status === 'active' || sub.status === 'trialing') && sub.plan === 'custom' && sub.planId
  );

  if (activeCustomSubscriptions.length > 0) {
    // Use the first active custom subscription's plan details
    const customSubscription = activeCustomSubscriptions[0];
    const customEntitlements = customPlanToEntitlements(customSubscription.plan);
    
    return {
      tier: "custom" as SubscriptionTier,
      isActive: true,
      campaignCount,
      ownedAccountCount,
      rentedAccountCount,
      entitlements: customEntitlements,
      aggregatedEntitlements: {
        ...customEntitlements,
        personalSlots: 0,
        companySlots: 0,
        onetimeSlots: 0,
        hasCustomPlan: true,
        hasReachedAccountLimit: ownedAccountCount >= customEntitlements.maxOwnedAccounts && customEntitlements.maxOwnedAccounts !== -1,
        hasReachedRentedLimit: rentedAccountCount >= customEntitlements.maxRentedAccounts && customEntitlements.maxRentedAccounts !== -1,
        hasReachedCampaignLimit: campaignCount >= customEntitlements.maxCampaigns && customEntitlements.maxCampaigns !== -1,
        hasReachedDailyReactionLimit: false, // Will be checked separately
      },
      subscriptions: [],
      isAdmin: false,
    };
  }

  // Convert subscriptions to SubscriptionItem format for aggregation
  const subscriptionItems: SubscriptionItem[] = allSubscriptions.map((sub: any) => ({
    plan: sub.plan,
    quantity: sub.quantity || 1,
    status: sub.status,
    isTrialSubscription: sub.isTrialSubscription || false,
  }));

  // Calculate aggregated entitlements from all subscriptions
  const aggregatedEntitlements = aggregateEntitlements(subscriptionItems);

  // Derive tier from aggregated entitlements (for backwards compatibility)
  let tier: SubscriptionTier = "free";
  if (aggregatedEntitlements.hasCustomPlan) {
    tier = "custom";
  } else if (aggregatedEntitlements.companySlots > 0) {
    tier = "company";
  } else if (aggregatedEntitlements.onetimeSlots > 0) {
    tier = "onetime";
  } else if (aggregatedEntitlements.personalSlots > 0) {
    tier = "personal";
  }

  const entitlements = getEntitlements(tier);

  return {
    tier,
    isActive: aggregatedEntitlements.isActive,
    campaignCount,
    ownedAccountCount,
    rentedAccountCount,
    entitlements,
    aggregatedEntitlements,
    subscriptions: subscriptionItems,
    isAdmin: false,
  };
}

export function requireSubscription(minTier?: SubscriptionTier | SubscriptionTier[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.session?.userId;

    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    try {
      const context = await getSubscriptionContext(userId);

      // Admin bypasses all subscription requirements
      if (context.isAdmin) {
        (req as any).subscriptionContext = context;
        return next();
      }

      // SECURITY: Generic error message (no tier details)
      if (!context.isActive) {
        return res.status(402).json({
          message: "Active subscription required to access this feature.",
          upgradeUrl: "/subscription",
        });
      }

      // SECURITY: Generic tier check (no tier names exposed)
      if (minTier) {
        const allowedTiers = Array.isArray(minTier) ? minTier : [minTier];
        if (!allowedTiers.includes(context.tier) && context.tier !== "custom") {
          return res.status(402).json({
            message: "Upgrade your subscription to access this feature.",
            upgradeUrl: "/subscription",
          });
        }
      }

      (req as any).subscriptionContext = context;
      next();
    } catch (error) {
      console.error("[Subscription Middleware] Error:", error);
      return res.status(500).json({ message: "Failed to verify subscription" });
    }
  };
}



export function checkAccountConnectionLimit() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.session?.userId;

    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    try {
      const context = await getSubscriptionContext(userId);

      // Admin bypasses all account limits
      if (context.isAdmin) {
        (req as any).subscriptionContext = context;
        return next();
      }

      // Check if admin is adding a virtual account - bypass subscription limits
      const user = await storage.getUser(userId);
      const accountType = req.body?.accountType;

      if (user?.isAdmin && accountType === "virtual") {
        // Admin adding virtual account to pool - no subscription limits apply
        next();
        return;
      }

      // SECURITY: Generic error message
      if (!context.isActive) {
        return res.status(402).json({
          message: "Active subscription required to connect accounts.",
          upgradeUrl: "/subscription",
        });
      }

      const agg = context.aggregatedEntitlements;

      if (!agg.canConnectOwnAccounts) {
        return res.status(402).json({
          message: "Upgrade your subscription to connect accounts.",
          upgradeUrl: "/subscription",
        });
      }

      // SECURITY: Generic limit message (no specific counts)
      const totalAccountsUsed = context.ownedAccountCount + context.rentedAccountCount;
      const totalAccountSlots = agg.personalSlots + agg.companySlots + agg.onetimeSlots;

      if (totalAccountsUsed >= totalAccountSlots) {
        return res.status(402).json({
          message: `Account limit reached (${totalAccountsUsed}/${totalAccountSlots} slots in use). Please upgrade your plan or add more slots to connect another account.`,
          error: "Account limit reached",
          upgradeUrl: "/subscription",
        });
      }

      (req as any).subscriptionContext = context;
      next();
    } catch (error) {
      console.error("[Account Limit Middleware] Error:", error);
      return res.status(500).json({ message: "Failed to check account limit" });
    }
  };
}

export function checkRentedAccountRequest() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.session?.userId;

    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    try {
      const context = await getSubscriptionContext(userId);

      // Admin bypasses all rented account limits
      if (context.isAdmin) {
        (req as any).subscriptionContext = context;
        return next();
      }

      const agg = context.aggregatedEntitlements;

      // SECURITY: Generic error messages
      if (!context.isActive) {
        return res.status(402).json({
          message: "Active subscription required to request rented accounts.",
          upgradeUrl: "/subscription",
        });
      }

      if (!agg.canRequestRentedAccounts) {
        return res.status(402).json({
          message: "Upgrade your subscription to request rented accounts.",
          upgradeUrl: "/subscription",
        });
      }

      // SECURITY: Generic limit messages (no specific counts)
      const totalAccountsUsed = context.ownedAccountCount + context.rentedAccountCount;
      const totalAccountSlots = agg.personalSlots + agg.companySlots + agg.onetimeSlots;

      if (totalAccountsUsed >= totalAccountSlots) {
        return res.status(402).json({
          message: `Account limit reached (${totalAccountsUsed}/${totalAccountSlots} slots in use). Please upgrade your plan to request more managed accounts.`,
          error: "Account limit reached",
          upgradeUrl: "/subscription",
        });
      }

      if (context.rentedAccountCount >= agg.maxRentedAccounts) {
        return res.status(402).json({
          message: "Rented account limit reached. Upgrade your subscription for more rented accounts.",
          upgradeUrl: "/subscription",
        });
      }

      (req as any).subscriptionContext = context;
      next();
    } catch (error) {
      console.error("[Rented Account Request Middleware] Error:", error);
      return res.status(500).json({ message: "Failed to check rented account request permission" });
    }
  };
}

export interface ExtendedSubscriptionContext extends SubscriptionContext {
  currentUsage: {
    campaigns: number;
    ownedAccounts: number;
    rentedAccounts: number;
    pendingRentedRequests: number;
    dailyReactions: number;
  };
  canCreateCampaign: boolean;
  canConnectAccount: boolean;
  canRequestRentedAccount: boolean;
  canReact: boolean;
  campaignsRemaining: number;
  ownedAccountsRemaining: number;
  rentedAccountsRemaining: number;
  dailyReactionsRemaining: number;
  // Backwards compatibility
  accountsRemaining: number;
}

export async function getSubscriptionContextForUser(userId: string): Promise<ExtendedSubscriptionContext> {
  const context = await getSubscriptionContext(userId);
  const agg = context.aggregatedEntitlements;

  // Get pending rented account requests
  const pendingRequests = await storage.getRentedAccountRequestsByUser(userId);
  const pendingRentedCount = pendingRequests.filter(r => r.status === 'pending').length;

  // Get daily reaction count
  const dailyReactionCount = await storage.getDailyReactionCount(userId);

  // Admin gets unlimited everything (-1 = unlimited)
  if (context.isAdmin) {
    return {
      ...context,
      currentUsage: {
        campaigns: context.campaignCount,
        ownedAccounts: context.ownedAccountCount,
        rentedAccounts: context.rentedAccountCount,
        pendingRentedRequests: pendingRentedCount,
        dailyReactions: dailyReactionCount,
      },
      canCreateCampaign: true,
      canConnectAccount: true,
      canRequestRentedAccount: true,
      canReact: true,
      campaignsRemaining: -1,  // -1 = unlimited
      ownedAccountsRemaining: -1,
      rentedAccountsRemaining: -1,
      dailyReactionsRemaining: -1,
      accountsRemaining: -1,
    };
  }

  // Total accounts used (owned + rented share the same pool)
  const totalAccountsUsed = context.ownedAccountCount + context.rentedAccountCount;
      const totalAccountSlots = agg.personalSlots + agg.companySlots + agg.onetimeSlots;
  const accountsRemaining = Math.max(0, totalAccountSlots - totalAccountsUsed);

  // Campaign creation is always allowed with active subscription (unlimited campaigns)
  const canCreateCampaign = context.isActive;
  const canConnectAccount = context.isActive &&
    agg.canConnectOwnAccounts &&
    totalAccountsUsed < totalAccountSlots;
  // For rented accounts, also check pending requests against the limit
  const totalRentedUsed = context.rentedAccountCount + pendingRentedCount;
  const canRequestRentedAccount = context.isActive &&
    agg.canRequestRentedAccounts &&
    totalAccountsUsed < totalAccountSlots &&
    (agg.maxRentedAccounts === -1 || totalRentedUsed < agg.maxRentedAccounts);

  // Check daily reaction limit
  const canReact = context.isActive &&
    (agg.maxDailyReactions === -1 || dailyReactionCount < agg.maxDailyReactions);

  return {
    ...context,
    currentUsage: {
      campaigns: context.campaignCount,
      ownedAccounts: context.ownedAccountCount,
      rentedAccounts: context.rentedAccountCount,
      pendingRentedRequests: pendingRentedCount,
      dailyReactions: dailyReactionCount,
    },
    canCreateCampaign,
    canConnectAccount,
    canRequestRentedAccount,
    canReact,
    campaignsRemaining: -1,  // Unlimited campaigns
    ownedAccountsRemaining: accountsRemaining,
    rentedAccountsRemaining: agg.maxRentedAccounts === -1 ? -1 : Math.max(0, Math.min(agg.maxRentedAccounts - totalRentedUsed, accountsRemaining)),
    dailyReactionsRemaining: agg.maxDailyReactions === -1 ? -1 : Math.max(0, agg.maxDailyReactions - dailyReactionCount),
    // Backwards compatibility
    accountsRemaining,
  };
}
