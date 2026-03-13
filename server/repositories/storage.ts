import { db } from "../db";
import {
  users,
  campaigns,
  ownedLinkedinAccounts,
  linkedinPages,
  pageAdminLinks,
  filters,
  accountRequests,
  reactionLogs,
  subscriptions,
  campaignChangeRequests,
  rentedAccountRequests,
  passwordResetTokens,
  feeds,
  affiliates,
  referrals,
  affiliateCommissions,
  affiliatePayouts,
  virtualAccountsPool,
  auditLogs,
  webhooks,
  processedEvents,
  rateLimits,
  plans,
  type User,
  type InsertUser,
  type UpsertUser,
  type Campaign,
  type InsertCampaign,
  type OwnedLinkedinAccount,
  type InsertOwnedLinkedinAccount,
  type LinkedinPage,
  type InsertLinkedinPage,
  type PageAdminLink,
  type InsertPageAdminLink,
  type Filter,
  type InsertFilter,
  type AccountRequest,
  type InsertAccountRequest,
  type ReactionLog,
  type InsertReactionLog,
  type Subscription,
  type InsertSubscription,
  type CampaignChangeRequest,
  type InsertCampaignChangeRequest,
  type RentedAccountRequest,
  type InsertRentedAccountRequest,
  type PasswordResetToken,
  type Affiliate,
  type InsertAffiliate,
  type Referral,
  type InsertReferral,
  type AffiliateCommission,
  type InsertAffiliateCommission,
  type AffiliatePayout,
  type InsertAffiliatePayout,
  type VirtualAccountPool,
  type InsertVirtualAccountPool,
  type Webhook,
  type InsertWebhook,
  type Plan,
  type InsertPlan,
  leads,
  type Lead,
  type InsertLead,
  type Feed,
  type InsertFeed
} from "@shared/schema";
import { ACCOUNT_CAPACITY_UNITS, getUnitsForFrequency, aggregateEntitlements } from "@shared/subscription";
import { eq, and, or, desc, sql, lt, gte, isNull, isNotNull, inArray } from "drizzle-orm";

/**
 * Normalize a LinkedIn profile URL for deduplication.
 * Ensures consistent formatting by:
 * - Forcing HTTPS scheme
 * - Normalizing the hostname to www.linkedin.com (lowercase only)
 * - Preserving pathname case (LinkedIn handles are case-sensitive)
 * - Removing trailing slashes and query parameters
 */
export function normalizeLinkedInUrl(url: string): string {
  if (!url) return "";

  try {
    // Remove whitespace
    let normalized = url.trim();

    // Add https:// if missing
    if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
      normalized = `https://${normalized}`;
    }

    // Parse the URL
    const parsedUrl = new URL(normalized);

    // Force HTTPS
    parsedUrl.protocol = 'https:';

    // Normalize domain (lowercase only the hostname, ensure www.linkedin.com)
    parsedUrl.hostname = parsedUrl.hostname.toLowerCase();
    if (parsedUrl.hostname === 'linkedin.com') {
      parsedUrl.hostname = 'www.linkedin.com';
    }

    // Remove trailing slash from pathname (preserve case)
    if (parsedUrl.pathname.endsWith('/') && parsedUrl.pathname.length > 1) {
      parsedUrl.pathname = parsedUrl.pathname.slice(0, -1);
    }

    // Return normalized URL without query params or hash
    return `${parsedUrl.protocol}//${parsedUrl.hostname}${parsedUrl.pathname}`;
  } catch (error) {
    console.error('[URL Normalization] Invalid URL:', url, error);
    return url.trim();
  }
}

/**
 * Get normalized Unipile DSN from environment variables
 */
export function getUnipileDsn(): string {
  let dsn = process.env.UNIPILE_DSN || "";
  if (dsn && !dsn.startsWith("http://") && !dsn.startsWith("https://")) {
    dsn = `https://${dsn}`;
  }
  return dsn;
}

export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByCampaignId(campaignId: string): Promise<User | undefined>;
  getUserByStripeCustomerId(stripeCustomerId: string): Promise<User | undefined>;
  getUsersInGracePeriod(): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<User>, tx?: any): Promise<User | undefined>;
  claimTrialCheckout(userId: string): Promise<boolean>;
  clearTrialCheckout(userId: string): Promise<void>;
  upsertUser(user: UpsertUser): Promise<User>;

  // Campaign operations
  getCampaign(id: string): Promise<Campaign | undefined>;
  getCampaignsByUser(userId: string): Promise<Campaign[]>;
  getCampaignsByOwnedLinkedinAccountId(ownedLinkedinAccountId: string): Promise<Campaign[]>;
  getCampaignsWithReactionCounts(userId: string): Promise<Array<Campaign & { reactionCount: number }>>;
  updateCampaign(id: string, updates: Partial<Campaign>): Promise<Campaign | undefined>;
  deleteCampaign(id: string): Promise<boolean>;
  getActiveCampaigns(): Promise<Campaign[]>;
  // Webhook operations
  getWebhookForCampaign(campaignId: string): Promise<Webhook | undefined>;
  upsertWebhookForCampaign(userId: string, campaignId: string | null, url: string): Promise<Webhook>;
  deleteWebhook(id: string): Promise<boolean>;
  getWebhooksByUser(userId: string): Promise<Webhook[]>;

  // Feed operations
  getFeed(id: string): Promise<Feed | undefined>;
  getFeedsByUser(userId: string): Promise<Feed[]>;
  createFeed(feed: InsertFeed): Promise<Feed>;
  updateFeed(id: string, updates: Partial<Feed>): Promise<Feed | undefined>;
  deleteFeed(id: string): Promise<{ success: boolean; error?: string; affectedCampaigns?: string[] }>;
  getFeedUsageCount(feedId: string): Promise<number>;
  getFeedUsageDetails(feedId: string, limit?: number): Promise<Array<{ id: string; name: string; status: string; accountSource: string }>>;

  // LinkedIn Account operations
  // NOTE: The "ownedLinkedinAccounts" table stores BOTH owned accounts (user's own LinkedIn accounts)
  // AND rented accounts (virtual account assignments). The accountType field distinguishes them:
  // - 'owned': User's own LinkedIn account connected via Unipile
  // - 'rented': Virtual account from the pool assigned to the user
  getOwnedLinkedinAccount(id: string): Promise<OwnedLinkedinAccount | undefined>;
  getAllownedLinkedinAccountsByUser(userId: string): Promise<OwnedLinkedinAccount[]>; // Returns BOTH owned + virtual accounts
  getOwnedLinkedinAccountByUnipileId(unipileAccountId: string): Promise<OwnedLinkedinAccount | undefined>;
  getOwnedLinkedinAccountByPersonUrn(personUrn: string): Promise<OwnedLinkedinAccount | undefined>;
  getOwnedLinkedinAccountByProfileUrl(profileUrl: string): Promise<OwnedLinkedinAccount | undefined>;
  createOwnedLinkedinAccount(account: InsertOwnedLinkedinAccount): Promise<OwnedLinkedinAccount>;
  updateOwnedLinkedinAccount(id: string, updates: Partial<OwnedLinkedinAccount>): Promise<OwnedLinkedinAccount | undefined>;
  deleteOwnedLinkedinAccount(id: string): Promise<boolean>;
  getOwnedAccountsByType(userId: string, accountType: string): Promise<OwnedLinkedinAccount[]>;
  getAllownedLinkedinAccounts(): Promise<OwnedLinkedinAccount[]>;

  // Account Request operations
  getAccountRequest(id: string): Promise<AccountRequest | undefined>;
  getAccountRequestsByUser(userId: string): Promise<AccountRequest[]>;
  createAccountRequest(request: InsertAccountRequest): Promise<AccountRequest>;
  updateAccountRequest(id: string, updates: Partial<AccountRequest>): Promise<AccountRequest | undefined>;
  getAllPendingRequests(): Promise<AccountRequest[]>;

  // Reaction Log operations
  createReactionLog(log: InsertReactionLog): Promise<ReactionLog>;
  getReactionLogsByCampaign(campaignId: string, limit?: number): Promise<ReactionLog[]>;
  getReactionLogsByUser(userId: string, limit?: number): Promise<ReactionLog[]>;
  getReactionStats(userId: string, days?: number): Promise<{ total: number; successful: number; failed: number }>;
  getDailyReactionCount(userId: string, date?: Date): Promise<number>;
  getReactionChartData(userId: string, days?: number): Promise<Array<{ date: string; count: number }>>;
  getReactionsByDay(userId: string, date: string): Promise<Array<{ hour: number; count: number; successful: number; failed: number }>>;
  getReactionDetailsByDay(userId: string, date: string): Promise<Array<{ id: string; campaignName: string; postUrl: string | null; reactionType: string; success: boolean; errorMessage: string | null; reactedAt: Date }>>;
  getActiveCampaignsCount(userId: string): Promise<number>;
  /**
   * Check if a post was already reacted to by a campaign within a time window
   * Used to prevent duplicate reactions to the same post
   */
  hasReactedToPost(campaignId: string, linkedinPostId: string, withinHours?: number): Promise<boolean>;
  /**
   * Check if a post was already reacted to by any campaign using the same LinkedIn account
   * Prevents duplicate reactions from same account even across different campaigns
   */
  hasAccountReactedToPost(ownedLinkedinAccountId: string, linkedinPostId: string, withinHours?: number): Promise<boolean>;

  // Subscription operations
  getSubscription(id: string): Promise<Subscription | undefined>;
  getSubscriptionByUser(userId: string): Promise<Subscription | undefined>;
  getAllSubscriptionsByUser(userId: string): Promise<Subscription[]>;
  getActiveSubscriptionsByUser(userId: string): Promise<Subscription[]>;
  createSubscription(subscription: InsertSubscription, tx?: any): Promise<Subscription>;
  updateSubscription(id: string, updates: Partial<Subscription>, tx?: any): Promise<Subscription | undefined>;
  getSubscriptionByGatewayId(gatewaySubscriptionId: string, tx?: any): Promise<Subscription | undefined>;
  deleteSubscription(id: string): Promise<boolean>;

  // LinkedIn Page operations
  getLinkedinPage(id: string): Promise<LinkedinPage | undefined>;
  getLinkedinPagesByUser(userId: string): Promise<LinkedinPage[]>;
  getLinkedinPageByUrn(userId: string, pageUrn: string): Promise<LinkedinPage | undefined>;
  createLinkedinPage(page: InsertLinkedinPage): Promise<LinkedinPage>;
  updateLinkedinPage(id: string, updates: Partial<LinkedinPage>): Promise<LinkedinPage | undefined>;
  approveLinkedinPageModeration(id: string): Promise<void>;
  rejectLinkedinPageModeration(id: string): Promise<void>;
  getPendingModerationPages(): Promise<LinkedinPage[]>;
  deleteLinkedinPage(id: string): Promise<boolean>;
  getVerifiedPagesForCampaigns(userId: string): Promise<LinkedinPage[]>;
  getAllLinkedinPages(): Promise<LinkedinPage[]>;
  getTotalFollowersByUser(userId: string): Promise<number>;
  getTotalVisitorsByUser(userId: string): Promise<number>;

  // Page Admin Link operations
  getPageAdminLink(id: string): Promise<PageAdminLink | undefined>;
  getPageAdminLinksByPage(pageId: string): Promise<PageAdminLink[]>;
  getPageAdminLinksByOwnedLinkedinAccount(ownedLinkedinAccountId: string): Promise<PageAdminLink[]>;
  getPageAdminLinksByVirtualAccount(virtualAccountId: string): Promise<PageAdminLink[]>;
  getPageAdminLinkByPageAndAccount(pageId: string, ownedLinkedinAccountId?: string, virtualAccountId?: string): Promise<PageAdminLink | undefined>;
  createPageAdminLink(link: InsertPageAdminLink): Promise<PageAdminLink>;
  updatePageAdminLink(id: string, updates: Partial<PageAdminLink>): Promise<PageAdminLink | undefined>;
  deletePageAdminLink(id: string): Promise<boolean>;
  getVerifiedAdminAccountForPage(pageId: string): Promise<{ account: OwnedLinkedinAccount | null; virtualAccount: VirtualAccountPool | null; link: PageAdminLink | null }>;
  setPageAdminVerified(pageId: string, ownedLinkedinAccountId: string | null, virtualAccountId: string | null, role?: string, followStatus?: string): Promise<PageAdminLink>;
  hasVerifiedAdmin(pageId: string): Promise<boolean>;

  // Filter operations
  getFilter(id: string): Promise<Filter | undefined>;
  getFiltersByUser(userId: string): Promise<Filter[]>;
  createFilter(filter: InsertFilter): Promise<Filter>;
  updateFilter(id: string, updates: Partial<Filter>): Promise<Filter | undefined>;
  deleteFilter(id: string): Promise<boolean>;
  getFilterUsageCount(filterId: string): Promise<number>;
  getFilterUsageDetails(filterId: string, limit?: number): Promise<Array<{ id: string; name: string; status: string; accountSource: string }>>;

  // Usage counting for subscription limits
  getCampaignCountByUser(userId: string): Promise<number>;
  getOwnedAccountCountByUser(userId: string): Promise<number>;

  // Capacity checking (unit-based) - works with both owned and virtual accounts
  recalcOwnedAccountUsage(accountId: string): Promise<{ usedUnits: number; totalUnits: number }>;
  recalcVirtualAccountUsage(virtualAccountId: string): Promise<{ usedUnits: number; totalUnits: number }>;
  checkOwnedAccountCapacity(accountId: string, requiredUnits: number, excludeCampaignId?: string): Promise<{ available: boolean; usedUnits: number; totalUnits: number }>;
  checkVirtualAccountCapacity(virtualAccountId: string, requiredUnits: number, excludeCampaignId?: string): Promise<{ available: boolean; usedUnits: number; totalUnits: number }>;

  // Campaign Change Request operations
  createCampaignChangeRequest(request: InsertCampaignChangeRequest): Promise<CampaignChangeRequest>;
  getCampaignChangeRequestsByCampaign(campaignId: string): Promise<CampaignChangeRequest[]>;
  getCampaignChangeRequestByCampaignId(campaignId: string): Promise<CampaignChangeRequest | undefined>;
  getCampaignChangeRequest(id: string): Promise<CampaignChangeRequest | undefined>;
  getAllCampaignChangeRequestsDebug(): Promise<CampaignChangeRequest[]>;
  updateCampaignChangeRequest(id: string, updates: Partial<CampaignChangeRequest>): Promise<CampaignChangeRequest | undefined>;

  // Rented Account Request operations
  createRentedAccountRequest(request: InsertRentedAccountRequest): Promise<RentedAccountRequest>;
  getRentedAccountRequestsByUser(userId: string): Promise<RentedAccountRequest[]>;
  getRentedAccountRequestsByCampaign(campaignId: string): Promise<RentedAccountRequest[]>;
  getRentedAccountRequest(id: string): Promise<RentedAccountRequest | undefined>;
  getPendingRentedAccountRequestForCampaign(userId: string, campaignId: string): Promise<RentedAccountRequest | undefined>;
  updateRentedAccountRequest(id: string, updates: Partial<RentedAccountRequest>): Promise<RentedAccountRequest | undefined>;

  // Admin operations
  getAdminStats(): Promise<{ totalOwnedAccounts: number; totalRentedAccounts: number }>;
  getAllRentedAccountsInPool(): Promise<OwnedLinkedinAccount[]>;
  getAllPendingRentedAccountRequests(): Promise<Array<RentedAccountRequest & { user?: User; campaign?: Campaign & { filter?: Filter; feed?: Feed }; page?: LinkedinPage }>>;
  getAllPendingCampaignChangeRequests(): Promise<Array<CampaignChangeRequest & { campaign?: Campaign & { user?: User } }>>;
  approveCampaignChangeRequest(changeRequestId: string): Promise<void>;
  rejectCampaignChangeRequest(changeRequestId: string): Promise<void>;

  // New admin operations for user/campaign management
  getAllUsers(): Promise<User[]>;
  updateUserAdmin(userId: string, isAdmin: boolean): Promise<User | undefined>;
  getAllCampaignsWithUsers(): Promise<Array<Campaign & { user?: { email: string; username?: string }; reactionCount?: number }>>;

  // Password Reset Token operations
  createPasswordResetToken(userId: string, token: string, expiresAt: Date): Promise<PasswordResetToken>;
  getPasswordResetToken(token: string): Promise<PasswordResetToken | undefined>;
  markPasswordResetTokenUsed(token: string): Promise<void>;
  deleteExpiredPasswordResetTokens(): Promise<void>;

  // Affiliate operations
  getAffiliateByUser(userId: string): Promise<Affiliate | undefined>;
  getAffiliateByCode(affiliateCode: string): Promise<Affiliate | undefined>;
  getAffiliate(id: string): Promise<Affiliate | undefined>;
  createAffiliate(affiliate: InsertAffiliate): Promise<Affiliate>;
  updateAffiliate(id: string, updates: Partial<Affiliate>): Promise<Affiliate | undefined>;
  getAllAffiliates(): Promise<Array<Affiliate & { user?: User }>>;

  // Referral operations
  createReferral(referral: InsertReferral): Promise<Referral>;
  getReferralsByAffiliate(affiliateId: string): Promise<Referral[]>;
  getReferralByUser(userId: string): Promise<Referral | undefined>;
  getReferralByAffiliateAndUser(affiliateId: string, userId: string): Promise<Referral | undefined>;
  updateReferral(id: string, updates: Partial<Referral>): Promise<Referral | undefined>;
  updateAffiliatePendingEarnings(affiliateId: string, amount: number): Promise<void>;

  // Affiliate Commission operations
  createAffiliateCommission(commission: InsertAffiliateCommission): Promise<AffiliateCommission>;
  getCommissionsByAffiliate(affiliateId: string): Promise<AffiliateCommission[]>;
  updateCommissionStatus(affiliateId: string, status: string): Promise<void>;
  getCommissionByTransactionAndAffiliate(transactionId: string, affiliateId: string): Promise<AffiliateCommission | undefined>;

  // Affiliate Payout operations
  createAffiliatePayout(payout: InsertAffiliatePayout): Promise<AffiliatePayout>;
  getPayoutsByAffiliate(affiliateId: string): Promise<AffiliatePayout[]>;
  getAllPayouts(): Promise<Array<AffiliatePayout & { affiliate?: Affiliate & { user?: User } }>>;
  getEligiblePayouts(): Promise<Array<AffiliatePayout & { affiliate?: Affiliate & { user?: User } }>>;
  getAffiliatePayout(id: string): Promise<AffiliatePayout | undefined>;
  updateAffiliatePayout(id: string, updates: Partial<AffiliatePayout>): Promise<AffiliatePayout | undefined>;

  // Affiliate Admin Stats
  getAffiliateStats(): Promise<{
    totalAffiliates: number;
    pendingPayoutsAmount: number;
    paidPayoutsAmount: number;
    pendingCommissionsCount: number;
  }>;

  // Virtual Account Pool operations
  getVirtualAccount(id: string): Promise<VirtualAccountPool | undefined>;
  getVirtualAccountByPersonUrn(personUrn: string): Promise<VirtualAccountPool | undefined>;
  getVirtualAccountByUnipileId(unipileAccountId: string): Promise<VirtualAccountPool | undefined>;
  getAllVirtualAccounts(): Promise<VirtualAccountPool[]>;
  getAvailableVirtualAccounts(): Promise<VirtualAccountPool[]>;
  getVirtualAccountsByUser(userId: string): Promise<VirtualAccountPool[]>;
  getCampaignsByVirtualAccountId(virtualAccountId: string): Promise<Campaign[]>;
  createVirtualAccount(account: InsertVirtualAccountPool): Promise<VirtualAccountPool>;
  updateVirtualAccount(id: string, updates: Partial<VirtualAccountPool>): Promise<VirtualAccountPool | undefined>;
  deleteVirtualAccount(id: string): Promise<boolean>;
  assignVirtualAccountToCampaign(accountId: string, campaignId: string, userId: string): Promise<VirtualAccountPool | undefined>;
  releaseVirtualAccount(accountId: string): Promise<VirtualAccountPool | undefined>;
  releaseVirtualAccountIfOrphaned(accountId: string): Promise<VirtualAccountPool | undefined>;
  getInactiveVirtualAccounts(inactiveDays?: number): Promise<VirtualAccountPool[]>;
  updateVirtualAccountLastActive(accountId: string): Promise<void>;

  // Audit logging
  createAuditLog(entry: {
    userId?: string;
    sessionId?: string;
    action: string;
    method?: string;
    path?: string;
    resourceType?: string;
    resourceId?: string;
    ipAddress?: string;
    userAgent?: string;
    requestBody?: any;
    queryParams?: any;
    responseStatus: number;
    granted: boolean;
    denialReason?: string;
    durationMs?: number;
    metadata?: any;
  }): Promise<void>;

  // Lead tracking operations
  createLead(lead: InsertLead): Promise<Lead>;
  getLeadsByUser(userId: string, days?: number): Promise<Lead[]>;
  getLeadCountByUser(userId: string, days?: number): Promise<number>;
  getLeadBySenderUrn(userId: string, senderUrn: string): Promise<Lead | undefined>;

  // Campaign approval workflow operations
  getPendingApprovalCampaigns(): Promise<Array<Campaign & { user?: User }>>;
  submitCampaignForApproval(campaignId: string): Promise<Campaign | undefined>;
  approveCampaign(campaignId: string, adminUserId: string, notes?: string, targetStatus?: 'active' | 'paused'): Promise<Campaign | undefined>;
  rejectCampaign(campaignId: string, adminUserId: string, notes?: string): Promise<Campaign | undefined>;

  // Rented account request operations
  getRentedAccountRequests(userId?: string): Promise<RentedAccountRequest[]>;
  approveRentedAccountRequest(requestId: string, adminUserId: string, virtualAccountId: string): Promise<{ virtualAccount: VirtualAccountPool; request: RentedAccountRequest; campaign?: Campaign }>;
  rejectRentedAccountRequest(requestId: string, adminUserId: string, reason?: string): Promise<RentedAccountRequest | undefined>;

  // External event idempotency
  isEventProcessed(eventId: string): Promise<boolean>;
  markEventProcessed(eventId: string, type: string, metadata?: any): Promise<void>;

  // Campaign locking
  tryLockCampaign(id: string): Promise<boolean>;
  unlockCampaign(id: string): Promise<void>;

  // Rate Limiting
  incrementRateLimit(key: string, windowMs: number): Promise<{ count: number; resetTime: Date }>;
  resetRateLimit(key: string): Promise<void>;
}

