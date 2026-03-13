import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, boolean, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Session storage table for express-session with PostgreSQL backend
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").unique(),
  password: text("password"),
  email: text("email").unique(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  profileImageUrl: text("profile_image_url"),
  authProvider: text("auth_provider").default("local"), // "local", "google", "github", "replit"
  isAdmin: boolean("is_admin").default(false).notNull(),
  stripeCustomerId: text("stripe_customer_id"),

  referredByAffiliateId: varchar("referred_by_affiliate_id"), // For MLM tracking: which affiliate referred this user
  trialRedeemed: boolean("trial_redeemed").default(false).notNull(), // True if user has ever used the 14-day free trial
  trialCheckoutStartedAt: timestamp("trial_checkout_started_at"), // Timestamp when trial checkout was initiated (for race condition prevention)
  isEmailVerified: boolean("is_email_verified").default(false).notNull(),
  emailVerificationCode: text("email_verification_code"),
  emailVerificationExpires: timestamp("email_verification_expires"),
  // Grace period tracking for subscription issues
  gracePeriodStartedAt: timestamp("grace_period_started_at"), // When the 15-day probation period started (null = no issues)
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
  email: true,
  isEmailVerified: true,
  emailVerificationCode: true,
  emailVerificationExpires: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export type UpsertUser = {
  id: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  profileImageUrl?: string | null;
  authProvider?: string;
};

// Owned LinkedIn Accounts - accounts connected by users (not virtual/pool accounts)
export const ownedLinkedinAccounts = pgTable("linkedin_accounts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accountType: text("account_type").notNull(), // "owned", "rented" (legacy)
  maxUnits: integer("max_units").default(4).notNull(), // Capacity units per account (4 units = 4x15m or 2x30m or 1x60m)
  usedUnits: integer("used_units").default(0).notNull(), // Currently allocated units from active campaigns
  unipileAccountId: text("unipile_account_id"), // For owned accounts connected via Unipile
  displayName: text("display_name").notNull(),
  headline: text("headline"), // LinkedIn headline for rented accounts (needed for admin setup instructions)
  profileUrl: text("profile_url"), // Original LinkedIn profile URL
  profileUrlNormalized: text("profile_url_normalized"), // Normalized URL for deduplication (lowercase, no trailing slash)
  personUrn: text("person_urn"), // LinkedIn person URN for deduplication (e.g., urn:li:person:...)
  status: text("status").default("active"), // "active", "disconnected", "pending", "error"
  isAssigned: boolean("is_assigned").default(false).notNull(), // For rented accounts: whether assigned to a user
  requestId: varchar("request_id"), // Reference to accountRequests for rented accounts
  targetCompanyPageUrl: text("target_company_page_url"), // For rented accounts: the user's company page URL
  targetPageUrn: text("target_page_urn"), // For rented accounts: extracted LinkedIn organization URN
  setupStatus: text("setup_status").default("none"), // "none", "pending_page", "pending_follow", "pending_admin", "completed"
  inboundFilteringEnabled: boolean("inbound_filtering_enabled").default(false).notNull(),
  inboundFilteringKeywords: text("inbound_filtering_keywords").array().default(sql`ARRAY[]::text[]`),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertOwnedLinkedinAccountSchema = createInsertSchema(ownedLinkedinAccounts).omit({
  id: true,
  createdAt: true,
});

export type InsertOwnedLinkedinAccount = z.infer<typeof insertOwnedLinkedinAccountSchema>;
export type OwnedLinkedinAccount = typeof ownedLinkedinAccounts.$inferSelect;



export const accountRequests = pgTable("account_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  companyPageUrl: text("company_page_url").notNull(),
  campaignName: text("campaign_name"), // Optional: no longer required for rented account requests
  proposedFeedUrl: text("proposed_feed_url"), // Target feed URL for rented account moderation
  notes: text("notes"),
  status: text("status").default("pending"), // "pending", "approved", "rejected"
  adminResponse: text("admin_response"),
  allocatedAccountId: varchar("allocated_account_id").references(() => ownedLinkedinAccounts.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Webhooks - per-campaign (or user-scoped when campaignId is null) webhook endpoints
export const webhooks = pgTable("webhooks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertWebhookSchema = createInsertSchema(webhooks).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertWebhook = z.infer<typeof insertWebhookSchema>;
export type Webhook = typeof webhooks.$inferSelect;

export const insertAccountRequestSchema = createInsertSchema(accountRequests).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAccountRequest = z.infer<typeof insertAccountRequestSchema>;
export type AccountRequest = typeof accountRequests.$inferSelect;

export const linkedinPages = pgTable("linkedin_pages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  pageUrn: text("page_urn").notNull(), // LinkedIn page URN for API calls (urn:li:organization:...)
  pageName: text("page_name").notNull(),
  pageUrl: text("page_url").notNull(),
  companyId: text("company_id"), // LinkedIn company ID extracted from pageUrn (e.g., "38114588")
  isVerified: boolean("is_verified").default(false).notNull(), // True if at least one admin is verified via pageAdminLinks
  followersCount: integer("followers_count").default(0),
  visitorsCount: integer("visitors_count").default(0),
  // Monitoring fields for fraudulent change detection
  monitoredTitle: text("monitored_title"),
  monitoredHeadline: text("monitored_headline"),
  monitoredLogoUrl: text("monitored_logo_url"),
  moderationStatus: text("moderation_status").default("approved"), // "pending", "approved", "flagged"
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const feeds = pgTable("feeds", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  url: text("url"), // Optional fallback
  searchParams: jsonb("search_params"), // Structured search data
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertFeedSchema = createInsertSchema(feeds, {
  name: z.string().min(1, "Name is required"),
}).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertFeed = z.infer<typeof insertFeedSchema>;
export type Feed = typeof feeds.$inferSelect;

// Page Admin Links - Many-to-Many junction table for account-page admin relationships
// CONSTRAINT: An account can be admin of multiple pages (one-to-many from account perspective)
// CONSTRAINT: A page can have multiple admin accounts (one-to-many from page perspective)
// This replaces the deprecated primaryAdminAccountId/virtualAccountId fields on linkedinPages
export const pageAdminLinks = pgTable("page_admin_links", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  pageId: varchar("page_id").notNull().references(() => linkedinPages.id, { onDelete: "cascade" }),
  // Either ownedLinkedinAccountId OR virtualAccountId should be set, not both
  ownedLinkedinAccountId: varchar("owned_linkedin_account_id").references(() => ownedLinkedinAccounts.id, { onDelete: "cascade" }),
  virtualAccountId: varchar("virtual_account_id").references(() => virtualAccountsPool.id, { onDelete: "cascade" }),
  role: text("role").default("content_admin").notNull(), // "content_admin", "super_admin" 
  isVirtual: boolean("is_virtual").default(false).notNull(),
  followStatus: text("follow_status").default("not_following"), // "not_following", "following", "pending", "error"
  followAttemptedAt: timestamp("follow_attempted_at"),
  followError: text("follow_error"),
  adminVerified: boolean("admin_verified").default(false).notNull(),
  adminVerifiedAt: timestamp("admin_verified_at"),
  verificationError: text("verification_error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertLinkedinPageSchema = createInsertSchema(linkedinPages).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPageAdminLinkSchema = createInsertSchema(pageAdminLinks).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertLinkedinPage = z.infer<typeof insertLinkedinPageSchema>;
export type LinkedinPage = typeof linkedinPages.$inferSelect;
export type InsertPageAdminLink = z.infer<typeof insertPageAdminLinkSchema>;
export type PageAdminLink = typeof pageAdminLinks.$inferSelect;

export const filters = pgTable("filter_templates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  authorLocations: text("author_locations").array().default(sql`ARRAY[]::text[]`),
  authorTitleKeywords: text("author_title_keywords").array().default(sql`ARRAY[]::text[]`),
  authorPositionKeywords: text("author_position_keywords").array().default(sql`ARRAY[]::text[]`),
  negativeAuthorTitleKeywords: text("negative_author_title_keywords").array().default(sql`ARRAY[]::text[]`),
  negativeAuthorPositionKeywords: text("negative_author_position_keywords").array().default(sql`ARRAY[]::text[]`),
  targetType: text("target_type").default("both"), // "profiles", "pages", "both"
  industryKeywords: text("industry_keywords").array().default(sql`ARRAY[]::text[]`),
  minFollowers: integer("min_followers"),
  maxFollowers: integer("max_followers"),
  titleNegativeKeywords: text("title_negative_keywords").array().default(sql`ARRAY[]::text[]`),
  positionNegativeKeywords: text("position_negative_keywords").array().default(sql`ARRAY[]::text[]`),
  badges: text("badges").array().default(sql`ARRAY[]::text[]`), // "open_for_work", "hiring", etc.
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertFilterSchema = createInsertSchema(filters, {
  name: z.string().min(1, "Name is required"),
}).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertFilter = z.infer<typeof insertFilterSchema>;
export type Filter = typeof filters.$inferSelect;



export const campaigns = pgTable("campaigns", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  feedId: varchar("feed_id").references(() => feeds.id, { onDelete: "set null" }),
  // CONSTRAINT: A campaign has exactly ONE account (owned OR virtual, never both)
  ownedLinkedinAccountId: varchar("owned_linkedin_account_id").references(() => ownedLinkedinAccounts.id, { onDelete: "set null" }),
  reactActorType: text("react_actor_type").default("profile"), // "profile" or "organization" - determines if reacting as personal profile or company page
  reactAsActorUrn: text("react_as_actor_urn"), // URN for who performs the reaction (person or organization)
  // CONSTRAINT: A campaign has exactly ONE page when reactActorType is "organization"
  reactAsPageId: varchar("react_as_page_id").references(() => linkedinPages.id, { onDelete: "set null" }), // Page ID when reacting as organization
  reactionType: text("reaction_type").notNull(), // "like", "celebrate", "love", "support", "insightful", "curious"
  frequency: integer("frequency").notNull(), // 15, 30, or 60 (minutes)
  filterId: varchar("filter_id").references(() => filters.id, { onDelete: "set null" }),
  status: text("status").default("active").notNull(), // "active", "paused", "under_moderation", "rejected", "pending_approval"
  // Virtual rented account approval workflow fields
  accountSource: text("account_source").default("owned"), // "owned" or "virtual_rented"
  approvalStatus: text("approval_status"), // null (no approval needed), "pending", "approved", "rejected"
  approvalSubmittedAt: timestamp("approval_submitted_at"),
  approvedAt: timestamp("approved_at"),
  approvedBy: varchar("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvalNotes: text("approval_notes"), // Admin notes on approval/rejection
  virtualAccountId: varchar("virtual_account_id").references(() => virtualAccountsPool.id, { onDelete: "set null" }), // Attached virtual account from pool
  searchParams: jsonb("search_params"), // Decomposed LinkedIn search parameters
  isProcessing: boolean("is_processing").default(false).notNull(),
  lastRunAt: timestamp("last_run_at"),
  nextRunAt: timestamp("next_run_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Virtual accounts pool - admin-managed accounts for virtual rented campaigns
export const virtualAccountsPool = pgTable("virtual_accounts_pool", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  unipileAccountId: text("unipile_account_id").notNull(), // Unipile account ID for API calls
  displayName: text("display_name").notNull(),
  profileUrl: text("profile_url"),
  personUrn: text("person_urn"), // LinkedIn person URN
  status: text("status").default("available").notNull(), // "available", "assigned", "maintenance", "error"
  // Capacity tracking (same as owned accounts)
  maxUnits: integer("max_units").default(4).notNull(), // Capacity units per account (4 units = 4x15m or 2x30m or 1x60m)
  usedUnits: integer("used_units").default(0).notNull(), // Currently allocated units from active campaigns
  assignedUserId: varchar("assigned_user_id").references(() => users.id, { onDelete: "set null" }), // User who has the account assigned
  assignedAt: timestamp("assigned_at"),
  lastActiveAt: timestamp("last_active_at"), // Last activity timestamp - used for 2-week reserve period before returning to pool
  notes: text("notes"), // Admin notes about the account
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertVirtualAccountPoolSchema = createInsertSchema(virtualAccountsPool).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertVirtualAccountPool = z.infer<typeof insertVirtualAccountPoolSchema>;
export type VirtualAccountPool = typeof virtualAccountsPool.$inferSelect;

export const insertCampaignSchema = createInsertSchema(campaigns).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  reactAsActorUrn: z.string().optional().nullable().transform(val => val === '' ? null : val)
});

export type InsertCampaign = z.infer<typeof insertCampaignSchema>;
export type Campaign = typeof campaigns.$inferSelect;

export const reactionLogs = pgTable("reaction_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  campaignId: varchar("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  linkedinPostId: text("linkedin_post_id").notNull(),
  linkedinPostUrl: text("linkedin_post_url"),
  reactionType: text("reaction_type").notNull(),
  success: boolean("success").notNull(),
  errorMessage: text("error_message"),
  reactedAt: timestamp("reacted_at").defaultNow().notNull(),
});

export const insertReactionLogSchema = createInsertSchema(reactionLogs).omit({
  id: true,
  reactedAt: true,
});

export type InsertReactionLog = z.infer<typeof insertReactionLogSchema>;
export type ReactionLog = typeof reactionLogs.$inferSelect;

export const subscriptions = pgTable("subscriptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  planId: varchar("plan_id").references(() => plans.id), // Reference to plans table
  plan: text("plan").notNull(), // "personal", "company", "onetime", "custom" - for backward compatibility
  gateway: text("gateway").notNull(), // "stripe" (only Stripe is actively supported), "manual" for custom plans
  gatewaySubscriptionId: text("gateway_subscription_id").notNull(),
  status: text("status").notNull(), // "active", "cancelled", "expired", "past_due", "trialing"
  quantity: integer("quantity").default(1).notNull(), // Number of slots for this plan
  isTrialSubscription: boolean("is_trial_subscription").default(false), // Whether this started as a trial
  currentPeriodStart: timestamp("current_period_start").notNull(),
  currentPeriodEnd: timestamp("current_period_end").notNull(),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSubscriptionSchema = createInsertSchema(subscriptions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type Subscription = typeof subscriptions.$inferSelect;

export const plans = pgTable("plans", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  planType: text("plan_type").default("standard"), // "standard", "custom"
  dailyReactionLimit: integer("daily_reaction_limit").default(-1), // -1 for unlimited
  maxOwnedAccounts: integer("max_owned_accounts").default(-1),
  maxRentedAccounts: integer("max_rented_accounts").default(-1),
  maxCampaigns: integer("max_campaigns").default(-1),
  canConnectOwnAccounts: boolean("can_connect_own_accounts").default(true),
  canRequestRentedAccounts: boolean("can_request_rented_accounts").default(true),
  canUsePersonalProfile: boolean("can_use_personal_profile").default(true),
  canUseCompanyPages: boolean("can_use_company_pages").default(true),
  hasAiCampaignBuilder: boolean("has_ai_campaign_builder").default(true),
  hasAdvancedFilters: boolean("has_advanced_filters").default(true),
  hasRealTimeAnalytics: boolean("has_real_time_analytics").default(true),
  hasCustomFrequency: boolean("has_custom_frequency").default(true),
  requiresModeration: boolean("requires_moderation").default(false),
  isPublic: boolean("is_public").default(true), // Visible to public or only assigned users
  price: integer("price").default(0), // Price in cents
  pricePeriod: text("price_period").default("month"), // "month", "year", "custom"
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertPlanSchema = createInsertSchema(plans).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPlan = z.infer<typeof insertPlanSchema>;
export type Plan = typeof plans.$inferSelect;

export const rentedAccountRequests = pgTable("rented_account_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  feedId: varchar("feed_id").references(() => feeds.id, { onDelete: "set null" }),
  filterId: varchar("filter_id").references(() => filters.id, { onDelete: "set null" }),
  linkedinPageId: varchar("linkedin_page_id").references(() => linkedinPages.id, { onDelete: "set null" }),
  status: text("status").default("pending").notNull(), // "pending", "approved", "rejected"
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertRentedAccountRequestSchema = createInsertSchema(rentedAccountRequests).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertRentedAccountRequest = z.infer<typeof insertRentedAccountRequestSchema>;
export type RentedAccountRequest = typeof rentedAccountRequests.$inferSelect;

export const campaignChangeRequests = pgTable("campaign_change_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  campaignId: varchar("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  pendingFeedUrl: text("pending_feed_url"),
  pendingFeedId: varchar("pending_feed_id").references(() => feeds.id, { onDelete: "set null" }),
  pendingReactAsActorUrn: text("pending_react_as_actor_urn"),
  pendingReactActorType: text("pending_react_actor_type"), // "profile" or "organization"
  pendingFilterId: varchar("pending_filter_id").references(() => filters.id, { onDelete: "set null" }),
  pendingOwnedLinkedinAccountId: varchar("pending_owned_linkedin_account_id").references(() => ownedLinkedinAccounts.id, { onDelete: "set null" }),
  pendingVirtualAccountId: varchar("pending_virtual_account_id").references(() => virtualAccountsPool.id, { onDelete: "set null" }),
  pendingSearchParams: jsonb("pending_search_params"),
  pendingStatus: text("pending_status"), // e.g., "active", "paused"
  pendingReactionType: text("pending_reaction_type"), // "like", "celebrate", "love", "support", "insightful", "curious"
  pendingFrequency: integer("pending_frequency"), // 15, 30, or 60 (minutes)
  status: text("status").default("pending").notNull(), // "pending", "approved", "rejected"
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCampaignChangeRequestSchema = createInsertSchema(campaignChangeRequests).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCampaignChangeRequest = z.infer<typeof insertCampaignChangeRequestSchema>;
export type CampaignChangeRequest = typeof campaignChangeRequests.$inferSelect;

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPasswordResetTokenSchema = createInsertSchema(passwordResetTokens).omit({
  id: true,
  createdAt: true,
});

export type InsertPasswordResetToken = z.infer<typeof insertPasswordResetTokenSchema>;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

// Audit logs table for security compliance and forensic analysis
export const auditLogs = pgTable("audit_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "set null" }),
  sessionId: varchar("session_id", { length: 255 }),
  action: varchar("action", { length: 100 }).notNull(),
  method: varchar("method", { length: 10 }),
  path: text("path"),
  resourceType: varchar("resource_type", { length: 50 }),
  resourceId: varchar("resource_id", { length: 100 }),
  ipAddress: varchar("ip_address", { length: 45 }),
  userAgent: text("user_agent"),
  requestBody: jsonb("request_body"),
  queryParams: jsonb("query_params"),
  responseStatus: integer("response_status"),
  granted: boolean("granted").default(true).notNull(),
  denialReason: text("denial_reason"),
  durationMs: integer("duration_ms"),
  metadata: jsonb("metadata"),
});

export type AuditLog = typeof auditLogs.$inferSelect;

export const affiliates = pgTable("affiliates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  affiliateCode: varchar("affiliate_code", { length: 20 }).notNull().unique(),
  paypalEmail: text("paypal_email"),
  totalEarnings: integer("total_earnings").default(0).notNull(),
  pendingEarnings: integer("pending_earnings").default(0).notNull(),
  paidEarnings: integer("paid_earnings").default(0).notNull(),
  totalReferrals: integer("total_referrals").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAffiliateSchema = createInsertSchema(affiliates).omit({
  id: true,
  createdAt: true,
  totalEarnings: true,
  pendingEarnings: true,
  paidEarnings: true,
  totalReferrals: true,
});

export type InsertAffiliate = z.infer<typeof insertAffiliateSchema>;
export type Affiliate = typeof affiliates.$inferSelect;

export const referrals = pgTable("referrals", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  affiliateId: varchar("affiliate_id").notNull().references(() => affiliates.id, { onDelete: "cascade" }),
  referredUserId: varchar("referred_user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  level: integer("level").notNull(),
  converted: boolean("converted").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertReferralSchema = createInsertSchema(referrals).omit({
  id: true,
  createdAt: true,
});

export type InsertReferral = z.infer<typeof insertReferralSchema>;
export type Referral = typeof referrals.$inferSelect;

export const affiliateCommissions = pgTable("affiliate_commissions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  affiliateId: varchar("affiliate_id").notNull().references(() => affiliates.id, { onDelete: "cascade" }),
  referralId: varchar("referral_id").notNull().references(() => referrals.id, { onDelete: "cascade" }),
  transactionId: varchar("transaction_id").notNull(),
  transactionAmount: integer("transaction_amount").notNull(),
  commissionAmount: integer("commission_amount").notNull(),
  commissionRate: text("commission_rate").notNull(),
  level: integer("level").notNull(),
  status: text("status").default("pending").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAffiliateCommissionSchema = createInsertSchema(affiliateCommissions).omit({
  id: true,
  createdAt: true,
});

export type InsertAffiliateCommission = z.infer<typeof insertAffiliateCommissionSchema>;
export type AffiliateCommission = typeof affiliateCommissions.$inferSelect;

export const affiliatePayouts = pgTable("affiliate_payouts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  affiliateId: varchar("affiliate_id").notNull().references(() => affiliates.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  paypalEmail: text("paypal_email").notNull(),
  status: text("status").default("pending").notNull(),
  paypalTransactionId: text("paypal_transaction_id"),
  adminNote: text("admin_note"),
  requestedAt: timestamp("requested_at").defaultNow().notNull(),
  processedAt: timestamp("processed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAffiliatePayoutSchema = createInsertSchema(affiliatePayouts).omit({
  id: true,
  createdAt: true,
  processedAt: true,
});

export type InsertAffiliatePayout = z.infer<typeof insertAffiliatePayoutSchema>;
export type AffiliatePayout = typeof affiliatePayouts.$inferSelect;

// Leads table for tracking first-time inbound messages
export const leads = pgTable("leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  linkedinAccountId: varchar("linkedin_account_id").references(() => ownedLinkedinAccounts.id, { onDelete: "cascade" }),
  senderUrn: text("sender_urn").notNull(),
  senderName: text("sender_name"),
  firstMessageText: text("first_message_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertLeadSchema = createInsertSchema(leads).omit({
  id: true,
  createdAt: true,
});

export type InsertLead = z.infer<typeof insertLeadSchema>;
export type Lead = typeof leads.$inferSelect;

// Idempotency table for tracking processed external events (Stripe, etc.)
export const processedEvents = pgTable("processed_events", {
  id: varchar("id").primaryKey(), // The external event ID (e.g. Stripe event ID)
  type: text("type").notNull(), // Event type
  metadata: jsonb("metadata"),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
});

export type ProcessedEvent = typeof processedEvents.$inferSelect;

// Rate limiting table for distributed environments
export const rateLimits = pgTable("rate_limits", {
  key: varchar("key").primaryKey(), // Usually "ip:path" or "userId:path"
  hits: integer("hits").default(0).notNull(),
  resetTime: timestamp("reset_time").notNull(),
});

export type RateLimit = typeof rateLimits.$inferSelect;

// Slots table for managing concurrent campaign execution limits