export class DbStorage implements IStorage {
  // User operations
  async getUser(id: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.username, username)).limit(1);
    return result[0];
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
    return result[0];
  }

  async getUserByStripeCustomerId(stripeCustomerId: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.stripeCustomerId, stripeCustomerId)).limit(1);
    return result[0];
  }

  async getUserByCampaignId(campaignId: string): Promise<User | undefined> {
    const result = await db.select().from(users)
      .innerJoin(campaigns, eq(users.id, campaigns.userId))
      .where(eq(campaigns.id, campaignId))
      .limit(1);
    
    // Extract only user fields from joined result
    if (result[0]) {
      const { users: userData } = result[0];
      return userData as unknown as User;
    }
    return undefined;
  }

  async getUsersInGracePeriod(): Promise<User[]> {
    // Get all users who have a grace period started (subscription issues pending)
    return await db.select().from(users).where(isNotNull(users.gracePeriodStartedAt));
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const result = await db.insert(users).values(insertUser).returning();
    return result[0];
  }

  async updateUser(id: string, updates: Partial<User>, tx?: any): Promise<User | undefined> {
    const client = tx || db;
    const result = await client.update(users).set(updates).where(eq(users.id, id)).returning();
    return result[0];
  }

  /**
   * Atomically claim a trial checkout slot for a user.
   * This prevents race conditions where concurrent requests could both claim trials.
   * 
   * The claim succeeds only if:
   * 1. trialRedeemed is false (no trial completed yet)
   * 2. trialCheckoutStartedAt is null OR older than 30 minutes (no pending checkout)
   * 
   * @returns true if trial was successfully claimed, false if already taken
   */
  async claimTrialCheckout(userId: string): Promise<boolean> {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

    // Atomic conditional update - only succeeds if conditions are met
    const result = await db.update(users)
      .set({
        trialCheckoutStartedAt: new Date(),
        updatedAt: new Date()
      })
      .where(
        and(
          eq(users.id, userId),
          or(
            eq(users.trialRedeemed, false),
            sql`${users.trialRedeemed} IS NULL`
          ),
          or(
            sql`${users.trialCheckoutStartedAt} IS NULL`,
            lt(users.trialCheckoutStartedAt, thirtyMinutesAgo)
          )
        )
      )
      .returning();

    return result.length > 0;
  }

  /**
   * Clear the pending trial checkout flag.
   * Called when a checkout session expires without completing.
   */
  async clearTrialCheckout(userId: string): Promise<void> {
    await db.update(users)
      .set({
        trialCheckoutStartedAt: null,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId));
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    // Handle OAuth users - email might be null or undefined
    const sanitizedData = {
      ...userData,
      email: userData.email || null,
    };

    const [user] = await db
      .insert(users)
      .values(sanitizedData)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          ...sanitizedData,
          updatedAt: new Date(),
        },
      })
      .returning();
    return user;
  }

  // Campaign operations
  async getCampaign(id: string): Promise<Campaign | undefined> {
    const result = await db.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
    return result[0];
  }

  async getCampaignsByUser(userId: string): Promise<Campaign[]> {
    return await db.select().from(campaigns).where(eq(campaigns.userId, userId)).orderBy(desc(campaigns.createdAt));
  }

  async getCampaignsByOwnedLinkedinAccountId(ownedLinkedinAccountId: string): Promise<Campaign[]> {
    return await db.select().from(campaigns).where(eq(campaigns.ownedLinkedinAccountId, ownedLinkedinAccountId));
  }

  async getCampaignsWithReactionCounts(userId: string): Promise<Array<Campaign & { reactionCount: number }>> {
    const result = await db.select({
      id: campaigns.id,
      userId: campaigns.userId,
      name: campaigns.name,
      ownedLinkedinAccountId: campaigns.ownedLinkedinAccountId,
      reactActorType: campaigns.reactActorType,
      reactAsActorUrn: campaigns.reactAsActorUrn,
      reactAsPageId: campaigns.reactAsPageId,
      reactionType: campaigns.reactionType,
      frequency: campaigns.frequency,
      filterId: campaigns.filterId,
      status: campaigns.status,
      accountSource: campaigns.accountSource,
      approvalStatus: campaigns.approvalStatus,
      approvalSubmittedAt: campaigns.approvalSubmittedAt,
      approvedAt: campaigns.approvedAt,
      approvedBy: campaigns.approvedBy,
      approvalNotes: campaigns.approvalNotes,
      virtualAccountId: campaigns.virtualAccountId,
      searchParams: campaigns.searchParams,
      feedId: campaigns.feedId,
      lastRunAt: campaigns.lastRunAt,
      nextRunAt: campaigns.nextRunAt,
      isProcessing: campaigns.isProcessing,
      createdAt: campaigns.createdAt,
      updatedAt: campaigns.updatedAt,
      reactionCount: sql<number>`COALESCE(COUNT(${reactionLogs.id}), 0)::int`
    })
      .from(campaigns)
      .leftJoin(reactionLogs, eq(campaigns.id, reactionLogs.campaignId))
      .where(eq(campaigns.userId, userId))
      .groupBy(campaigns.id)
      .orderBy(desc(campaigns.createdAt));

    return result;
  }

  async createCampaign(campaign: InsertCampaign): Promise<Campaign> {
    // CONSTRAINT: A campaign can have at most ONE account (owned OR virtual, never both)
    const hasOwned = !!campaign.ownedLinkedinAccountId;
    const hasVirtual = !!campaign.virtualAccountId;
    if (hasOwned && hasVirtual) {
      throw new Error("Campaign cannot have both ownedLinkedinAccountId and virtualAccountId");
    }

    // CONSTRAINT: Organization campaigns require a page
    if (campaign.reactActorType === 'organization' && !campaign.reactAsPageId) {
      throw new Error("Organization campaigns require a reactAsPageId");
    }

    const result = await db.insert(campaigns).values(campaign).returning();
    return result[0];
  }

  async updateCampaign(id: string, updates: Partial<Campaign>): Promise<Campaign | undefined> {
    const campaign = await this.getCampaign(id);
    if (!campaign) return undefined;

    // Compute the merged state to validate constraints
    const mergedOwnedLinkedinAccountId = updates.ownedLinkedinAccountId !== undefined ? updates.ownedLinkedinAccountId : campaign.ownedLinkedinAccountId;
    const mergedVirtualAccountId = updates.virtualAccountId !== undefined ? updates.virtualAccountId : campaign.virtualAccountId;
    const mergedReactActorType = updates.reactActorType !== undefined ? updates.reactActorType : campaign.reactActorType;
    const mergedReactAsPageId = updates.reactAsPageId !== undefined ? updates.reactAsPageId : campaign.reactAsPageId;

    // CONSTRAINT: A campaign can have at most ONE account (owned OR virtual, never both)
    // When updating one, automatically null out the other to maintain consistency
    if (updates.ownedLinkedinAccountId) {
      (updates as any).virtualAccountId = null;
    } else if (updates.virtualAccountId) {
      (updates as any).ownedLinkedinAccountId = null;
    }

    // After potential auto-nulling, re-verify state if either was provided
    const finalOwnedLinkedinAccountId = updates.ownedLinkedinAccountId !== undefined ? updates.ownedLinkedinAccountId : campaign.ownedLinkedinAccountId;
    const finalVirtualAccountId = updates.virtualAccountId !== undefined ? updates.virtualAccountId : campaign.virtualAccountId;
    
    if (finalOwnedLinkedinAccountId && finalVirtualAccountId) {
      console.warn(`[Storage UpdateCampaign] Campaign ${id} would have both account IDs. Forcing virtualAccountId to null.`);
      (updates as any).virtualAccountId = null;
    }

    // CONSTRAINT: Organization campaigns require a page
    if (mergedReactActorType === 'organization' && !mergedReactAsPageId) {
      throw new Error("Organization campaigns require a reactAsPageId");
    }

    // Protected fields that require admin approval for virtual_rented campaigns
    // Only virtual_rented campaigns require moderation - owned campaigns can update directly
    const PROTECTED_FIELDS = ['feedId', 'filterId', 'ownedLinkedinAccountId', 'virtualAccountId', 'reactActorType', 'reactAsActorUrn', 'reactionType', 'frequency', 'searchParams'];
    const isVirtualRented = campaign.accountSource === 'virtual_rented';
    const isActiveOrApproved = (campaign.status === 'active' || campaign.approvalStatus === 'approved');
    const shouldModerate = isVirtualRented && isActiveOrApproved;

    console.log(`[Storage UpdateCampaign] Campaign ${id}: accountSource=${campaign.accountSource}, status=${campaign.status}, approvalStatus=${campaign.approvalStatus}, shouldModerate=${shouldModerate}, isVirtualRented=${isVirtualRented}, isActiveOrApproved=${isActiveOrApproved}`);
    console.log(`[Storage UpdateCampaign] Incoming updates keys: ${Object.keys(updates).join(', ')}`);

    if (shouldModerate) {
      const pendingUpdates: any = {};
      let hasProtectedChanges = false;

      for (const field of PROTECTED_FIELDS) {
        if (updates[field as keyof Campaign] !== undefined && updates[field as keyof Campaign] !== campaign[field as keyof Campaign]) {
          pendingUpdates[
            field === 'feedId' ? 'pendingFeedId' :
            field === 'filterId' ? 'pendingFilterId' :
            field === 'ownedLinkedinAccountId' ? 'pendingOwnedLinkedinAccountId' :
            field === 'virtualAccountId' ? 'pendingVirtualAccountId' :
            field === 'reactActorType' ? 'pendingReactActorType' :
            field === 'reactAsActorUrn' ? 'pendingReactAsActorUrn' :
            field === 'reactionType' ? 'pendingReactionType' :
            field === 'frequency' ? 'pendingFrequency' :
            field === 'searchParams' ? 'pendingSearchParams' :
            `pending${field.charAt(0).toUpperCase()}${field.slice(1)}`
          ] = updates[field as keyof Campaign];
          hasProtectedChanges = true;
          delete (updates as any)[field];
        }
      }

      if (hasProtectedChanges) {
        console.log(`[Storage] Creating change request for virtual_rented campaign ${id} due to protected field changes: ${Object.keys(pendingUpdates).join(', ')}`);
        console.log(`[Storage] These fields are being DELETED from campaign update: ${Object.keys(updates).filter(k => PROTECTED_FIELDS.includes(k)).join(', ')}`);
        // Create or update change request
        const existingRequest = await this.getCampaignChangeRequestByCampaignId(id);
        if (existingRequest) {
          await this.updateCampaignChangeRequest(existingRequest.id, pendingUpdates);
        } else {
          await this.createCampaignChangeRequest({
            campaignId: id,
            ...pendingUpdates,
            status: 'pending'
          });
        }
      }
    }

    const result = await db.update(campaigns).set({ ...updates, updatedAt: new Date() }).where(eq(campaigns.id, id)).returning();
    return result[0];
  }

  // Feed operations
  async getFeed(id: string): Promise<Feed | undefined> {
    const result = await db.select().from(feeds).where(eq(feeds.id, id)).limit(1);
    return result[0];
  }

  async getFeedsByUser(userId: string): Promise<Feed[]> {
    return await db.select().from(feeds).where(eq(feeds.userId, userId)).orderBy(desc(feeds.createdAt));
  }

  async createFeed(feed: InsertFeed): Promise<Feed> {
    const result = await db.insert(feeds).values(feed as any).returning();
    return result[0];
  }

  async updateFeed(id: string, updates: Partial<Feed>): Promise<Feed | undefined> {
    const result = await db.update(feeds).set({ ...updates, updatedAt: new Date() }).where(eq(feeds.id, id)).returning();
    return result[0];
  }

  async deleteFeed(id: string): Promise<{ success: boolean; error?: string; affectedCampaigns?: string[] }> {
    // Check if any virtual_rented campaigns use this feed
    const affectedCampaigns = await this.getFeedUsageDetails(id, 100);
    const rentedCampaigns = affectedCampaigns.filter(c => c.accountSource === 'virtual_rented');
    
    if (rentedCampaigns.length > 0) {
      // Cannot delete feed if virtual_rented campaigns use it
      console.log(`[Feed Delete] Blocked deletion of feed ${id} - ${rentedCampaigns.length} virtual_rented campaigns use it`);
      return {
        success: false,
        error: `Cannot delete feed: ${rentedCampaigns.length} virtual account campaign(s) are using it. These campaigns require admin approval for feed changes.`,
        affectedCampaigns: rentedCampaigns.map(c => c.name)
      };
    }
    
    // For owned campaigns, clear feedId and proceed with deletion
    if (affectedCampaigns.length > 0) {
      console.log(`[Feed Delete] Clearing feedId for ${affectedCampaigns.length} owned campaigns using feed ${id}`);
      await db.update(campaigns).set({ feedId: null }).where(eq(campaigns.feedId, id));
    }
    
    const result = await db.delete(feeds).where(eq(feeds.id, id)).returning();
    return { success: result.length > 0 };
  }

  async getFeedUsageCount(feedId: string): Promise<number> {
    const result = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(campaigns)
      .where(eq(campaigns.feedId, feedId));
    return result[0]?.count || 0;
  }

  async getFeedUsageDetails(feedId: string, limit: number = 5): Promise<Array<{ id: string; name: string; status: string; accountSource: string }>> {
    const result = await db
      .select({
        id: campaigns.id,
        name: campaigns.name,
        status: campaigns.status,
        accountSource: campaigns.accountSource
      })
      .from(campaigns)
      .where(eq(campaigns.feedId, feedId))
      .limit(limit);
    return result as Array<{ id: string; name: string; status: string; accountSource: string }>;
  }

  async deleteCampaign(id: string): Promise<boolean> {
    const result = await db.delete(campaigns).where(eq(campaigns.id, id)).returning();
    return result.length > 0;
  }

  async getActiveCampaigns(): Promise<Campaign[]> {
    return await db.select().from(campaigns).where(eq(campaigns.status, 'active'));
  }

  // Webhook operations
  async getWebhookForCampaign(campaignId: string): Promise<Webhook | undefined> {
    const result = await db.select().from(webhooks).where(eq(webhooks.campaignId, campaignId)).limit(1);
    return result[0];
  }

  async upsertWebhookForCampaign(userId: string, campaignId: string | null, url: string): Promise<Webhook> {
    // If a webhook exists for the campaign (and user), update it; otherwise insert a new record
    if (campaignId) {
      const existing = await db.select().from(webhooks).where(and(eq(webhooks.campaignId, campaignId), eq(webhooks.userId, userId))).limit(1);
      if (existing[0]) {
        const updated = await db.update(webhooks).set({ url, updatedAt: new Date() }).where(eq(webhooks.id, existing[0].id)).returning();
        return updated[0];
      }
    }

    const inserted = await db.insert(webhooks).values({ userId, campaignId: campaignId || null, url }).returning();
    return inserted[0];
  }

  async deleteWebhook(id: string): Promise<boolean> {
    const result = await db.delete(webhooks).where(eq(webhooks.id, id)).returning();
    return result.length > 0;
  }

  async getWebhooksByUser(userId: string): Promise<Webhook[]> {
    return await db.select().from(webhooks).where(eq(webhooks.userId, userId)).orderBy(desc(webhooks.createdAt));
  }

  async getActiveCampaignsCount(userId: string): Promise<number> {
    const result = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(campaigns)
      .where(and(eq(campaigns.userId, userId), eq(campaigns.status, 'active')));
    return result[0]?.count || 0;
  }

  // LinkedIn Account operations
  // NOTE: The "ownedLinkedinAccounts" table stores BOTH owned accounts (user's own LinkedIn accounts)
  // AND rented accounts (virtual account assignments). The accountType field distinguishes them:
  // - 'owned': User's own LinkedIn account connected via Unipile
  // - 'rented': Virtual account from the pool assigned to the user
  async getOwnedLinkedinAccount(id: string): Promise<OwnedLinkedinAccount | undefined> {
    const result = await db.select().from(ownedLinkedinAccounts).where(eq(ownedLinkedinAccounts.id, id)).limit(1);
    return result[0];
  }

  // Returns BOTH owned accounts + assigned virtual accounts for a user
  async getAllownedLinkedinAccountsByUser(userId: string): Promise<OwnedLinkedinAccount[]> {
    const ownedAccounts = await db.select().from(ownedLinkedinAccounts).where(eq(ownedLinkedinAccounts.userId, userId)).orderBy(desc(ownedLinkedinAccounts.createdAt));

    // Also include assigned virtual accounts from the pool
    const virtualAccounts = await db.select().from(virtualAccountsPool)
      .where(eq(virtualAccountsPool.assignedUserId, userId))
      .orderBy(desc(virtualAccountsPool.createdAt));

    // Map virtual accounts to the OwnedLinkedinAccount format for frontend compatibility
    const synthesizedVirtual = virtualAccounts.map(va => ({
      id: va.id,
      userId: userId,
      accountType: 'rented' as const,
      maxUnits: 4, // Default for virtual
      usedUnits: 0,
      unipileAccountId: va.unipileAccountId,
      displayName: va.displayName,
      headline: va.notes?.substring(0, 100) || "Virtual Account",
      profileUrl: va.profileUrl,
      profileUrlNormalized: va.profileUrl ? va.profileUrl.toLowerCase() : null,
      personUrn: va.personUrn,
      // Map virtual account status to valid OwnedLinkedinAccount status
      status: va.status === 'assigned' ? 'active'
        : va.status === 'available' ? 'pending'
          : va.status === 'maintenance' ? 'pending'
            : va.status === 'error' ? 'error'
              : 'pending', // fallback
      isAssigned: true,
      requestId: null,
      targetCompanyPageUrl: null,
      targetPageUrn: null,
      setupStatus: 'completed',
      inboundFilteringEnabled: false,
      inboundFilteringKeywords: [],
      createdAt: va.createdAt,
      updatedAt: va.updatedAt
    } as OwnedLinkedinAccount));

    return [...ownedAccounts, ...synthesizedVirtual].sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async getOwnedLinkedinAccountByUnipileId(unipileAccountId: string): Promise<OwnedLinkedinAccount | undefined> {
    const result = await db.select().from(ownedLinkedinAccounts).where(eq(ownedLinkedinAccounts.unipileAccountId, unipileAccountId)).limit(1);
    return result[0];
  }

  async getOwnedLinkedinAccountByPersonUrn(personUrn: string): Promise<OwnedLinkedinAccount | undefined> {
    const result = await db.select().from(ownedLinkedinAccounts).where(eq(ownedLinkedinAccounts.personUrn, personUrn)).limit(1);
    return result[0];
  }

  async getOwnedLinkedinAccountByProfileUrl(profileUrl: string): Promise<OwnedLinkedinAccount | undefined> {
    const normalized = normalizeLinkedInUrl(profileUrl);
    const result = await db.select().from(ownedLinkedinAccounts).where(eq(ownedLinkedinAccounts.profileUrlNormalized, normalized)).limit(1);
    return result[0];
  }

  async createOwnedLinkedinAccount(account: InsertOwnedLinkedinAccount): Promise<OwnedLinkedinAccount> {
    // Normalize profile URL if provided
    const accountWithNormalizedUrl = account.profileUrl
      ? { ...account, profileUrlNormalized: normalizeLinkedInUrl(account.profileUrl) }
      : account;

    const result = await db.insert(ownedLinkedinAccounts).values(accountWithNormalizedUrl).returning();
    return result[0];
  }

  async updateOwnedLinkedinAccount(id: string, updates: Partial<OwnedLinkedinAccount>): Promise<OwnedLinkedinAccount | undefined> {
    // Re-normalize profile URL if it's being updated
    const updatesWithNormalizedUrl = updates.profileUrl
      ? { ...updates, profileUrlNormalized: normalizeLinkedInUrl(updates.profileUrl) }
      : updates;

    const result = await db.update(ownedLinkedinAccounts).set(updatesWithNormalizedUrl).where(eq(ownedLinkedinAccounts.id, id)).returning();
    return result[0];
  }

  async deleteOwnedLinkedinAccount(id: string): Promise<boolean> {
    // CASCADE: Clear ownedLinkedinAccountId on all campaigns using this account and pause them
    // This prevents orphaned references and stops campaigns that have no account
    await db.update(campaigns)
      .set({
        ownedLinkedinAccountId: null,
        status: 'paused',  // Pause campaigns that lose their account
        updatedAt: new Date()
      })
      .where(eq(campaigns.ownedLinkedinAccountId, id));

    // Get all page admin links associated with this account
    const pageLinks = await db.select().from(pageAdminLinks)
      .where(eq(pageAdminLinks.ownedLinkedinAccountId, id));

    // Delete the account
    const result = await db.delete(ownedLinkedinAccounts).where(eq(ownedLinkedinAccounts.id, id)).returning();
    
    // For each page that had a link with this account, check if it still has any verified admins
    for (const link of pageLinks) {
      const stillHasVerifiedAdmins = await this.hasVerifiedAdmin(link.pageId);
      if (!stillHasVerifiedAdmins) {
        // If no verified admins left, set page.isVerified to false
        await this.updateLinkedinPage(link.pageId, {
          isVerified: false,

        });
      }
    }

    // Delete the page admin links for this account
    await db.delete(pageAdminLinks)
      .where(eq(pageAdminLinks.ownedLinkedinAccountId, id));

    return result.length > 0;
  }

  async getAllownedLinkedinAccounts(): Promise<OwnedLinkedinAccount[]> {
    return await db.select().from(ownedLinkedinAccounts);
  }

  async getOwnedAccountsByType(userId: string, accountType: string): Promise<OwnedLinkedinAccount[]> {
    return await db.select().from(ownedLinkedinAccounts)
      .where(and(eq(ownedLinkedinAccounts.userId, userId), eq(ownedLinkedinAccounts.accountType, accountType)));
  }

  // Account Request operations
  async getAccountRequest(id: string): Promise<AccountRequest | undefined> {
    const result = await db.select().from(accountRequests).where(eq(accountRequests.id, id)).limit(1);
    return result[0];
  }

  async getAccountRequestsByUser(userId: string): Promise<AccountRequest[]> {
    return await db.select().from(accountRequests).where(eq(accountRequests.userId, userId)).orderBy(desc(accountRequests.createdAt));
  }

  async createAccountRequest(request: InsertAccountRequest): Promise<AccountRequest> {
    const result = await db.insert(accountRequests).values(request).returning();
    return result[0];
  }

  async updateAccountRequest(id: string, updates: Partial<AccountRequest>): Promise<AccountRequest | undefined> {
    const result = await db.update(accountRequests).set({ ...updates, updatedAt: new Date() }).where(eq(accountRequests.id, id)).returning();
    return result[0];
  }

  async getAllPendingRequests(): Promise<AccountRequest[]> {
    return await db.select().from(accountRequests).where(eq(accountRequests.status, "pending")).orderBy(desc(accountRequests.createdAt));
  }

  // Reaction Log operations
  async createReactionLog(log: InsertReactionLog): Promise<ReactionLog> {
    const result = await db.insert(reactionLogs).values(log).returning();
    return result[0];
  }

  async getReactionLogsByCampaign(campaignId: string, limit: number = 50): Promise<ReactionLog[]> {
    return await db.select().from(reactionLogs)
      .where(eq(reactionLogs.campaignId, campaignId))
      .orderBy(desc(reactionLogs.reactedAt))
      .limit(limit);
  }

  async getReactionLogsByUser(userId: string, limit: number = 100): Promise<ReactionLog[]> {
    return await db.select({
      id: reactionLogs.id,
      campaignId: reactionLogs.campaignId,
      linkedinPostId: reactionLogs.linkedinPostId,
      linkedinPostUrl: reactionLogs.linkedinPostUrl,
      reactionType: reactionLogs.reactionType,
      success: reactionLogs.success,
      errorMessage: reactionLogs.errorMessage,
      reactedAt: reactionLogs.reactedAt
    })
      .from(reactionLogs)
      .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
      .where(eq(campaigns.userId, userId))
      .orderBy(desc(reactionLogs.reactedAt))
      .limit(limit);
  }

  async getReactionStats(userId: string, days?: number): Promise<{ total: number; successful: number; failed: number }> {
    // Build date filter if days parameter provided
    let dateFilter = sql`1=1`;
    if (days && days > 0) {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      startDate.setHours(0, 0, 0, 0);
      dateFilter = sql`${reactionLogs.reactedAt} >= ${startDate}`;
    }

    const result = await db.select({
      total: sql<number>`count(*)::int`,
      successful: sql<number>`count(case when ${reactionLogs.success} = true then 1 end)::int`,
      failed: sql<number>`count(case when ${reactionLogs.success} = false then 1 end)::int`
    })
      .from(reactionLogs)
      .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
      .where(sql`${campaigns.userId} = ${userId} AND ${dateFilter}`);

    return result[0] || { total: 0, successful: 0, failed: 0 };
  }

  async getDailyReactionCount(userId: string, date?: Date): Promise<number> {
    const targetDate = date || new Date();
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);

    const result = await db.select({
      count: sql<number>`count(*)::int`
    })
      .from(reactionLogs)
      .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
      .where(sql`${campaigns.userId} = ${userId} AND ${reactionLogs.reactedAt} >= ${startDate} AND ${reactionLogs.reactedAt} <= ${endDate}`);

    return result[0]?.count || 0;
  }

  async getReactionChartData(userId: string, days: number = 30): Promise<Array<{ date: string; count: number }>> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days + 1);
    startDate.setHours(0, 0, 0, 0);

    const result = await db.select({
      date: sql<string>`DATE(${reactionLogs.reactedAt})::text`,
      count: sql<number>`count(*)::int`
    })
      .from(reactionLogs)
      .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
      .where(sql`${campaigns.userId} = ${userId} AND ${reactionLogs.reactedAt} >= ${startDate}`)
      .groupBy(sql`DATE(${reactionLogs.reactedAt})`)
      .orderBy(sql`DATE(${reactionLogs.reactedAt})`);

    const dataMap = new Map(result.map(r => [r.date, r.count]));

    const chartData: Array<{ date: string; count: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);
      const dateStr = date.toISOString().split('T')[0];
      chartData.push({
        date: dateStr,
        count: dataMap.get(dateStr) || 0
      });
    }

    return chartData;
  }

  async getReactionsByDay(userId: string, date: string): Promise<Array<{ hour: number; count: number; successful: number; failed: number }>> {
    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    const result = await db.select({
      hour: sql<number>`EXTRACT(HOUR FROM ${reactionLogs.reactedAt})::int`,
      count: sql<number>`count(*)::int`,
      successful: sql<number>`SUM(CASE WHEN ${reactionLogs.success} THEN 1 ELSE 0 END)::int`,
      failed: sql<number>`SUM(CASE WHEN NOT ${reactionLogs.success} THEN 1 ELSE 0 END)::int`
    })
      .from(reactionLogs)
      .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
      .where(sql`${campaigns.userId} = ${userId} AND ${reactionLogs.reactedAt} >= ${startDate} AND ${reactionLogs.reactedAt} <= ${endDate}`)
      .groupBy(sql`EXTRACT(HOUR FROM ${reactionLogs.reactedAt})`)
      .orderBy(sql`EXTRACT(HOUR FROM ${reactionLogs.reactedAt})`);

    // Fill in all 24 hours
    const dataMap = new Map(result.map(r => [r.hour, r]));
    const hourlyData: Array<{ hour: number; count: number; successful: number; failed: number }> = [];
    for (let h = 0; h < 24; h++) {
      const data = dataMap.get(h);
      hourlyData.push({
        hour: h,
        count: data?.count || 0,
        successful: data?.successful || 0,
        failed: data?.failed || 0
      });
    }
    return hourlyData;
  }

  async getReactionDetailsByDay(userId: string, date: string): Promise<Array<{ id: string; campaignName: string; postUrl: string | null; reactionType: string; success: boolean; errorMessage: string | null; reactedAt: Date }>> {
    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    const result = await db.select({
      id: reactionLogs.id,
      campaignName: campaigns.name,
      postUrl: reactionLogs.linkedinPostUrl,
      reactionType: reactionLogs.reactionType,
      success: reactionLogs.success,
      errorMessage: reactionLogs.errorMessage,
      reactedAt: reactionLogs.reactedAt
    })
      .from(reactionLogs)
      .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
      .where(sql`${campaigns.userId} = ${userId} AND ${reactionLogs.reactedAt} >= ${startDate} AND ${reactionLogs.reactedAt} <= ${endDate}`)
      .orderBy(desc(reactionLogs.reactedAt));

    return result;
  }

  /**
   * Check if a post was already reacted to by a campaign within a time window
   * Default: 24 hours to prevent duplicate reactions
   */
  async hasReactedToPost(campaignId: string, linkedinPostId: string, withinHours: number = 24): Promise<boolean> {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - withinHours);

    const result = await db.select({ count: sql<number>`count(*)::int` })
      .from(reactionLogs)
      .where(
        and(
          eq(reactionLogs.campaignId, campaignId),
          eq(reactionLogs.linkedinPostId, linkedinPostId),
          eq(reactionLogs.success, true),
          gte(reactionLogs.reactedAt, cutoffTime)
        )
      );

    return (result[0]?.count || 0) > 0;
  }

  /**
   * Check if a post was already reacted to by any campaign using the same LinkedIn account
   * Prevents duplicate reactions from same account even across different campaigns
   */
  async hasAccountReactedToPost(ownedLinkedinAccountId: string, linkedinPostId: string, withinHours: number = 24, reactAsActorUrn?: string | null): Promise<boolean> {
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - withinHours);

    // First, determine if this is a virtual account by checking if it exists in virtualAccountsPool
    const virtualAccount = await this.getVirtualAccount(ownedLinkedinAccountId);
    
    if (virtualAccount) {
      // For virtual accounts, check for duplicates by the specific actor (page/company) that's reacting
      const result = await db.select({ count: sql<number>`count(*)::int` })
        .from(reactionLogs)
        .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
        .where(
          and(
            eq(reactionLogs.linkedinPostId, linkedinPostId), // Same post
            eq(reactionLogs.success, true), // Successful reaction
            gte(reactionLogs.reactedAt, cutoffTime), // Within time window
            reactAsActorUrn ? eq(campaigns.reactAsActorUrn, reactAsActorUrn) : sql`1=1` // Same actor (page/company) that's reacting now, or always true if no actor URN
          )
        );

      return (result[0]?.count || 0) > 0;
    } else {
      // For owned accounts, check by ownedLinkedinAccountId
      const result = await db.select({ count: sql<number>`count(*)::int` })
        .from(reactionLogs)
        .innerJoin(campaigns, eq(reactionLogs.campaignId, campaigns.id))
        .where(
          and(
            eq(campaigns.ownedLinkedinAccountId, ownedLinkedinAccountId),
            eq(reactionLogs.linkedinPostId, linkedinPostId),
            eq(reactionLogs.success, true),
            gte(reactionLogs.reactedAt, cutoffTime)
          )
        );

      return (result[0]?.count || 0) > 0;
    }
  }

  // Subscription operations
  async getSubscription(id: string): Promise<Subscription | undefined> {
    const result = await db.select().from(subscriptions).where(eq(subscriptions.id, id)).limit(1);
    return result[0];
  }

  async getSubscriptionByUser(userId: string): Promise<Subscription | undefined> {
    const result = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
    return result[0];
  }

  async getAllSubscriptionsByUser(userId: string): Promise<Subscription[]> {
    return await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt));
  }

  async getActiveSubscriptionsByUser(userId: string): Promise<Subscription[]> {
    return await db.select().from(subscriptions)
      .where(sql`${subscriptions.userId} = ${userId} AND ${subscriptions.status} IN ('active', 'trialing')`)
      .orderBy(desc(subscriptions.createdAt));
  }

  async createSubscription(subscription: InsertSubscription, tx?: any): Promise<Subscription> {
    const client = tx || db;
    const result = await client.insert(subscriptions).values(subscription).returning();
    return result[0];
  }

  async updateSubscription(id: string, updates: Partial<Subscription>, tx?: any): Promise<Subscription | undefined> {
    const client = tx || db;
    const result = await client.update(subscriptions).set({ ...updates, updatedAt: new Date() }).where(eq(subscriptions.id, id)).returning();
    return result[0];
  }

  async getSubscriptionByGatewayId(gatewaySubscriptionId: string, tx?: any): Promise<Subscription | undefined> {
    const client = tx || db;
    const result = await client.select().from(subscriptions).where(eq(subscriptions.gatewaySubscriptionId, gatewaySubscriptionId)).limit(1);
    return result[0];
  }

  async deleteSubscription(id: string): Promise<boolean> {
    const result = await db.delete(subscriptions).where(eq(subscriptions.id, id)).returning();
    return result.length > 0;
  }

  // LinkedIn Page operations
  async getLinkedinPage(id: string): Promise<LinkedinPage | undefined> {
    const result = await db.select().from(linkedinPages).where(eq(linkedinPages.id, id)).limit(1);
    return result[0];
  }

  async getLinkedinPagesByUser(userId: string): Promise<LinkedinPage[]> {
    return await db.select().from(linkedinPages).where(eq(linkedinPages.userId, userId)).orderBy(desc(linkedinPages.createdAt));
  }

  async getAllLinkedinPages(): Promise<LinkedinPage[]> {
    return await db.select().from(linkedinPages);
  }

  async createLinkedinPage(page: InsertLinkedinPage): Promise<LinkedinPage> {
    // Ensure monitoring baseline is initialized so future title/headline changes
    // are detected and flagged for moderation even if no campaign exists yet.
    const toInsert = {
      ...page,
      monitoredTitle: page.monitoredTitle ?? page.pageName,
      monitoredHeadline: page.monitoredHeadline ?? page.pageName,
    } as InsertLinkedinPage & { monitoredTitle?: string; monitoredHeadline?: string };

    const result = await db.insert(linkedinPages).values(toInsert).returning();
    return result[0];
  }

  async updateLinkedinPage(id: string, updates: Partial<LinkedinPage>): Promise<LinkedinPage | undefined> {
    const page = await this.getLinkedinPage(id);
    if (!page) return undefined;

    let moderationStatus = updates.moderationStatus || page.moderationStatus;

    // Detect changes in fields we want to monitor
    const hasMonitoredChanges =
      (updates.pageName !== undefined && page.monitoredTitle && updates.pageName !== page.monitoredTitle) ||
      (updates.monitoredHeadline !== undefined && page.monitoredHeadline && updates.monitoredHeadline !== page.monitoredHeadline);

    if (hasMonitoredChanges && moderationStatus === 'approved') {
      moderationStatus = 'pending';
    }

    // Auto-initialize monitored fields on first update if not set
    if (!page.monitoredTitle && updates.pageName) {
      updates.monitoredTitle = updates.pageName;
    }

    const result = await db.update(linkedinPages).set({
      ...updates,
      moderationStatus,
      updatedAt: new Date()
    }).where(eq(linkedinPages.id, id)).returning();
    return result[0];
  }

  async approveLinkedinPageModeration(id: string): Promise<void> {
    const page = await this.getLinkedinPage(id);
    if (!page) return;

    await db.update(linkedinPages).set({
      monitoredTitle: page.pageName,
      monitoredHeadline: (page as any).monitoredHeadline, // If we had headline updates
      moderationStatus: 'approved',
      updatedAt: new Date()
    }).where(eq(linkedinPages.id, id));
  }

  async rejectLinkedinPageModeration(id: string): Promise<void> {
    await db.update(linkedinPages).set({
      moderationStatus: 'flagged',
      updatedAt: new Date()
    }).where(eq(linkedinPages.id, id));
  }

  async getPendingModerationPages(): Promise<LinkedinPage[]> {
    return await db.select().from(linkedinPages).where(eq(linkedinPages.moderationStatus, 'pending'));
  }

  async deleteLinkedinPage(id: string): Promise<boolean> {
    // Fetch page to check for linked accounts
    const page = await this.getLinkedinPage(id);

    // CASCADE: Clear reactAsPageId on all campaigns using this page and pause them
    // This prevents orphaned references and stops campaigns that can't react as the deleted page
    await db.update(campaigns)
      .set({
        reactAsPageId: null,
        reactActorType: 'profile',  // Reset to profile since page is gone
        status: 'paused',  // Pause campaigns that lose their page
        updatedAt: new Date()
      })
      .where(eq(campaigns.reactAsPageId, id));

    if (page?.pageUrn) {
      // Disconnect any virtual engines that are "targeted" to this page
      // Resetting them to 'none' ensures they show up as available for new setup
      await db.update(ownedLinkedinAccounts)
        .set({
          targetPageUrn: null,
          targetCompanyPageUrl: null,
          setupStatus: 'none'
        })
        .where(eq(ownedLinkedinAccounts.targetPageUrn, page.pageUrn));
    }

    const result = await db.delete(linkedinPages).where(eq(linkedinPages.id, id)).returning();
    return result.length > 0;
  }

  async getLinkedinPageByUrn(userId: string, pageUrn: string): Promise<LinkedinPage | undefined> {
    const result = await db.select().from(linkedinPages)
      .where(and(eq(linkedinPages.userId, userId), eq(linkedinPages.pageUrn, pageUrn)))
      .limit(1);
    return result[0];
  }

  async getVerifiedPagesForCampaigns(userId: string): Promise<LinkedinPage[]> {
    return await db.select().from(linkedinPages)
      .where(and(eq(linkedinPages.userId, userId), eq(linkedinPages.isVerified, true)))
      .orderBy(desc(linkedinPages.createdAt));
  }

  // Page Admin Link operations
  async getPageAdminLink(id: string): Promise<PageAdminLink | undefined> {
    const result = await db.select().from(pageAdminLinks).where(eq(pageAdminLinks.id, id)).limit(1);
    return result[0];
  }

  async getPageAdminLinksByPage(pageId: string): Promise<PageAdminLink[]> {
    return await db.select().from(pageAdminLinks)
      .where(eq(pageAdminLinks.pageId, pageId))
      .orderBy(desc(pageAdminLinks.createdAt));
  }

  async getPageAdminLinksByOwnedLinkedinAccount(ownedLinkedinAccountId: string): Promise<PageAdminLink[]> {
    return await db.select().from(pageAdminLinks)
      .where(eq(pageAdminLinks.ownedLinkedinAccountId, ownedLinkedinAccountId))
      .orderBy(desc(pageAdminLinks.createdAt));
  }

  async getPageAdminLinksByVirtualAccount(virtualAccountId: string): Promise<PageAdminLink[]> {
    return await db.select().from(pageAdminLinks)
      .where(eq(pageAdminLinks.virtualAccountId, virtualAccountId))
      .orderBy(desc(pageAdminLinks.createdAt));
  }

  async getPageAdminLinkByPageAndAccount(pageId: string, ownedLinkedinAccountId?: string, virtualAccountId?: string): Promise<PageAdminLink | undefined> {
    if (ownedLinkedinAccountId) {
      const result = await db.select().from(pageAdminLinks)
        .where(and(eq(pageAdminLinks.pageId, pageId), eq(pageAdminLinks.ownedLinkedinAccountId, ownedLinkedinAccountId)))
        .limit(1);
      return result[0];
    } else if (virtualAccountId) {
      const result = await db.select().from(pageAdminLinks)
        .where(and(eq(pageAdminLinks.pageId, pageId), eq(pageAdminLinks.virtualAccountId, virtualAccountId)))
        .limit(1);
      return result[0];
    }
    return undefined;
  }

  async createPageAdminLink(link: InsertPageAdminLink): Promise<PageAdminLink> {
    // CONSTRAINT: Exactly one of ownedLinkedinAccountId OR virtualAccountId must be set
    const hasOwned = !!link.ownedLinkedinAccountId;
    const hasVirtual = !!link.virtualAccountId;
    if (hasOwned && hasVirtual) {
      throw new Error("PageAdminLink cannot have both ownedLinkedinAccountId and virtualAccountId");
    }
    if (!hasOwned && !hasVirtual) {
      throw new Error("PageAdminLink must have either ownedLinkedinAccountId or virtualAccountId");
    }

    const result = await db.insert(pageAdminLinks).values(link).returning();
    return result[0];
  }

  async updatePageAdminLink(id: string, updates: Partial<PageAdminLink>): Promise<PageAdminLink | undefined> {
    // Get current link to validate merged state
    const currentLink = await this.getPageAdminLink(id);
    if (!currentLink) return undefined;

    // Compute merged state
    const mergedOwnedLinkedinAccountId = updates.ownedLinkedinAccountId !== undefined ? updates.ownedLinkedinAccountId : currentLink.ownedLinkedinAccountId;
    const mergedVirtualAccountId = updates.virtualAccountId !== undefined ? updates.virtualAccountId : currentLink.virtualAccountId;

    // CONSTRAINT: Exactly one of ownedLinkedinAccountId OR virtualAccountId must be set
    const hasOwned = !!mergedOwnedLinkedinAccountId;
    const hasVirtual = !!mergedVirtualAccountId;
    if (hasOwned && hasVirtual) {
      throw new Error("PageAdminLink cannot have both ownedLinkedinAccountId and virtualAccountId");
    }
    if (!hasOwned && !hasVirtual) {
      throw new Error("PageAdminLink must have either ownedLinkedinAccountId or virtualAccountId");
    }

    const result = await db.update(pageAdminLinks)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(pageAdminLinks.id, id))
      .returning();
    return result[0];
  }

  async deletePageAdminLink(id: string): Promise<boolean> {
    const result = await db.delete(pageAdminLinks).where(eq(pageAdminLinks.id, id)).returning();
    return result.length > 0;
  }

  async getVerifiedAdminAccountForPage(pageId: string): Promise<{ account: OwnedLinkedinAccount | null; virtualAccount: VirtualAccountPool | null; link: PageAdminLink | null }> {
    const links = await this.getPageAdminLinksByPage(pageId);

    for (const link of links) {
      if (!link.adminVerified) continue;

      if (link.ownedLinkedinAccountId) {
        const account = await this.getOwnedLinkedinAccount(link.ownedLinkedinAccountId);
        if (account && account.unipileAccountId) {
          return { account, virtualAccount: null, link };
        }
      }

      if (link.virtualAccountId) {
        const virtualAccount = await this.getVirtualAccount(link.virtualAccountId);
        if (virtualAccount && virtualAccount.unipileAccountId) {
          return { account: null, virtualAccount, link };
        }
      }
    }

    return { account: null, virtualAccount: null, link: null };
  }

  /**
   * Centralized function to set admin verification on a page.
   * This creates/updates the pageAdminLink and updates the page's isVerified status.
   * This is the ONLY function that should be used to verify admin status.
   * 
   * @param pageId - The LinkedIn page ID
   * @param ownedLinkedinAccountId - The owned account ID (mutually exclusive with virtualAccountId)
   * @param virtualAccountId - The virtual account ID (mutually exclusive with ownedLinkedinAccountId)
   * @param role - The admin role (e.g., 'content_admin', 'super_admin')
   * @param followStatus - The follow status (e.g., 'following', 'not_following')
   * @returns The created/updated PageAdminLink
   */
  async setPageAdminVerified(
    pageId: string,
    ownedLinkedinAccountId: string | null,
    virtualAccountId: string | null,
    role: string = 'content_admin',
    followStatus: string = 'following'
  ): Promise<PageAdminLink> {
    // Validate: exactly one account type must be provided
    if ((!ownedLinkedinAccountId && !virtualAccountId) || (ownedLinkedinAccountId && virtualAccountId)) {
      throw new Error("Exactly one of ownedLinkedinAccountId or virtualAccountId must be provided");
    }

    // Check for existing link
    const existingLink = await this.getPageAdminLinkByPageAndAccount(
      pageId,
      ownedLinkedinAccountId || undefined,
      virtualAccountId || undefined
    );

    let link: PageAdminLink;

    if (existingLink) {
      // Update existing link
      const updated = await this.updatePageAdminLink(existingLink.id, {
        adminVerified: true,
        adminVerifiedAt: new Date(),
        role: role,
        followStatus: followStatus,
      });
      if (!updated) {
        throw new Error("Failed to update page admin link");
      }
      link = updated;
    } else {
      // Create new link
      link = await this.createPageAdminLink({
        pageId,
        ownedLinkedinAccountId: ownedLinkedinAccountId || null,
        virtualAccountId: virtualAccountId || null,
        isVirtual: !!virtualAccountId,
        role: role,
        followStatus: followStatus,
        adminVerified: true,
        adminVerifiedAt: new Date(),
      });
    }

    // Update page isVerified status
    await this.updateLinkedinPage(pageId, {
      isVerified: true,
    });

    // Update account's setupStatus if applicable
    if (ownedLinkedinAccountId) {
      const account = await this.getOwnedLinkedinAccount(ownedLinkedinAccountId);
      if (account && account.setupStatus !== 'completed') {
        await this.updateOwnedLinkedinAccount(ownedLinkedinAccountId, { setupStatus: 'completed' });
      }
    }

    return link;
  }

  /**
   * Checks if a page has at least one verified admin account.
   * @param pageId - The LinkedIn page ID
   * @returns true if the page has a verified admin
   */
  async hasVerifiedAdmin(pageId: string): Promise<boolean> {
    const { link } = await this.getVerifiedAdminAccountForPage(pageId);
    return link !== null;
  }

  // Filter operations
  async getFilter(id: string): Promise<Filter | undefined> {
    const result = await db.select().from(filters).where(eq(filters.id, id)).limit(1);
    return result[0];
  }

  async getFiltersByUser(userId: string): Promise<Filter[]> {
    return await db.select().from(filters).where(eq(filters.userId, userId)).orderBy(desc(filters.createdAt));
  }

  async createFilter(filter: InsertFilter): Promise<Filter> {
    const result = await db.insert(filters).values(filter as any).returning();
    return result[0];
  }

  async updateFilter(id: string, updates: Partial<Filter>): Promise<Filter | undefined> {
    const result = await db.update(filters).set({ ...updates, updatedAt: new Date() }).where(eq(filters.id, id)).returning();
    return result[0];
  }

  async deleteFilter(id: string): Promise<boolean> {
    // CASCADE: Clear filterId on all campaigns using this filter
    // TODO: We need to pause the campaings in filter is deleted
    await db.update(campaigns)
      .set({ filterId: null, updatedAt: new Date() })
      .where(eq(campaigns.filterId, id));

    const result = await db.delete(filters).where(eq(filters.id, id)).returning();
    return result.length > 0;
  }

  async getFilterUsageCount(filterId: string): Promise<number> {
    const result = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(campaigns)
      .where(eq(campaigns.filterId, filterId));
    return result[0]?.count || 0;
  }

  async getFilterUsageDetails(filterId: string, limit: number = 5): Promise<Array<{ id: string; name: string; status: string; accountSource: string }>> {
    const result = await db
      .select({
        id: campaigns.id,
        name: campaigns.name,
        status: campaigns.status,
        accountSource: campaigns.accountSource
      })
      .from(campaigns)
      .where(eq(campaigns.filterId, filterId))
      .limit(limit);
    return result as Array<{ id: string; name: string; status: string; accountSource: string }>;
  }

  // Usage counting for subscription limits
  async getCampaignCountByUser(userId: string): Promise<number> {
    const result = await db.select({
      count: sql<number>`count(*)::int`
    })
      .from(campaigns)
      .where(eq(campaigns.userId, userId));

    return result[0]?.count || 0;
  }

  async getOwnedAccountCountByUser(userId: string): Promise<number> {
    const result = await db.select({
      count: sql<number>`count(*)::int`
    })
      .from(ownedLinkedinAccounts)
      .where(and(
        eq(ownedLinkedinAccounts.userId, userId),
        eq(ownedLinkedinAccounts.accountType, 'owned')
      ));

    return result[0]?.count || 0;
  }

  async getRentedAccountCountByUser(userId: string): Promise<number> {
    const result = await db.select({
      count: sql<number>`count(*)::int`
    })
      .from(ownedLinkedinAccounts)
      .where(and(
        eq(ownedLinkedinAccounts.userId, userId),
        eq(ownedLinkedinAccounts.accountType, 'rented')
      ));

    return result[0]?.count || 0;
  }

  // Recalculate and persist OWNED account usage based on active campaigns
  async recalcOwnedAccountUsage(accountId: string): Promise<{ usedUnits: number; totalUnits: number }> {
    const account = await db.select()
      .from(ownedLinkedinAccounts)
      .where(eq(ownedLinkedinAccounts.id, accountId))
      .limit(1);

    const totalUnits = account[0]?.maxUnits ?? ACCOUNT_CAPACITY_UNITS;

    const activeCampaigns = await db.select({ frequency: campaigns.frequency })
      .from(campaigns)
      .where(and(eq(campaigns.ownedLinkedinAccountId, accountId), eq(campaigns.status, 'active')));

    const usedUnits = activeCampaigns.reduce((total, campaign) => total + getUnitsForFrequency(campaign.frequency), 0);

    await db.update(ownedLinkedinAccounts)
      .set({ usedUnits })
      .where(eq(ownedLinkedinAccounts.id, accountId));

    return { usedUnits, totalUnits };
  }

  // Recalculate and persist VIRTUAL account usage based on active campaigns
  async recalcVirtualAccountUsage(virtualAccountId: string): Promise<{ usedUnits: number; totalUnits: number }> {
    const account = await db.select()
      .from(virtualAccountsPool)
      .where(eq(virtualAccountsPool.id, virtualAccountId))
      .limit(1);

    const totalUnits = account[0]?.maxUnits ?? ACCOUNT_CAPACITY_UNITS;

    const activeCampaigns = await db.select({ frequency: campaigns.frequency })
      .from(campaigns)
      .where(and(eq(campaigns.virtualAccountId, virtualAccountId), eq(campaigns.status, 'active')));

    const usedUnits = activeCampaigns.reduce((total, campaign) => total + getUnitsForFrequency(campaign.frequency), 0);

    await db.update(virtualAccountsPool)
      .set({ usedUnits, updatedAt: new Date() })
      .where(eq(virtualAccountsPool.id, virtualAccountId));

    return { usedUnits, totalUnits };
  }

  // Capacity checking for OWNED accounts (unit-based) using persisted usage
  async checkOwnedAccountCapacity(accountId: string, requiredUnits: number, excludeCampaignId?: string): Promise<{ available: boolean; usedUnits: number; totalUnits: number }> {
    const account = await db.select()
      .from(ownedLinkedinAccounts)
      .where(eq(ownedLinkedinAccounts.id, accountId))
      .limit(1);

    const totalUnits = account[0]?.maxUnits ?? ACCOUNT_CAPACITY_UNITS;
    let usedUnits = account[0]?.usedUnits ?? 0;

    if (excludeCampaignId) {
      const campaign = await db.select({ frequency: campaigns.frequency, status: campaigns.status })
        .from(campaigns)
        .where(eq(campaigns.id, excludeCampaignId))
        .limit(1);
      if (campaign[0] && campaign[0].status === 'active') {
        usedUnits = Math.max(0, usedUnits - getUnitsForFrequency(campaign[0].frequency));
      }
    }

    const available = (usedUnits + requiredUnits) <= totalUnits;
    return { available, usedUnits, totalUnits };
  }

  // Capacity checking for VIRTUAL accounts (unit-based) using persisted usage
  async checkVirtualAccountCapacity(virtualAccountId: string, requiredUnits: number, excludeCampaignId?: string): Promise<{ available: boolean; usedUnits: number; totalUnits: number }> {
    const account = await db.select()
      .from(virtualAccountsPool)
      .where(eq(virtualAccountsPool.id, virtualAccountId))
      .limit(1);

    const totalUnits = account[0]?.maxUnits ?? ACCOUNT_CAPACITY_UNITS;
    let usedUnits = account[0]?.usedUnits ?? 0;

    if (excludeCampaignId) {
      const campaign = await db.select({ frequency: campaigns.frequency, status: campaigns.status })
        .from(campaigns)
        .where(eq(campaigns.id, excludeCampaignId))
        .limit(1);
      if (campaign[0] && campaign[0].status === 'active') {
        usedUnits = Math.max(0, usedUnits - getUnitsForFrequency(campaign[0].frequency));
      }
    }

    const available = (usedUnits + requiredUnits) <= totalUnits;
    return { available, usedUnits, totalUnits };
  }

  // Campaign Change Request operations
  async createCampaignChangeRequest(request: InsertCampaignChangeRequest): Promise<CampaignChangeRequest> {
    const result = await db.insert(campaignChangeRequests).values(request).returning();
    return result[0];
  }

  async getCampaignChangeRequestsByCampaign(campaignId: string): Promise<CampaignChangeRequest[]> {
    return await db.select()
      .from(campaignChangeRequests)
      .where(eq(campaignChangeRequests.campaignId, campaignId))
      .orderBy(desc(campaignChangeRequests.createdAt));
  }

  async getCampaignChangeRequestByCampaignId(campaignId: string): Promise<CampaignChangeRequest | undefined> {
    const result = await db.select()
      .from(campaignChangeRequests)
      .where(and(
        eq(campaignChangeRequests.campaignId, campaignId),
        eq(campaignChangeRequests.status, "pending")
      ))
      .limit(1);
    return result[0];
  }

  async getCampaignChangeRequest(id: string): Promise<CampaignChangeRequest | undefined> {
    const result = await db.select()
      .from(campaignChangeRequests)
      .where(eq(campaignChangeRequests.id, id))
      .limit(1);
    return result[0];
  }

  // DEBUG: Get ALL campaign change requests regardless of status
  async getAllCampaignChangeRequestsDebug(): Promise<CampaignChangeRequest[]> {
    return await db.select()
      .from(campaignChangeRequests)
      .orderBy(desc(campaignChangeRequests.createdAt));
  }

  async updateCampaignChangeRequest(id: string, updates: Partial<CampaignChangeRequest>): Promise<CampaignChangeRequest | undefined> {
    const result = await db.update(campaignChangeRequests)
      .set(updates)
      .where(eq(campaignChangeRequests.id, id))
      .returning();
    return result[0];
  }

  // Rented Account Request operations
  async createRentedAccountRequest(request: InsertRentedAccountRequest): Promise<RentedAccountRequest> {
    const result = await db.insert(rentedAccountRequests).values(request).returning();
    return result[0];
  }

  async getRentedAccountRequestsByUser(userId: string): Promise<RentedAccountRequest[]> {
    return await db.select()
      .from(rentedAccountRequests)
      .where(eq(rentedAccountRequests.userId, userId))
      .orderBy(desc(rentedAccountRequests.createdAt));
  }

  async getRentedAccountRequestsByCampaign(campaignId: string): Promise<RentedAccountRequest[]> {
    return await db.select()
      .from(rentedAccountRequests)
      .where(eq(rentedAccountRequests.campaignId, campaignId))
      .orderBy(desc(rentedAccountRequests.createdAt));
  }

  async getRentedAccountRequest(id: string): Promise<RentedAccountRequest | undefined> {
    const result = await db.select()
      .from(rentedAccountRequests)
      .where(eq(rentedAccountRequests.id, id))
      .limit(1);
    return result[0];
  }

  async updateRentedAccountRequest(id: string, updates: Partial<RentedAccountRequest>): Promise<RentedAccountRequest | undefined> {
    const result = await db.update(rentedAccountRequests)
      .set(updates)
      .where(eq(rentedAccountRequests.id, id))
      .returning();
    return result[0];
  }

  async getPendingRentedAccountRequestForCampaign(userId: string, campaignId: string): Promise<RentedAccountRequest | undefined> {
    // Check for both pending AND approved requests to prevent duplicates
    const result = await db.select()
      .from(rentedAccountRequests)
      .where(
        and(
          eq(rentedAccountRequests.userId, userId),
          eq(rentedAccountRequests.campaignId, campaignId),
          or(
            eq(rentedAccountRequests.status, 'pending'),
            eq(rentedAccountRequests.status, 'completed')
          )
        )
      )
      .limit(1);
    return result[0];
  }

  // Admin operations
  async getAdminStats(): Promise<{ totalOwnedAccounts: number; totalRentedAccounts: number }> {
    const ownedCount = await db.select({ count: sql<number>`count(*)` })
      .from(ownedLinkedinAccounts)
      .where(eq(ownedLinkedinAccounts.accountType, 'owned'));

    const rentedCount = await db.select({ count: sql<number>`count(*)` })
      .from(ownedLinkedinAccounts)
      .where(eq(ownedLinkedinAccounts.accountType, 'rented'));

    return {
      totalOwnedAccounts: Number(ownedCount[0]?.count || 0),
      totalRentedAccounts: Number(rentedCount[0]?.count || 0)
    };
  }

  async getAllRentedAccountsInPool(): Promise<OwnedLinkedinAccount[]> {
    return await db.select()
      .from(ownedLinkedinAccounts)
      .where(eq(ownedLinkedinAccounts.accountType, 'rented'))
      .orderBy(desc(ownedLinkedinAccounts.createdAt));
  }

  async getAllPendingRentedAccountRequests(): Promise<Array<RentedAccountRequest & { user?: User; campaign?: Campaign & { filter?: Filter; feed?: Feed }; page?: LinkedinPage; feed?: Feed; filter?: Filter }>> {
    const requests = await db.select()
      .from(rentedAccountRequests)
      .where(eq(rentedAccountRequests.status, 'pending'))
      .orderBy(desc(rentedAccountRequests.createdAt));

    // Enrich with user, campaign, filter, feed, and page data for admin context
    const enrichedRequests = await Promise.all(
      requests.map(async (request) => {
        const user = await this.getUser(request.userId);
        let campaign: (Campaign & { filter?: Filter; feed?: Feed }) | undefined;
        let page: LinkedinPage | undefined;
        let feed: Feed | undefined;
        let filter: Filter | undefined;

        // Get feed directly from request if specified
        if (request.feedId) {
          feed = await this.getFeed(request.feedId);
        }

        // Get filter directly from request if specified
        if (request.filterId) {
          filter = await this.getFilter(request.filterId);
        }

        // Get page directly from request if specified
        if (request.linkedinPageId) {
          page = await this.getLinkedinPage(request.linkedinPageId);
        }

        if (request.campaignId) {
          const campaignData = await this.getCampaign(request.campaignId);
          if (campaignData) {
            // Get filter if campaign has one (and not already fetched from request)
            let campaignFilter: Filter | undefined;
            if (campaignData.filterId && !filter) {
              campaignFilter = await this.getFilter(campaignData.filterId);
            }

            // Get feed if campaign has one (and not already fetched from request)
            let campaignFeed: Feed | undefined;
            if (campaignData.feedId && !feed) {
              campaignFeed = await this.getFeed(campaignData.feedId);
            }

            campaign = { ...campaignData, filter: campaignFilter || filter, feed: campaignFeed || feed };

            // Get page info if campaign is for organization (and not already fetched from request)
            if (campaignData.reactAsPageId && !page) {
              page = await this.getLinkedinPage(campaignData.reactAsPageId);
            }
          }
        }

        return { ...request, user, campaign, page, feed, filter };
      })
    );

    return enrichedRequests;
  }

  async getAllPendingCampaignChangeRequests(): Promise<Array<CampaignChangeRequest & {
    campaign?: Campaign & { user?: User; feed?: Feed; filter?: Filter };
    pendingFeed?: Feed;
    pendingFilter?: Filter;
    pendingOwnedLinkedinAccount?: OwnedLinkedinAccount;
  }>> {
    // Get all campaign change requests that are NOT approved/rejected (including NULL status)
    const changeRequests = await db.select()
      .from(campaignChangeRequests)
      .where(or(
        eq(campaignChangeRequests.status, 'pending'),
        isNull(campaignChangeRequests.status)
      ))
      .orderBy(desc(campaignChangeRequests.createdAt));

    // Enrich with campaign and associated data
    const enrichedRequests = await Promise.all(
      changeRequests.map(async (request) => {
        const campaign = await this.getCampaign(request.campaignId);
        let enriched: any = { ...request };

        if (campaign) {
          const user = await this.getUser(campaign.userId);
          const feed = campaign.feedId ? await this.getFeed(campaign.feedId) : undefined;
          const filter = campaign.filterId ? await this.getFilter(campaign.filterId) : undefined;
          enriched.campaign = { ...campaign, user, feed, filter };
        }

        if ((request as any).pendingFeedId) {
          enriched.pendingFeed = await this.getFeed((request as any).pendingFeedId);
        }

        if (request.pendingFilterId) {
          enriched.pendingFilter = await this.getFilter(request.pendingFilterId);
        }

        if (request.pendingOwnedLinkedinAccountId) {
          enriched.pendingOwnedLinkedinAccount = await this.getOwnedLinkedinAccount(request.pendingOwnedLinkedinAccountId);
        }

        return enriched;
      })
    );

    return enrichedRequests;
  }
  async approveRentedAccountRequest(requestId: string, adminUserId: string, virtualAccountId: string): Promise<{ virtualAccount: VirtualAccountPool; request: RentedAccountRequest; campaign?: Campaign }> {
    return await db.transaction(async (tx) => {
      // Lock the request row to prevent concurrent approvals
      const [request] = await tx.select()
        .from(rentedAccountRequests)
        .where(eq(rentedAccountRequests.id, requestId))
        .for('update')
        .limit(1);

      if (!request) throw new Error('Request not found');
      if (request.status !== 'pending') throw new Error('Request is not in pending status');

      // Lock and validate the virtual account
      const [virtualAccount] = await tx.select()
        .from(virtualAccountsPool)
        .where(eq(virtualAccountsPool.id, virtualAccountId))
        .for('update')
        .limit(1);

      if (!virtualAccount) throw new Error('Virtual account not found');

      if (virtualAccount.status !== 'available' && virtualAccount.status !== 'assigned') {
        throw new Error('Virtual account is no longer available');
      }

      if (virtualAccount.status === 'assigned' && virtualAccount.assignedUserId && virtualAccount.assignedUserId !== request.userId) {
        throw new Error('Virtual account is assigned to a different user');
      }

      // Validate requester entitlements (use subscriptions within the transaction)
      const userSubscriptions = await tx.select().from(subscriptions).where(eq(subscriptions.userId, request.userId));
      const subscriptionItems = userSubscriptions.map(sub => ({
        plan: (sub as any).plan,
        quantity: (sub as any).quantity || 1,
        status: (sub as any).status,
        isTrialSubscription: (sub as any).isTrialSubscription || false,
      }));

      const agg = aggregateEntitlements(subscriptionItems);

      // Allow admin users to bypass entitlement checks
      const [requestUser] = await tx.select().from(users).where(eq(users.id, request.userId)).limit(1);
      const isRequestUserAdmin = !!requestUser?.isAdmin;

      if (!isRequestUserAdmin) {
        if (!agg.isActive) throw new Error('User no longer has an active subscription');
        if (!agg.canRequestRentedAccounts) throw new Error('User subscription does not allow rented accounts');
      }

      // Counts for limits
      const rentedCountResult = await tx.select({ count: sql<number>`count(*)` }).from(ownedLinkedinAccounts).where(and(eq(ownedLinkedinAccounts.userId, request.userId), eq(ownedLinkedinAccounts.accountType, 'rented')));
      const rentedAccountCount = Number(rentedCountResult[0]?.count || 0);
      const hasUnlimitedRented = isRequestUserAdmin || agg.maxRentedAccounts === -1;
      if (!hasUnlimitedRented && rentedAccountCount >= agg.maxRentedAccounts) throw new Error('User has reached their rented account limit');

      const ownedCountResult = await tx.select({ count: sql<number>`count(*)` }).from(ownedLinkedinAccounts).where(and(eq(ownedLinkedinAccounts.userId, request.userId), eq(ownedLinkedinAccounts.accountType, 'owned')));
      const ownedAccountCount = Number(ownedCountResult[0]?.count || 0);
      const totalAccountsUsed = ownedAccountCount + rentedAccountCount;
      const totalAccountSlots = agg.personalSlots + agg.companySlots + agg.onetimeSlots;
      const hasUnlimitedSlots = isRequestUserAdmin || totalAccountSlots === -1;
      if (!hasUnlimitedSlots && totalAccountsUsed >= totalAccountSlots) throw new Error('User has reached their total account limit');

      // If campaign attached, check capacity
      let updatedCampaign: Campaign | undefined;
      if (request.campaignId) {
        const campaignRow = (await tx.select().from(campaigns).where(eq(campaigns.id, request.campaignId)).limit(1))[0];
        const requiredUnits = campaignRow?.frequency === 15 ? 4 : campaignRow?.frequency === 30 ? 2 : 1;
        const capacityCheck = await this.checkVirtualAccountCapacity(virtualAccountId, requiredUnits);
        if (!capacityCheck.available) {
          throw new Error(`Account capacity exceeded (${capacityCheck.usedUnits}/${capacityCheck.totalUnits})`);
        }
      }

      // Assign virtual account and update pool
      const [updatedVirtualAccount] = await tx.update(virtualAccountsPool)
        .set({
          status: 'assigned',
          assignedUserId: request.userId,
          assignedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(virtualAccountsPool.id, virtualAccountId))
        .returning();

      // Update campaign if present
      if (request.campaignId) {
        // Determine if page already verified with this virtual account
        let existingVerifiedLinks: any[] = [];
        if (request.linkedinPageId) {
          existingVerifiedLinks = await tx.select()
            .from(pageAdminLinks)
            .where(and(
              eq(pageAdminLinks.pageId, request.linkedinPageId),
              eq(pageAdminLinks.virtualAccountId, virtualAccountId),
              eq(pageAdminLinks.adminVerified, true)
            ))
            .limit(1);
        }

        // Use 'paused' status when page verification is pending - UI will show 'Page Setup Required'
        // IMPORTANT: Always set approvalStatus to 'approved' since admin clicked approve
        let campaignStatus = 'paused';
        const campaignUpdate: any = {
          virtualAccountId: virtualAccountId,
          status: campaignStatus,
          approvalStatus: 'approved',  // Always mark as approved by admin
          approvedBy: adminUserId,
          approvedAt: new Date(),
          updatedAt: new Date(),
        };

        // If page is already verified, also set status to active
        if (existingVerifiedLinks.length > 0) {
          campaignUpdate.status = 'active';
        }

        const [updated] = await tx.update(campaigns)
          .set(campaignUpdate)
          .where(eq(campaigns.id, request.campaignId))
          .returning();
        updatedCampaign = updated;
      }

      // Ensure page admin link exists
      if (request.linkedinPageId) {
        const existingLink = await tx.select()
          .from(pageAdminLinks)
          .where(and(
            eq(pageAdminLinks.pageId, request.linkedinPageId),
            eq(pageAdminLinks.virtualAccountId, virtualAccountId)
          ))
          .limit(1);

        if (existingLink.length === 0) {
          await tx.insert(pageAdminLinks).values({
            virtualAccountId: virtualAccountId,
            pageId: request.linkedinPageId,
            isVirtual: true,
            adminVerified: false,
          });
        }
      }

      // Update any ownedLinkedinAccounts that reference this unipileAccountId (mark as assigned)
      if (virtualAccount.unipileAccountId) {
        await tx.update(ownedLinkedinAccounts)
          .set({ isAssigned: true, userId: request.userId })
          .where(eq(ownedLinkedinAccounts.unipileAccountId, virtualAccount.unipileAccountId));
      }

      // Mark the request approved
      const [updatedRequest] = await tx.update(rentedAccountRequests)
        .set({ status: 'completed', updatedAt: new Date() })
        .where(eq(rentedAccountRequests.id, requestId))
        .returning();

      return { virtualAccount: updatedVirtualAccount, request: updatedRequest, campaign: updatedCampaign };
    });
  }

  async rejectRentedAccountRequest(requestId: string, adminUserId: string, reason?: string): Promise<RentedAccountRequest | undefined> {
    return await db.transaction(async (tx) => {
      const [request] = await tx.select().from(rentedAccountRequests).where(eq(rentedAccountRequests.id, requestId)).for('update').limit(1);
      if (!request) return undefined;

      const [updated] = await tx.update(rentedAccountRequests)
        .set({
          status: 'rejected',
          notes: reason ? `Rejection reason: ${reason}` : undefined,
          updatedAt: new Date()
        })
        .where(eq(rentedAccountRequests.id, requestId))
        .returning();

      // Also reject associated campaign if present
      if (request.campaignId) {
        await tx.update(campaigns)
          .set({ status: 'rejected', approvalStatus: 'rejected', approvalNotes: reason || 'Virtual account request rejected by admin', updatedAt: new Date() })
          .where(eq(campaigns.id, request.campaignId));
      }

      return updated;
    });
  }

  async approveCampaignChangeRequest(changeRequestId: string): Promise<void> {
    const changeRequest = await this.getCampaignChangeRequest(changeRequestId);
    if (!changeRequest) throw new Error('Change request not found');

    // Validate request is pending
    if (changeRequest.status !== 'pending') {
      throw new Error('Change request is not in pending status');
    }

    // Get the current campaign to check conditions
    const campaign = await this.getCampaign(changeRequest.campaignId);
    if (!campaign) throw new Error('Campaign not found');

    // Copy pending fields to the campaign
    const updates: Partial<Campaign> = {};
    // pendingFeedUrl is deprecated - skip it
    if ((changeRequest as any).pendingFeedId !== null) updates.feedId = (changeRequest as any).pendingFeedId;
    if (changeRequest.pendingReactAsActorUrn !== null) updates.reactAsActorUrn = changeRequest.pendingReactAsActorUrn;
    if ((changeRequest as any).pendingReactActorType !== null) updates.reactActorType = (changeRequest as any).pendingReactActorType;
    if (changeRequest.pendingFilterId !== null) updates.filterId = changeRequest.pendingFilterId;
    if (changeRequest.pendingOwnedLinkedinAccountId !== null) updates.ownedLinkedinAccountId = changeRequest.pendingOwnedLinkedinAccountId;
    if ((changeRequest as any).pendingVirtualAccountId !== null) updates.virtualAccountId = (changeRequest as any).pendingVirtualAccountId;
    if (changeRequest.pendingSearchParams !== null) updates.searchParams = changeRequest.pendingSearchParams;
    if (changeRequest.pendingStatus !== null) updates.status = changeRequest.pendingStatus;
    if ((changeRequest as any).pendingReactionType !== null) updates.reactionType = (changeRequest as any).pendingReactionType;
    if ((changeRequest as any).pendingFrequency !== null) updates.frequency = (changeRequest as any).pendingFrequency;

    // If campaign was rejected, approving the change request also approves the campaign
    if (campaign.approvalStatus === 'rejected' || campaign.status === 'rejected') {
      updates.approvalStatus = 'approved';
      updates.approvalNotes = 'Approved via feed change request';
    }

    // AUTO-ACTIVATION: If campaign is approved and all conditions are met, auto-activate
    // Check if we should attempt auto-activation (campaign is paused or just approved)
    const shouldCheckAutoActivate =
      updates.approvalStatus === 'approved' ||
      campaign.approvalStatus === 'approved' ||
      changeRequest.pendingStatus === 'active';

    if (shouldCheckAutoActivate && updates.status !== 'active') {
      // Determine the account to check (use pending or current)
      const virtualAccountId = campaign.virtualAccountId;
      const ownedLinkedinAccountId = updates.ownedLinkedinAccountId || campaign.ownedLinkedinAccountId;

      let canAutoActivate = true;
      let reason = '';

      // Check page verification for organization campaigns
      if (campaign.reactActorType === 'organization' && campaign.reactAsPageId) {
        if (virtualAccountId) {
          const adminLink = await this.getPageAdminLinkByPageAndAccount(
            campaign.reactAsPageId,
            undefined,
            virtualAccountId
          );
          if (!adminLink || !adminLink.adminVerified) {
            canAutoActivate = false;
            reason = 'Page admin not verified';
          }
        } else if (ownedLinkedinAccountId) {
          const adminLink = await this.getPageAdminLinkByPageAndAccount(
            campaign.reactAsPageId,
            ownedLinkedinAccountId,
            undefined
          );
          if (!adminLink || !adminLink.adminVerified) {
            canAutoActivate = false;
            reason = 'Page admin not verified';
          }
        }
      }

      // Check account capacity
      if (canAutoActivate) {
        const frequency = campaign.frequency || 60;
        const requiredUnits = frequency === 15 ? 4 : frequency === 30 ? 2 : 1;

        if (virtualAccountId) {
          const capacityCheck = await this.checkVirtualAccountCapacity(virtualAccountId, requiredUnits, campaign.id);
          if (!capacityCheck.available) {
            canAutoActivate = false;
            reason = 'Virtual account capacity exceeded';
          }
        } else if (ownedLinkedinAccountId) {
          const capacityCheck = await this.checkOwnedAccountCapacity(ownedLinkedinAccountId, requiredUnits, campaign.id);
          if (!capacityCheck.available) {
            canAutoActivate = false;
            reason = 'Account capacity exceeded';
          }
        }
      }

      // Auto-activate if all conditions met
      if (canAutoActivate) {
        updates.status = 'active';
        console.log(`[ChangeRequest] Auto-activating campaign ${campaign.id} - all conditions met`);
      } else {
        // Keep as paused if conditions not met
        if (!updates.status) {
          updates.status = 'paused';
        }
        console.log(`[ChangeRequest] Campaign ${campaign.id} remains paused: ${reason}`);
      }
    }

    // Use transaction to ensure both updates succeed or none do
    await db.transaction(async (tx) => {
      await tx.update(campaigns)
        .set(updates)
        .where(eq(campaigns.id, changeRequest.campaignId));

      await tx.delete(campaignChangeRequests)
        .where(eq(campaignChangeRequests.id, changeRequestId));
    });

    // Recalculate account usage if campaign became active
    if (updates.status === 'active') {
      if (campaign.virtualAccountId) {
        await this.recalcVirtualAccountUsage(campaign.virtualAccountId);
      } else if (campaign.ownedLinkedinAccountId) {
        await this.recalcOwnedAccountUsage(campaign.ownedLinkedinAccountId);
      }
    }
  }

  async rejectCampaignChangeRequest(changeRequestId: string): Promise<void> {
    await db.delete(campaignChangeRequests)
      .where(eq(campaignChangeRequests.id, changeRequestId));
  }

  // New admin operations for user/campaign management
  async getAllUsers(): Promise<User[]> {
    return await db.select()
      .from(users)
      .orderBy(desc(users.createdAt));
  }

  async updateUserAdmin(userId: string, isAdmin: boolean): Promise<User | undefined> {
    const result = await db.update(users)
      .set({ isAdmin, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return result[0];
  }

  async getAllCampaignsWithUsers(): Promise<Array<Campaign & { user?: { email: string; username?: string }; reactionCount?: number }>> {
    const allCampaigns = await db.select()
      .from(campaigns)
      .orderBy(desc(campaigns.createdAt));

    // Enrich with user info and reaction counts
    const enrichedCampaigns = await Promise.all(
      allCampaigns.map(async (campaign) => {
        const user = await this.getUser(campaign.userId);

        // Get reaction count for this campaign
        const reactionCountResult = await db.select({ count: sql<number>`count(*)` })
          .from(reactionLogs)
          .where(eq(reactionLogs.campaignId, campaign.id));

        return {
          ...campaign,
          user: user ? { email: user.email || '', username: user.username || undefined } : undefined,
          reactionCount: Number(reactionCountResult[0]?.count || 0)
        };
      })
    );

    return enrichedCampaigns;
  }

  // Password Reset Token operations
  async createPasswordResetToken(userId: string, token: string, expiresAt: Date): Promise<PasswordResetToken> {
    const result = await db.insert(passwordResetTokens).values({
      userId,
      token,
      expiresAt,
    }).returning();
    return result[0];
  }

  async getPasswordResetToken(token: string): Promise<PasswordResetToken | undefined> {
    const result = await db.select().from(passwordResetTokens)
      .where(eq(passwordResetTokens.token, token))
      .limit(1);
    return result[0];
  }

  async markPasswordResetTokenUsed(token: string): Promise<void> {
    await db.update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.token, token));
  }

  async deleteExpiredPasswordResetTokens(): Promise<void> {
    await db.delete(passwordResetTokens)
      .where(lt(passwordResetTokens.expiresAt, new Date()));
  }

  // Affiliate operations
  async getAffiliateByUser(userId: string): Promise<Affiliate | undefined> {
    const result = await db.select().from(affiliates).where(eq(affiliates.userId, userId)).limit(1);
    return result[0];
  }

  async getAffiliateByCode(affiliateCode: string): Promise<Affiliate | undefined> {
    const result = await db.select().from(affiliates).where(eq(affiliates.affiliateCode, affiliateCode.toLowerCase())).limit(1);
    return result[0];
  }

  async getAffiliate(id: string): Promise<Affiliate | undefined> {
    const result = await db.select().from(affiliates).where(eq(affiliates.id, id)).limit(1);
    return result[0];
  }

  async createAffiliate(affiliate: InsertAffiliate): Promise<Affiliate> {
    const result = await db.insert(affiliates).values({
      ...affiliate,
      affiliateCode: affiliate.affiliateCode.toLowerCase(),
    }).returning();
    return result[0];
  }

  async updateAffiliate(id: string, updates: Partial<Affiliate>): Promise<Affiliate | undefined> {
    if (updates.affiliateCode) {
      updates.affiliateCode = updates.affiliateCode.toLowerCase();
    }
    const result = await db.update(affiliates).set(updates).where(eq(affiliates.id, id)).returning();
    return result[0];
  }

  async getAllAffiliates(): Promise<Array<Affiliate & { user?: User }>> {
    const result = await db
      .select()
      .from(affiliates)
      .leftJoin(users, eq(affiliates.userId, users.id))
      .orderBy(desc(affiliates.createdAt));

    return result.map(r => ({
      ...r.affiliates,
      user: r.users || undefined
    }));
  }

  // Referral operations
  async createReferral(referral: InsertReferral): Promise<Referral> {
    const result = await db.insert(referrals).values(referral).returning();

    // Increment total referrals count for the affiliate
    await db.update(affiliates)
      .set({ totalReferrals: sql`${affiliates.totalReferrals} + 1` })
      .where(eq(affiliates.id, referral.affiliateId));

    return result[0];
  }

  async getReferralsByAffiliate(affiliateId: string): Promise<Referral[]> {
    return db.select().from(referrals).where(eq(referrals.affiliateId, affiliateId)).orderBy(desc(referrals.createdAt));
  }

  async getReferralByUser(userId: string): Promise<Referral | undefined> {
    const result = await db.select().from(referrals).where(eq(referrals.referredUserId, userId)).limit(1);
    return result[0];
  }

  async updateReferral(id: string, updates: Partial<Referral>): Promise<Referral | undefined> {
    const result = await db.update(referrals).set(updates).where(eq(referrals.id, id)).returning();
    return result[0];
  }

  async getReferralByAffiliateAndUser(affiliateId: string, userId: string): Promise<Referral | undefined> {
    const result = await db.select().from(referrals)
      .where(and(eq(referrals.affiliateId, affiliateId), eq(referrals.referredUserId, userId)))
      .limit(1);
    return result[0];
  }

  async updateAffiliatePendingEarnings(affiliateId: string, amount: number): Promise<void> {
    await db.update(affiliates)
      .set({
        pendingEarnings: sql`${affiliates.pendingEarnings} + ${amount}`,
        totalEarnings: sql`${affiliates.totalEarnings} + ${amount}`
      })
      .where(eq(affiliates.id, affiliateId));
  }

  // Affiliate Commission operations
  async createAffiliateCommission(commission: InsertAffiliateCommission): Promise<AffiliateCommission> {
    const result = await db.insert(affiliateCommissions).values(commission).returning();

    // Update affiliate earnings
    await db.update(affiliates)
      .set({
        totalEarnings: sql`${affiliates.totalEarnings} + ${commission.commissionAmount}`,
        pendingEarnings: sql`${affiliates.pendingEarnings} + ${commission.commissionAmount}`
      })
      .where(eq(affiliates.id, commission.affiliateId));

    return result[0];
  }

  async getCommissionsByAffiliate(affiliateId: string): Promise<AffiliateCommission[]> {
    return db.select().from(affiliateCommissions).where(eq(affiliateCommissions.affiliateId, affiliateId)).orderBy(desc(affiliateCommissions.createdAt));
  }

  async updateCommissionStatus(affiliateId: string, status: string): Promise<void> {
    await db.update(affiliateCommissions)
      .set({ status })
      .where(and(
        eq(affiliateCommissions.affiliateId, affiliateId),
        eq(affiliateCommissions.status, 'pending')
      ));
  }

  // Check if commission already exists for this transaction and affiliate (idempotency)
  async getCommissionByTransactionAndAffiliate(transactionId: string, affiliateId: string): Promise<AffiliateCommission | undefined> {
    const result = await db.select()
      .from(affiliateCommissions)
      .where(and(
        eq(affiliateCommissions.transactionId, transactionId),
        eq(affiliateCommissions.affiliateId, affiliateId)
      ))
      .limit(1);
    return result[0];
  }

  // Affiliate Payout operations
  async createAffiliatePayout(payout: InsertAffiliatePayout): Promise<AffiliatePayout> {
    const result = await db.insert(affiliatePayouts).values(payout).returning();
    return result[0];
  }

  async getPayoutsByAffiliate(affiliateId: string): Promise<AffiliatePayout[]> {
    return db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, affiliateId)).orderBy(desc(affiliatePayouts.requestedAt));
  }

  async getAllPayouts(): Promise<Array<AffiliatePayout & { affiliate?: Affiliate & { user?: User } }>> {
    const result = await db
      .select()
      .from(affiliatePayouts)
      .leftJoin(affiliates, eq(affiliatePayouts.affiliateId, affiliates.id))
      .leftJoin(users, eq(affiliates.userId, users.id))
      .orderBy(desc(affiliatePayouts.requestedAt));

    return result.map(r => ({
      ...r.affiliate_payouts,
      affiliate: r.affiliates ? {
        ...r.affiliates,
        user: r.users || undefined
      } : undefined
    }));
  }

  async getEligiblePayouts(): Promise<Array<AffiliatePayout & { affiliate?: Affiliate & { user?: User } }>> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const result = await db
      .select()
      .from(affiliatePayouts)
      .leftJoin(affiliates, eq(affiliatePayouts.affiliateId, affiliates.id))
      .leftJoin(users, eq(affiliates.userId, users.id))
      .where(and(
        eq(affiliatePayouts.status, 'pending'),
        lt(affiliatePayouts.requestedAt, thirtyDaysAgo)
      ))
      .orderBy(desc(affiliatePayouts.requestedAt));

    return result.map(r => ({
      ...r.affiliate_payouts,
      affiliate: r.affiliates ? {
        ...r.affiliates,
        user: r.users || undefined
      } : undefined
    }));
  }

  async getAffiliatePayout(id: string): Promise<AffiliatePayout | undefined> {
    const result = await db.select().from(affiliatePayouts).where(eq(affiliatePayouts.id, id)).limit(1);
    return result[0];
  }

  async updateAffiliatePayout(id: string, updates: Partial<AffiliatePayout>): Promise<AffiliatePayout | undefined> {
    const result = await db.update(affiliatePayouts).set(updates).where(eq(affiliatePayouts.id, id)).returning();
    return result[0];
  }

  // Affiliate Admin Stats
  async getAffiliateStats(): Promise<{
    totalAffiliates: number;
    pendingPayoutsAmount: number;
    paidPayoutsAmount: number;
    pendingCommissionsCount: number;
  }> {
    const [affiliateCount] = await db.select({ count: sql<number>`count(*)::int` }).from(affiliates);

    const [pendingPayouts] = await db
      .select({ total: sql<number>`COALESCE(sum(amount), 0)::int` })
      .from(affiliatePayouts)
      .where(eq(affiliatePayouts.status, 'pending'));

    const [paidPayouts] = await db
      .select({ total: sql<number>`COALESCE(sum(amount), 0)::int` })
      .from(affiliatePayouts)
      .where(eq(affiliatePayouts.status, 'paid'));

    const [pendingCommissions] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(affiliateCommissions)
      .where(eq(affiliateCommissions.status, 'pending'));

    return {
      totalAffiliates: affiliateCount.count,
      pendingPayoutsAmount: pendingPayouts.total,
      paidPayoutsAmount: paidPayouts.total,
      pendingCommissionsCount: pendingCommissions.count
    };
  }

  // Virtual Account Pool operations
  async getVirtualAccount(id: string): Promise<VirtualAccountPool | undefined> {
    const result = await db.select().from(virtualAccountsPool).where(eq(virtualAccountsPool.id, id)).limit(1);
    return result[0];
  }

  async getVirtualAccountByPersonUrn(personUrn: string): Promise<VirtualAccountPool | undefined> {
    const result = await db.select().from(virtualAccountsPool)
      .where(eq(virtualAccountsPool.personUrn, personUrn))
      .limit(1);
    return result[0];
  }

  async getVirtualAccountByUnipileId(unipileAccountId: string): Promise<VirtualAccountPool | undefined> {
    const result = await db.select().from(virtualAccountsPool)
      .where(eq(virtualAccountsPool.unipileAccountId, unipileAccountId))
      .limit(1);
    return result[0];
  }

  async getAllVirtualAccounts(): Promise<VirtualAccountPool[]> {
    return await db.select().from(virtualAccountsPool).orderBy(desc(virtualAccountsPool.createdAt));
  }

  async getAvailableVirtualAccounts(): Promise<VirtualAccountPool[]> {
    return await db.select().from(virtualAccountsPool).where(eq(virtualAccountsPool.status, 'available')).orderBy(desc(virtualAccountsPool.createdAt));
  }

  async getVirtualAccountsByUser(userId: string): Promise<VirtualAccountPool[]> {
    return await db.select().from(virtualAccountsPool)
      .where(eq(virtualAccountsPool.assignedUserId, userId))
      .orderBy(desc(virtualAccountsPool.createdAt));
  }

  async getCampaignsByVirtualAccountId(virtualAccountId: string): Promise<Campaign[]> {
    return await db.select().from(campaigns)
      .where(eq(campaigns.virtualAccountId, virtualAccountId))
      .orderBy(desc(campaigns.createdAt));
  }

  async createVirtualAccount(account: InsertVirtualAccountPool): Promise<VirtualAccountPool> {
    const result = await db.insert(virtualAccountsPool).values(account).returning();
    return result[0];
  }

  async updateVirtualAccount(id: string, updates: Partial<VirtualAccountPool>): Promise<VirtualAccountPool | undefined> {
    const result = await db.update(virtualAccountsPool).set({ ...updates, updatedAt: new Date() }).where(eq(virtualAccountsPool.id, id)).returning();
    return result[0];
  }

  async deleteVirtualAccount(id: string): Promise<boolean> {
    // Get all page admin links associated with this virtual account
    const pageLinks = await db.select().from(pageAdminLinks)
      .where(eq(pageAdminLinks.virtualAccountId, id));

    // Delete the virtual account
    const result = await db.delete(virtualAccountsPool).where(eq(virtualAccountsPool.id, id)).returning();
    
    // For each page that had a link with this virtual account, check if it still has any verified admins
    for (const link of pageLinks) {
      const stillHasVerifiedAdmins = await this.hasVerifiedAdmin(link.pageId);
      if (!stillHasVerifiedAdmins) {
        // If no verified admins left, set page.isVerified to false
        await this.updateLinkedinPage(link.pageId, {
          isVerified: false,

        });
      }
    }

    // Delete the page admin links for this virtual account
    await db.delete(pageAdminLinks)
      .where(eq(pageAdminLinks.virtualAccountId, id));

    return result.length > 0;
  }

  async assignVirtualAccountToCampaign(accountId: string, campaignId: string, userId: string): Promise<VirtualAccountPool | undefined> {
    // Use transaction with row-level lock to prevent race conditions
    const result = await db.transaction(async (tx) => {
      // Lock the virtual account row to prevent concurrent assignment
      const [virtualAccount] = await tx.select()
        .from(virtualAccountsPool)
        .where(eq(virtualAccountsPool.id, accountId))
        .for('update')
        .limit(1);

      if (!virtualAccount) {
        throw new Error('Virtual account not found');
      }

      // Allow assignment if: available, OR already assigned to the same user (many-to-one support)
      if (virtualAccount.status !== 'available' && virtualAccount.assignedUserId !== userId) {
        throw new Error('Virtual account is assigned to another user');
      }

      // Update virtual account - set status to assigned and assign to user (if not already)
      // Note: assignedCampaignId is deprecated, we no longer update it
      const now = new Date();
      const [updated] = await tx.update(virtualAccountsPool).set({
        status: 'assigned',
        assignedUserId: userId,
        assignedAt: virtualAccount.assignedAt || now, // Keep original assignedAt if already assigned
        lastActiveAt: now, // Track last activity for 2-week reserve period
        updatedAt: now
      }).where(eq(virtualAccountsPool.id, accountId)).returning();

      // Update the campaign with the virtual account reference
      await tx.update(campaigns).set({
        virtualAccountId: accountId,
        updatedAt: new Date()
      }).where(eq(campaigns.id, campaignId));

      return updated;
    });

    return result;
  }

  async releaseVirtualAccount(accountId: string): Promise<VirtualAccountPool | undefined> {
    // Force release - clears all assignments regardless of campaign references
    const result = await db.update(virtualAccountsPool).set({
      status: 'available',
      
      assignedUserId: null,
      assignedAt: null,
      updatedAt: new Date()
    }).where(eq(virtualAccountsPool.id, accountId)).returning();
    return result[0];
  }

  async releaseVirtualAccountIfOrphaned(accountId: string): Promise<VirtualAccountPool | undefined> {
    // Only release if no campaigns reference this virtual account
    const campaignsUsingAccount = await db.select({ id: campaigns.id })
      .from(campaigns)
      .where(eq(campaigns.virtualAccountId, accountId))
      .limit(1);

    if (campaignsUsingAccount.length === 0) {
      // No campaigns reference this account, safe to release
      return await this.releaseVirtualAccount(accountId);
    }

    // Account is still in use by at least one campaign
    return undefined;
  }

  async getInactiveVirtualAccounts(inactiveDays: number = 14): Promise<VirtualAccountPool[]> {
    // Get assigned virtual accounts that have been inactive for the specified number of days
    // AND have no active campaigns referencing them
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - inactiveDays);

    // Get all assigned accounts that haven't been active within the reserve period
    const inactiveAccounts = await db.select()
      .from(virtualAccountsPool)
      .where(and(
        eq(virtualAccountsPool.status, 'assigned'),
        or(
          isNull(virtualAccountsPool.lastActiveAt),
          lt(virtualAccountsPool.lastActiveAt, cutoffDate)
        )
      ));

    // Filter to only those with no active/pending campaigns
    const result: VirtualAccountPool[] = [];
    for (const account of inactiveAccounts) {
      const activeCampaigns = await db.select({ id: campaigns.id })
        .from(campaigns)
        .where(and(
          eq(campaigns.virtualAccountId, account.id),
          inArray(campaigns.status, ['active', 'paused', 'pending_approval', 'under_moderation', 'rejected'])
        ))
        .limit(1);

      if (activeCampaigns.length === 0) {
        result.push(account);
      }
    }

    return result;
  }

  async updateVirtualAccountLastActive(accountId: string): Promise<void> {
    await db.update(virtualAccountsPool)
      .set({ lastActiveAt: new Date(), updatedAt: new Date() })
      .where(eq(virtualAccountsPool.id, accountId));
  }

  // Campaign approval workflow operations
  async getPendingApprovalCampaigns(): Promise<Array<Campaign & { user?: User }>> {
    const result = await db
      .select()
      .from(campaigns)
      .leftJoin(users, eq(campaigns.userId, users.id))
      .where(eq(campaigns.approvalStatus, 'pending'))
      .orderBy(desc(campaigns.approvalSubmittedAt));

    return result.map(r => ({
      ...r.campaigns,
      user: r.users || undefined
    }));
  }

  async submitCampaignForApproval(campaignId: string): Promise<Campaign | undefined> {
    const result = await db.update(campaigns).set({
      approvalStatus: 'pending',
      approvalSubmittedAt: new Date(),
      status: 'pending_approval',
      updatedAt: new Date()
    }).where(eq(campaigns.id, campaignId)).returning();
    return result[0];
  }

  async approveCampaign(campaignId: string, adminUserId: string, notes?: string, targetStatus: 'active' | 'paused' = 'active'): Promise<Campaign | undefined> {
    const result = await db.update(campaigns).set({
      approvalStatus: 'approved',
      approvedAt: new Date(),
      approvedBy: adminUserId,
      approvalNotes: notes || null,
      status: targetStatus,
      updatedAt: new Date()
    }).where(eq(campaigns.id, campaignId)).returning();
    return result[0];
  }

  async rejectCampaign(campaignId: string, adminUserId: string, notes?: string): Promise<Campaign | undefined> {
    const result = await db.update(campaigns).set({
      approvalStatus: 'rejected',
      approvedAt: new Date(),
      approvedBy: adminUserId,
      approvalNotes: notes || null,
      status: 'rejected',
      updatedAt: new Date()
    }).where(eq(campaigns.id, campaignId)).returning();
    return result[0];
  }

  // Audit logging implementation
  async createAuditLog(entry: {
    userId?: string;
    sessionId?: string;
    action: string;
    method?: string;
    path?: string;
    resourceType?: string;
    resourceId?: string;
    ipAddress?: string;
    userAgent?: string;
    requestBody?: any;
    queryParams?: any;
    responseStatus: number;
    granted: boolean;
    denialReason?: string;
    durationMs?: number;
    metadata?: any;
  }): Promise<void> {
    try {
      await db.insert(auditLogs).values(entry);
    } catch (error) {
      // Don't throw - audit logging should never break requests
      console.error('[Storage] Failed to create audit log:', error);
    }
  }

  // Lead tracking methods
  async createLead(lead: InsertLead): Promise<Lead> {
    const result = await db.insert(leads).values(lead).returning();
    return result[0];
  }

  async getLeadsByUser(userId: string, days?: number): Promise<Lead[]> {
    let query = db.select().from(leads).where(eq(leads.userId, userId));
    if (days) {
      const cutOff = new Date();
      cutOff.setDate(cutOff.getDate() - days);
      query = db.select().from(leads).where(and(eq(leads.userId, userId), gte(leads.createdAt, cutOff)));
    }
    return await query.orderBy(desc(leads.createdAt));
  }

  async getLeadCountByUser(userId: string, days?: number): Promise<number> {
    let whereClause = eq(leads.userId, userId);
    if (days) {
      const cutOff = new Date();
      cutOff.setDate(cutOff.getDate() - days);
      whereClause = and(eq(leads.userId, userId), gte(leads.createdAt, cutOff)) as any;
    }
    const result = await db
      .select({ count: sql<number>`count(*)` })
      .from(leads)
      .where(whereClause);
    return Number(result[0]?.count || 0);
  }

  // Page stats methods
  async getTotalFollowersByUser(userId: string): Promise<number> {
    const result = await db
      .select({ sum: sql<number>`sum(COALESCE(${linkedinPages.followersCount}, 0))` })
      .from(linkedinPages)
      .where(eq(linkedinPages.userId, userId));
    return Number(result[0]?.sum || 0);
  }

  async getTotalVisitorsByUser(userId: string): Promise<number> {
    const result = await db
      .select({ sum: sql<number>`sum(COALESCE(${linkedinPages.visitorsCount}, 0))` })
      .from(linkedinPages)
      .where(eq(linkedinPages.userId, userId));
    return Number(result[0]?.sum || 0);
  }

  async getLeadBySenderUrn(userId: string, senderUrn: string): Promise<Lead | undefined> {
    const result = await db.select().from(leads).where(and(eq(leads.userId, userId), eq(leads.senderUrn, senderUrn))).limit(1);
    return result[0];
  }

  // Rented account request operations
  async getRentedAccountRequests(userId?: string): Promise<RentedAccountRequest[]> {
    if (userId) {
      return await db.select().from(rentedAccountRequests).where(eq(rentedAccountRequests.userId, userId)).orderBy(desc(rentedAccountRequests.createdAt));
    }
    return await db.select().from(rentedAccountRequests).orderBy(desc(rentedAccountRequests.createdAt));
  }

  // External event idempotency
  async isEventProcessed(eventId: string): Promise<boolean> {
    const result = await db.select().from(processedEvents).where(eq(processedEvents.id, eventId)).limit(1);
    return result.length > 0;
  }

  async markEventProcessed(eventId: string, type: string, metadata?: any, tx?: any): Promise<void> {
    const client = tx || db;
    await client.insert(processedEvents).values({
      id: eventId,
      type: type,
      metadata: metadata || null,
    });
  }

  // Plan operations
  async getAllPlans(): Promise<Plan[]> {
    return await db.select().from(plans).orderBy(desc(plans.createdAt));
  }

  async getPlanById(id: string): Promise<Plan | undefined> {
    const result = await db.select().from(plans).where(eq(plans.id, id)).limit(1);
    return result[0];
  }

  async createPlan(plan: InsertPlan): Promise<Plan> {
    const result = await db.insert(plans).values(plan).returning();
    return result[0];
  }

  async updatePlan(id: string, updates: Partial<Plan>): Promise<Plan | undefined> {
    const result = await db.update(plans).set(updates).where(eq(plans.id, id)).returning();
    return result[0];
  }

  async deletePlan(id: string): Promise<boolean> {
    const result = await db.delete(plans).where(eq(plans.id, id)).returning();
    return result.length > 0;
  }

  // Get user's active subscriptions with plan details
  async getUserSubscriptionsWithPlans(userId: string): Promise<Array<Subscription & { planDetails?: Plan }>> {
    const userSubscriptions = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
    
    return Promise.all(
      userSubscriptions.map(async (sub) => {
        if (sub.planId) {
          const plan = await this.getPlanById(sub.planId);
          return { ...sub, planDetails: plan };
        }
        return sub;
      })
    );
  }

  // Campaign locking
  async tryLockCampaign(id: string): Promise<boolean> {
    const result = await db.update(campaigns)
      .set({ isProcessing: true })
      .where(and(eq(campaigns.id, id), eq(campaigns.isProcessing, false)))
      .returning();
    return result.length > 0;
  }

  async unlockCampaign(id: string): Promise<void> {
    await db.update(campaigns)
      .set({ isProcessing: false })
      .where(eq(campaigns.id, id));
  }

  // Rate Limiting
  async incrementRateLimit(key: string, windowMs: number): Promise<{ count: number; resetTime: Date }> {
    const now = new Date();
    // Try to get existing
    const existing = await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1);

    if (existing.length > 0) {
      const record = existing[0];
      // Check if expired
      if (now > record.resetTime) {
        // Reset
        const newResetTime = new Date(now.getTime() + windowMs);
        const updated = await db.update(rateLimits)
          .set({ hits: 1, resetTime: newResetTime })
          .where(eq(rateLimits.key, key))
          .returning();
        return { count: 1, resetTime: updated[0].resetTime };
      } else {
        // Increment
        const updated = await db.update(rateLimits)
          .set({ hits: record.hits + 1 })
          .where(eq(rateLimits.key, key))
          .returning();
        return { count: updated[0].hits, resetTime: updated[0].resetTime };
      }
    } else {
      // Create new
      const resetTime = new Date(now.getTime() + windowMs);
      const created = await db.insert(rateLimits).values({
        key,
        hits: 1,
        resetTime
      }).returning();
      return { count: 1, resetTime: created[0].resetTime };
    }
  }

  async resetRateLimit(key: string): Promise<void> {
    await db.delete(rateLimits).where(eq(rateLimits.key, key));
  }
}

export const storage = new DbStorage();

