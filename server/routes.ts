import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage, normalizeLinkedInUrl } from "./repositories/storage";
import { db } from "./db";
import { normalizeLinkedInUrl as normalizeFeedUrl, validateLinkedInUrl, syncPageStats, syncLeadTracking } from "./services/campaign-scheduler.service";
import {
  insertUserSchema,
  insertCampaignSchema,
  insertOwnedLinkedinAccountSchema,
  insertAccountRequestSchema,
  insertReactionLogSchema,
  insertSubscriptionSchema,
  insertFilterSchema,
  insertLinkedinPageSchema,
  insertCampaignChangeRequestSchema,
  insertRentedAccountRequestSchema,
  insertFeedSchema,
  type OwnedLinkedinAccount,
  type LinkedinPage,
  type Subscription
} from "@shared/schema";
import { parseLinkedInSearchUrl, constructBooleanQueryFromParams, type LinkedInSearchParams } from "@shared/linkedin-utils";
import { compare, hash } from "bcrypt";
import Stripe from "stripe";
import {
  requireSubscription,
  checkAccountConnectionLimit,
  checkRentedAccountRequest,
  getSubscriptionContextForUser,
  getSubscriptionContext
} from "./middleware/subscription-middleware";
import { permissionService } from "./middleware/permissions";
import { requireOwnership } from "./middleware/ownership";
import { sanitizeInput, sanitizeResponse } from "./middleware/sanitize";
import { auditLog } from "./middleware/audit";
import { strictRateLimit, webhookRateLimit, campaignRateLimit } from "./middleware/rate-limit";
import { sendRentedAccountApprovedEmail, sendRentedAccountRejectedEmail } from "./services/email";
import { registerAdminRoutes } from "./routes/admin";
import feedsRoutes from "./routes/feeds";
import filtersRoutes from "./routes/filters";
import { EnvConfig } from "./env";

// Defensive payment gateway initialization - only create clients if secrets exist
let stripe: Stripe | null = null;

if (EnvConfig.stripe.secretKey) {
  stripe = new Stripe(EnvConfig.stripe.secretKey);
}




/**
 * Delete an account from Unipile
 * Helper function to remove accounts from Unipile when errors occur or duplicates are detected
 * 
 * @param accountId - Unipile account ID to delete
 * @param context - Context string for logging (e.g., "Unipile Webhook - Duplicate Account", "Delete Account")
 * @returns Promise<boolean> - true if deletion succeeded or account already deleted, false otherwise
 */
async function deleteUnipileAccount(accountId: string, context: string): Promise<boolean> {
  try {
    const unipileApiKey = process.env.UNIPILE_API_KEY;
    let unipileDsn = process.env.UNIPILE_DSN;

    if (!unipileApiKey || !unipileDsn) {
      console.warn(`[${context}] Cannot delete Unipile account - missing configuration`);
      return false;
    }

    if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
      unipileDsn = `https://${unipileDsn}`;
    }

    console.log(`[${context}] Deleting Unipile account: ${accountId}`);
    const response = await fetch(`${unipileDsn}/api/v1/accounts/${accountId}`, {
      method: 'DELETE',
      headers: {
        'X-API-KEY': unipileApiKey,
      },
    });

    if (response.ok) {
      console.log(`[${context}] Î“Â£Ã  Successfully deleted Unipile account: ${accountId}`);
      return true;
    } else if (response.status === 404) {
      console.log(`[${context}] Î“ÃœÃ¡âˆ©â••Ã… Unipile account not found (already deleted): ${accountId}`);
      return true; // Consider this a success since the account is gone
    } else {
      const statusText = response.statusText || 'Unknown error';
      console.warn(`[${context}] Î“ÃœÃ¡âˆ©â••Ã… Unipile DELETE failed (${response.status} ${statusText}) for account: ${accountId}`);
      return false;
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[${context}] Î“Â¥Ã® Error deleting Unipile account ${accountId}:`, errorMessage);
    return false;
  }
}

/**
 * Sanitize sensitive data from objects for audit logging
 */
function sanitizeForAudit(obj: any): any {
  if (!obj) return obj;
  const sanitized = { ...obj };

  // Mask sensitive fields
  if (sanitized.password) sanitized.password = '***';
  if (sanitized.token) sanitized.token = '***';
  if (sanitized.secret) sanitized.secret = '***';
  if (sanitized.card) sanitized.card = '***';

  return sanitized;
}

// Connection error cache - stores temporary errors from webhook for frontend to retrieve
const connectionErrors = new Map<string, { message: string; timestamp: number }>();

// Clean up old errors (older than 5 minutes)
setInterval(() => {
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  for (const [userId, error] of Array.from(connectionErrors.entries())) {
    if (error.timestamp < fiveMinutesAgo) {
      connectionErrors.delete(userId);
    }
  }
}, 60 * 1000); // Run every minute

// Check for expired grace periods daily (runs at startup + every 24 hours)
// This is defined before the function but will be started after function definition
let gracePeriodCheckInterval: NodeJS.Timeout | null = null;

/**
 * PROBATION PERIOD SYSTEM (15 Days)
 * 
 * When a subscription has issues (payment failed, canceled, etc.), we don't immediately
 * revoke access. Instead:
 * 
 * 1. SOFT KILL SWITCH (Day 0): Only pause campaigns
 *    - ALL accounts (owned AND virtual) stay UNTOUCHED
 *    - User has 15 days to fix the issue
 *    - No need to reconnect accounts - just fix payment
 *    - Set gracePeriodStartedAt on user record
 * 
 * 2. HARD KILL SWITCH (Day 15+): Full revocation
 *    - Owned accounts are marked "disconnected" (user must reconnect)
 *    - Virtual accounts are UNASSIGNED (returned to pool for other users)
 *    - Called by scheduler after 15 days of no fix
 */
const GRACE_PERIOD_DAYS = 15;

/**
 * Soft Kill Switch - Pause campaigns but KEEP ALL accounts intact
 * 
 * Called when subscription fails/expires. Gives user 15 days to fix.
 * ALL accounts (owned AND virtual) remain untouched during the grace period.
 * User just needs to fix payment - no need to reconnect accounts.
 */
async function softKillSwitch(userId: string, reason: string): Promise<{ paused: number; errors: number }> {
  console.log(`[Soft Kill Switch] Initiating for user ${userId}. Reason: ${reason}`);

  let paused = 0;
  let errors = 0;

  try {
    // Set grace period start if not already set
    const user = await storage.getUser(userId);
    if (user && !user.gracePeriodStartedAt) {
      await storage.updateUser(userId, { gracePeriodStartedAt: new Date() });
      console.log(`[Soft Kill Switch] Started 15-day grace period for user ${userId}`);
    }

    // NOTE: We do NOT touch any accounts during soft kill switch
    // - Owned accounts stay "active" (user doesn't need to reconnect)
    // - Virtual accounts stay "assigned" (reserved for user)
    // The scheduler will NOT process campaigns because they are paused
    const accounts = await storage.getAllownedLinkedinAccountsByUser(userId);
    console.log(`[Soft Kill Switch] User has ${accounts.length} accounts - keeping all intact during grace period`);

    // Pause active campaigns and pending approval campaigns
    // Pending approval campaigns shouldn't get approved during grace period
    const ownedAccountsToRecalc = new Set<string>();
    const virtualAccountsToRecalc = new Set<string>();
    const pauseableStatuses = ['active', 'pending_approval'];

    try {
      const campaigns = await storage.getCampaignsByUser(userId);
      let pausedCount = 0;
      for (const campaign of campaigns) {
        if (pauseableStatuses.includes(campaign.status)) {
          await storage.updateCampaign(campaign.id, { status: "paused" });
          console.log(`[Soft Kill Switch] â¸ï¸ Paused campaign ${campaign.id} (${campaign.name}) - was: ${campaign.status}, accountSource: ${campaign.accountSource}`);
          paused++;
          pausedCount++;

          // Track accounts for usage recalculation (only active campaigns affect usage)
          if (campaign.status === 'active') {
            if (campaign.ownedLinkedinAccountId) ownedAccountsToRecalc.add(campaign.ownedLinkedinAccountId);
            if (campaign.virtualAccountId) virtualAccountsToRecalc.add(campaign.virtualAccountId);
          }
        }
      }
      console.log(`[Soft Kill Switch] âœ… Paused ${pausedCount} campaigns for user ${userId}`);
    } catch (campaignError: any) {
      console.error(`[Soft Kill Switch] âš ï¸ Error pausing campaigns:`, campaignError.message);
      errors++;
    }

    // Recalculate usage for all affected accounts (usedUnits will become 0 since all campaigns are paused)
    await Promise.all([
      ...Array.from(ownedAccountsToRecalc).map(id => storage.recalcOwnedAccountUsage(id)),
      ...Array.from(virtualAccountsToRecalc).map(id => storage.recalcVirtualAccountUsage(id))
    ]);
    console.log(`[Soft Kill Switch] Recalculated usage for ${ownedAccountsToRecalc.size} owned + ${virtualAccountsToRecalc.size} virtual accounts`);

    console.log(`[Soft Kill Switch] Completed for user ${userId}: ${paused} campaigns paused, all accounts preserved`);
    return { paused, errors };

  } catch (error: any) {
    console.error(`[Soft Kill Switch] âœ— Fatal error for user ${userId}:`, error.message);
    return { paused, errors: errors + 1 };
  }
}

/**
 * Hard Kill Switch - Full revocation after grace period expires
 * 
 * Called after 15 days of unresolved subscription issues.
 * - Owned accounts are deleted from Unipile and marked disconnected
 * - Virtual accounts are returned to the pool for other users
 */
async function hardKillSwitch(userId: string, reason: string): Promise<{ disconnected: number; errors: number }> {
  console.log(`[Hard Kill Switch] Initiating for user ${userId}. Reason: ${reason}`);

  let disconnected = 0;
  let errors = 0;

  try {
    // Step 1: Pause ALL user's campaigns first (they shouldn't run anymore)
    // Include all statuses that could potentially run or be activated
    const userCampaigns = await storage.getCampaignsByUser(userId);
    const pauseableStatuses = ['active', 'pending_approval', 'under_moderation'];
    let pausedCount = 0;
    for (const campaign of userCampaigns) {
      if (pauseableStatuses.includes(campaign.status)) {
        await storage.updateCampaign(campaign.id, {
          status: 'paused',
          // FIX: Keep approvalStatus unless it was pending - then reject it
          approvalStatus: campaign.approvalStatus === 'pending' ? 'rejected' : campaign.approvalStatus
        });
        console.log(`[Hard Kill Switch] â¸ï¸ Paused campaign ${campaign.id} (${campaign.name}) - was: ${campaign.status}, approvalStatus: ${campaign.approvalStatus} â†’ ${campaign.approvalStatus === 'pending' ? 'rejected' : campaign.approvalStatus}`);
        pausedCount++;
      }
    }
    console.log(`[Hard Kill Switch] âœ… Paused ${pausedCount} campaigns for user ${userId}`);

    // Step 2: Get all accounts for this user
    const accounts = await storage.getAllownedLinkedinAccountsByUser(userId);
    console.log(`[Hard Kill Switch] Found ${accounts.length} accounts for user ${userId}`);

    for (const account of accounts) {
      try {
        const dbAccount = await storage.getOwnedLinkedinAccount(account.id);
        if (dbAccount) {
          // Owned account - delete from Unipile and mark disconnected
          if (dbAccount.unipileAccountId) {
            await deleteUnipileAccount(dbAccount.unipileAccountId, "Hard Kill Switch - Grace Period Expired");
          }
          await storage.updateOwnedLinkedinAccount(account.id, {
            status: "disconnected",
            unipileAccountId: null // Clear the Unipile ID since it's deleted
          });

          // Clean up pageAdminLinks that reference this owned account
          const ownedAccountPageLinks = await storage.getPageAdminLinksByOwnedLinkedinAccount(account.id);
          for (const link of ownedAccountPageLinks) {
            await storage.deletePageAdminLink(link.id);
            console.log(`[Hard Kill Switch] Deleted pageAdminLink ${link.id} for owned account`);
          }

          // Recalculate usage (will be 0 since campaigns are paused)
          await storage.recalcOwnedAccountUsage(account.id);
          console.log(`[Hard Kill Switch] âœ“ Owned account ${account.id} deleted from Unipile and disconnected`);
        } else {
          // Virtual account - unassign it (return to pool) but DON'T delete from Unipile
          const virtualAccount = await storage.getVirtualAccount(account.id);
          if (virtualAccount && virtualAccount.assignedUserId === userId) {
            // First, clear the virtualAccountId from any campaigns using this account
            const campaignsUsingAccount = await storage.getCampaignsByVirtualAccountId(virtualAccount.id);
            for (const campaign of campaignsUsingAccount) {
              await storage.updateCampaign(campaign.id, {
                virtualAccountId: null,
                status: 'paused'  // Ensure paused since they lose their account
              });
              console.log(`[Hard Kill Switch] Cleared virtual account from campaign ${campaign.id}`);
            }

            // Clean up pageAdminLinks that reference this virtual account
            const virtualAccountPageLinks = await storage.getPageAdminLinksByVirtualAccount(virtualAccount.id);
            for (const link of virtualAccountPageLinks) {
              await storage.deletePageAdminLink(link.id);
              console.log(`[Hard Kill Switch] Deleted pageAdminLink ${link.id} for virtual account`);
            }

            // Return to pool
            await storage.updateVirtualAccount(account.id, {
              status: "available",
              assignedUserId: null,
        
              assignedAt: null,
              usedUnits: 0  // Reset usage since no campaigns will use it
            });
            console.log(`[Hard Kill Switch] âœ“ Virtual account ${account.id} returned to pool`);
          }
        }
        disconnected++;
      } catch (accountError: any) {
        console.error(`[Hard Kill Switch] âœ— Error with account ${account.id}:`, accountError.message);
        errors++;
      }
    }

    // Clear grace period (user needs to restart fresh if they resubscribe)
    await storage.updateUser(userId, { gracePeriodStartedAt: null });

    console.log(`[Hard Kill Switch] Completed for user ${userId}: ${disconnected} accounts processed, ${errors} errors`);
    return { disconnected, errors };

  } catch (error: any) {
    console.error(`[Hard Kill Switch] âœ— Fatal error for user ${userId}:`, error.message);
    return { disconnected, errors: errors + 1 };
  }
}

/**
 * Clear grace period when user fixes their subscription
 * Called when payment succeeds or user resubscribes
 */
async function clearGracePeriod(userId: string): Promise<void> {
  const user = await storage.getUser(userId);
  if (user?.gracePeriodStartedAt) {
    await storage.updateUser(userId, { gracePeriodStartedAt: null });
    console.log(`[Grace Period] Cleared grace period for user ${userId} - subscription fixed`);
  }
}

/**
 * Process expired grace periods - called by scheduler
 * Finds users whose 15-day grace period has expired and triggers hard kill switch
 */
async function processExpiredGracePeriods(): Promise<void> {
  console.log(`[Grace Period] Checking for expired grace periods...`);

  try {
    const usersInGracePeriod = await storage.getUsersInGracePeriod();
    const now = new Date();
    let processed = 0;

    for (const user of usersInGracePeriod) {
      if (!user.gracePeriodStartedAt) continue;

      const gracePeriodStart = new Date(user.gracePeriodStartedAt);
      const daysSinceStart = (now.getTime() - gracePeriodStart.getTime()) / (1000 * 60 * 60 * 24);

      if (daysSinceStart >= GRACE_PERIOD_DAYS) {
        console.log(`[Grace Period] User ${user.id} grace period expired (${Math.floor(daysSinceStart)} days) - triggering hard kill switch`);
        await hardKillSwitch(user.id, `Grace period expired after ${GRACE_PERIOD_DAYS} days`);
        processed++;
      } else {
        console.log(`[Grace Period] User ${user.id} still in grace period (${Math.floor(daysSinceStart)}/${GRACE_PERIOD_DAYS} days)`);
      }
    }

    console.log(`[Grace Period] Processed ${processed} expired grace periods`);
  } catch (error: any) {
    console.error(`[Grace Period] Error processing expired grace periods:`, error.message);
  }
}

// Start grace period checker - runs daily (and once on startup after 1 minute delay)
setTimeout(() => {
  processExpiredGracePeriods().catch(console.error);
  gracePeriodCheckInterval = setInterval(() => {
    processExpiredGracePeriods().catch(console.error);
  }, 24 * 60 * 60 * 1000); // Run every 24 hours
}, 60 * 1000); // Wait 1 minute after server start

/**
 * Reactivate campaigns for a user after they fix their subscription
 * Called when a user resubscribes or fixes their payment method.
 * 
 * IMPORTANT: This function is designed for SOFT KILL SWITCH recovery (within 15 days).
 * After a HARD kill switch (15+ days), accounts are permanently revoked:
 * - Owned accounts: Deleted from Unipile, need to be reconnected from scratch
 * - Virtual accounts: Returned to pool, need to request new ones
 * - Campaigns: Lost their account assignments, need to be reconfigured
 * 
 * During soft kill switch recovery:
 * - Owned accounts still exist and just need status restored
 * - Virtual accounts remain assigned to user and just need status restored
 * - Campaigns can be reactivated as-is
 */
async function reactivateAllUserAccounts(userId: string): Promise<{ reactivated: number; errors: number }> {
  console.log(`[Reactivation] Initiating reactivation for user ${userId}`);

  // Clear grace period first
  await clearGracePeriod(userId);

  let reactivated = 0;
  let errors = 0;

  try {
    // Get user's accounts - after soft kill switch these should still be assigned
    // After hard kill switch, getAllownedLinkedinAccountsByUser returns only owned accounts (virtual ones are unassigned)
    const accounts = await storage.getAllownedLinkedinAccountsByUser(userId);
    for (const account of accounts) {
      try {
        // Check if it's an owned account
        const dbAccount = await storage.getOwnedLinkedinAccount(account.id);
        if (dbAccount) {
          // Owned account - only reactivate if it still has Unipile connection
          // After hard kill switch, unipileAccountId is null, so user needs to reconnect
          if (dbAccount.unipileAccountId && (account.status === "disconnected" || account.status === "maintenance")) {
            await storage.updateOwnedLinkedinAccount(account.id, { status: "active" });
            console.log(`[Reactivation] âœ… Reactivated owned account ${account.id}`);
            reactivated++;
          } else if (!dbAccount.unipileAccountId) {
            console.log(`[Reactivation] âš ï¸ Owned account ${account.id} has no Unipile connection - user needs to reconnect`);
          }
        } else {
          // Check if it's a virtual account still assigned to this user
          const virtualAccount = await storage.getVirtualAccount(account.id);
          if (virtualAccount && virtualAccount.assignedUserId === userId) {
            // Virtual account still assigned - can restore
            if (account.status === "maintenance" || virtualAccount.status === "maintenance") {
              // Only admin can fix maintenance status for virtual accounts
              console.log(`[Reactivation] âš ï¸ Virtual account ${account.id} is in maintenance - admin intervention required`);
            } else {
              await storage.updateVirtualAccount(account.id, { status: "assigned" });
              console.log(`[Reactivation] âœ… Reactivated virtual account ${account.id}`);
              reactivated++;
            }
          } else {
            console.log(`[Reactivation] âš ï¸ Virtual account ${account.id} no longer assigned to user - was returned to pool after hard kill switch`);
          }
        }
      } catch (err: any) {
        console.error(`[Reactivation] âŒ Error reactivating account ${account.id}:`, err.message);
        errors++;
      }
    }

    // Restart paused campaigns - but only if their assigned account is valid and active
    const ownedAccountsToRecalc = new Set<string>();
    const virtualAccountsToRecalc = new Set<string>();

    try {
      const campaigns = await storage.getCampaignsByUser(userId);
      for (const campaign of campaigns) {
        if (campaign.status === "paused") {
          let canReactivate = false;

          // Check if owned account is valid
          if (campaign.ownedLinkedinAccountId) {
            const ownedAccount = await storage.getOwnedLinkedinAccount(campaign.ownedLinkedinAccountId);
            // Account must exist, be active, and have Unipile connection
            if (ownedAccount && ownedAccount.status === 'active' && ownedAccount.unipileAccountId) {
              canReactivate = true;
            } else {
              console.log(`[Reactivation] âš ï¸ Campaign ${campaign.id} cannot reactivate - owned account invalid/disconnected`);
            }
          }
          // Check if virtual account is valid
          else if (campaign.virtualAccountId) {
            const virtualAccount = await storage.getVirtualAccount(campaign.virtualAccountId);
            // Account must exist, be assigned to this user, and be in assigned status
            if (virtualAccount &&
              virtualAccount.assignedUserId === userId &&
              virtualAccount.status === 'assigned' &&
              virtualAccount.unipileAccountId) {
              canReactivate = true;
            } else {
              console.log(`[Reactivation] âš ï¸ Campaign ${campaign.id} cannot reactivate - virtual account invalid/unassigned`);
            }
          }

          if (canReactivate) {
            // Virtual rented campaigns: check if they were ALREADY APPROVED before grace period
            // - If approvalStatus === 'approved': campaign was running fine, reactivate directly
            // - If approvalStatus !== 'approved': campaign was never approved, needs review
            if (campaign.accountSource === 'virtual_rented' && campaign.approvalStatus !== 'approved') {
              await storage.updateCampaign(campaign.id, {
                status: "pending_approval",
                approvalStatus: "pending"
              });
              console.log(`[Reactivation] âœ… Campaign ${campaign.id} set to pending_approval (virtual_rented, never approved)`);
              // Note: No usage recalc needed - pending_approval campaigns don't use capacity
            } else {
              // Owned campaigns OR already-approved virtual_rented campaigns can reactivate directly
              await storage.updateCampaign(campaign.id, { status: "active" });
              console.log(`[Reactivation] âœ… Restarted campaign ${campaign.id}`);

              // Track for usage recalc (only active campaigns affect usage)
              if (campaign.ownedLinkedinAccountId) ownedAccountsToRecalc.add(campaign.ownedLinkedinAccountId);
              if (campaign.virtualAccountId) virtualAccountsToRecalc.add(campaign.virtualAccountId);
            }
          }
        }
      }
    } catch (err: any) {
      console.error(`[Reactivation] âš ï¸ Error restarting campaigns:`, err.message);
    }

    // Recalculate usage for all affected accounts
    await Promise.all([
      ...Array.from(ownedAccountsToRecalc).map(id => storage.recalcOwnedAccountUsage(id)),
      ...Array.from(virtualAccountsToRecalc).map(id => storage.recalcVirtualAccountUsage(id))
    ]);
    console.log(`[Reactivation] âœ… Recalculated usage for ${ownedAccountsToRecalc.size} owned + ${virtualAccountsToRecalc.size} virtual accounts`);



    return { reactivated, errors };
  } catch (error: any) {
    console.error(`[Reactivation] âŒ Fatal error for user ${userId}:`, error.message);
    return { reactivated, errors: errors + 1 };
  }
}

/**
 * Extract LinkedIn company/organization identifier from a URL
 * Supports formats like:
 * - https://www.linkedin.com/company/unipile
 * - https://linkedin.com/company/12345
 * - https://www.linkedin.com/company/unipile/
 */
function extractCompanyIdentifier(companyUrl: string): string | null {
  try {
    // Trim whitespace and normalize the URL
    let normalizedUrl = companyUrl.trim();
    if (!normalizedUrl) return null;

    // Decode HTML entities (e.g., &#x2F; -> /)
    // This handles cases where the URL was HTML-encoded
    normalizedUrl = normalizedUrl
      .replace(/&#x2F;/gi, '/')
      .replace(/&#47;/gi, '/')
      .replace(/&amp;/gi, '&')
      .replace(/&#x3A;/gi, ':')
      .replace(/&#58;/gi, ':');

    const url = new URL(normalizedUrl);
    const pathParts = url.pathname.split('/').filter(Boolean);

    // Expected format: /company/{identifier}
    const companyIndex = pathParts.indexOf('company');
    if (companyIndex !== -1 && pathParts[companyIndex + 1]) {
      // Trim the identifier too in case of trailing spaces
      return pathParts[companyIndex + 1].trim();
    }

    return null;
  } catch (error) {
    console.error(`[extractCompanyIdentifier] Failed to parse URL: "${companyUrl}"`, error);
    return null;
  }
}

/**
 * Fetch LinkedIn company profile from Unipile API
 * Returns company details including organization URN
 */
async function getCompanyProfile(
  unipileAccountId: string,
  companyIdentifier: string
): Promise<{ urn: string; name: string; headline?: string; raw?: any } | null> {
  const unipileApiKey = process.env.UNIPILE_API_KEY;
  let unipileDsn = process.env.UNIPILE_DSN;

  if (!unipileApiKey || !unipileDsn) {
    console.error("[Unipile] Missing configuration for company profile lookup");
    return null;
  }

  if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
    unipileDsn = `https://${unipileDsn}`;
  }

  try {
    console.log(`[Unipile] Fetching company profile: ${companyIdentifier}`);

    const response = await fetch(
      `${unipileDsn}/api/v1/linkedin/company/${encodeURIComponent(companyIdentifier)}?account_id=${unipileAccountId}`,
      {
        headers: {
          "X-API-KEY": unipileApiKey,
        },
      }
    );

    if (!response.ok) {
      console.error(`[Unipile] Company profile lookup failed: ${response.status}`);
      return null;
    }

    const data = await response.json();
    // Log full object so we can inspect `viewer_permissions` without truncation
    console.log(`[Unipile] Company profile response:`, data);

    // Extract organization URN from response
    // Unipile typically returns urn, company_urn, or organization_urn
    const urn = data.urn || data.company_urn || data.organization_urn ||
      data.entity_urn || data.entityUrn ||
      (data.id ? `urn:li:organization:${data.id}` : null);

    if (!urn) {
      console.error("[Unipile] No organization URN found in company profile response");
      return null;
    }

    return {
      urn,
      name: data.name || data.company_name || companyIdentifier,
      headline: data.tagline || data.description,
      raw: data,
    };
  } catch (error: any) {
    console.error(`[Unipile] Error fetching company profile:`, error.message);
    return null;
  }
}


/**
 * Determine admin status from the company profile `viewer_permissions` object.
 */
function isAdminFromViewerPermissions(viewerPermissions: any): { isAdmin: boolean; reason?: string } {
  if (!viewerPermissions || typeof viewerPermissions !== 'object') return { isAdmin: false };

  const adminKeys = [
    'canManageAdminRoles',
    'canAssignRoles',
    'canEditOrganizationDetails',
    'canManageOrganizationSettings',
    'canEditPendingAdministrators',
    'canManageIntegrations',
    'canManageMessagingAccess',
    'canApproveContent',
    'canEditPageTheme',
    'canEditCustomTabs',
    'canPublishNewsletters',
    'canEditCareerPageSettings',
    'canViewBillingInformation',
    // Additional flags observed in company profile viewer_permissions that imply admin capabilities
    'canReadAdminDashboard',
    'canReadAdministrators',
    'canSeeOrganizationAdministrativePage',
    'canManageOrganizationalPageFollow',
    'canManageCareerPages',
    'canManageServicesPage',
    'canManageOrganizationCompetitors',
    'canEditProducts',
    'canEditCurators'
  ];

  for (const k of adminKeys) {
    if (viewerPermissions[k] === true) {
      return { isAdmin: true, reason: k };
    }
  }

  // Fallback: if there are organizationRoles with admin-like roles
  if (Array.isArray(viewerPermissions.organizationRoles)) {
    const adminRole = viewerPermissions.organizationRoles.find((r: any) =>
      r.role && ['ADMINISTRATOR', 'CONTENT_ADMINISTRATOR', 'ADMIN', 'CONTENT_ADMIN'].includes(String(r.role).toUpperCase())
    );
    if (adminRole) return { isAdmin: true, reason: 'organizationRoles' };
  }

  return { isAdmin: false };
}

/**
 * Force Follow - Make a rented account follow a LinkedIn organization
 * Required before the user can add the rented profile as a page admin
 */
async function forceFollowOrganization(
  unipileAccountId: string,
  organizationUrn: string
): Promise<{ success: boolean; error?: string }> {
  const unipileApiKey = process.env.UNIPILE_API_KEY;
  let unipileDsn = process.env.UNIPILE_DSN;

  if (!unipileApiKey || !unipileDsn) {
    return { success: false, error: "Unipile configuration missing" };
  }

  if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
    unipileDsn = `https://${unipileDsn}`;
  }

  try {
    console.log(`[Unipile] Force following organization: ${organizationUrn} with account ${unipileAccountId}`);

    // Convert organization URN to the followingState URN format
    // Input: urn:li:organization:12345 or urn:li:company:12345 or urn:li:fsd_company:12345
    // Output: urn:li:fsd_followingState:urn:li:fsd_company:12345
    let fsdUrn = organizationUrn;
    const orgMatch = organizationUrn.match(/urn:li:(organization|company|fsd_company):(.+)/);
    if (orgMatch) {
      fsdUrn = `urn:li:fsd_followingState:urn:li:fsd_company:${orgMatch[2]}`;
    }

    const requestBody = {
      body: {
        patch: {
          "$set": {
            following: true
          }
        }
      },
      account_id: unipileAccountId,
      method: "POST",
      request_url: `https://www.linkedin.com/voyager/api/feed/dash/followingStates/${fsdUrn}`,
      encoding: false
    };

    console.log(`[Unipile] Follow request body:`, JSON.stringify(requestBody, null, 2));

    const response = await fetch(`${unipileDsn}/api/v1/linkedin`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": unipileApiKey,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[Unipile] Force follow failed: ${response.status} - ${errorText}`);
      return { success: false, error: `Follow request failed: ${response.status}` };
    }

    const data = await response.json();
    console.log(`[Unipile] Force follow response:`, JSON.stringify(data, null, 2));

    return { success: true };
  } catch (error: any) {
    console.error(`[Unipile] Force follow error:`, error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Verify Admin Role - Check if the rented account has admin access to the organization
 * Tries multiple LinkedIn API endpoints since different URN formats may require different endpoints
 */
async function verifyAdminRole(
  unipileAccountId: string,
  organizationUrn: string
): Promise<{ isAdmin: boolean; role?: string; error?: string }> {
  const unipileApiKey = process.env.UNIPILE_API_KEY;
  let unipileDsn = process.env.UNIPILE_DSN;

  if (!unipileApiKey || !unipileDsn) {
    return { isAdmin: false, error: "Unipile configuration missing" };
  }

  if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
    unipileDsn = `https://${unipileDsn}`;
  }

  try {
    // Transform URN format if needed
    // Unipile expects urn:li:fsd_company:XXXXX format, but we may have urn:li:organization:XXXXX
    let companyIdentifier = organizationUrn;
    const orgMatch = organizationUrn.match(/urn:li:(organization|company|fsd_company):(.+)/);
    if (orgMatch) {
      companyIdentifier = `urn:li:fsd_company:${orgMatch[2]}`;
      console.log(`[Unipile] Transformed URN from ${organizationUrn} to ${companyIdentifier}`);
    }

    // Always attempt to fetch the company profile from Unipile and prefer the
    // `viewer_permissions` block for admin checks (more reliable).
    console.log(`[Unipile] Resolving company profile for identifier: ${companyIdentifier}`);
    const companyProfile = await getCompanyProfile(unipileAccountId, companyIdentifier);
    if (companyProfile && companyProfile.raw) {
      const vp = companyProfile.raw.viewer_permissions || companyProfile.raw.viewerPermissions;
      if (vp) {
        const permCheck = isAdminFromViewerPermissions(vp);
        if (permCheck.isAdmin) {
          console.log(`[Unipile] Admin determined from viewer_permissions (${permCheck.reason}) for ${companyProfile.urn}`);
          return { isAdmin: true, role: 'ADMINISTRATOR' };
        }
        console.log(`[Unipile] viewer_permissions present but no admin flags for ${companyProfile.urn}`);
      } else {
        console.log(`[Unipile] viewer_permissions not present in company profile for ${companyProfile.urn}`);
      }

      // Ensure organizationUrn is normalized for fallback checks
      if (companyProfile.urn) organizationUrn = companyProfile.urn;
    } else {
      console.log(`[Unipile] Could not fetch company profile for identifier: ${organizationUrn}. Falling back to direct endpoints.`);
    }

    console.log(`[Unipile] Verifying admin role for org: ${organizationUrn} with account ${unipileAccountId}`);

    // NOTE: The previous implementation attempted multiple LinkedIn endpoints
    // and parsed various response formats to determine admin status. That
    // logic is commented out for now to avoid unreliable checks. We will
    // rely solely on `viewer_permissions` and `organizationRoles` provided by
    // the company profile endpoint above.

    // If we reached here, companyProfile did not indicate admin status.
    return { isAdmin: false };
  } catch (error: any) {
    console.error(`[Unipile] Admin verification error:`, error.message);
    return { isAdmin: false, error: error.message };
  }
}

/**
 * Register all application routes and middleware
 */
export function registerRoutes(app: Express): Server {
  // SECURITY: Apply sanitization to all routes (before other middleware)
  app.use(sanitizeInput());
  app.use(sanitizeResponse());

  // SECURITY: Apply audit logging to all API routes
  app.use('/api', auditLog(storage));

  // SECURITY: Apply stricter rate limiting to sensitive auth endpoints
  app.use('/api/auth/login', strictRateLimit);
  app.use('/api/auth/register', strictRateLimit);
  app.use('/api/auth/forgot-password', strictRateLimit);
  app.use('/api/auth/reset-password', strictRateLimit);

  // SECURITY: Webhook rate limiting
  app.use('/api/payments/stripe/webhook', webhookRateLimit);
  app.use('/api/linkedin/webhook', webhookRateLimit);

  // ============================================================
  // AUTHENTICATION ROUTES
  // ============================================================
  // Auth routes
  app.post("/api/auth/register", async (req, res) => {
    try {
      const { username, password, email } = req.body;

      const parsed = insertUserSchema.parse({ username, password, email });

      if (!parsed.username || !parsed.password || !parsed.email) {
        return res.status(400).json({ message: "Username, password, and email are required" });
      }

      const existingUser = await storage.getUserByUsername(parsed.username);
      if (existingUser) {
        return res.status(400).json({ message: "Username already exists" });
      }

      const existingEmail = await storage.getUserByEmail(parsed.email);
      if (existingEmail) {
        return res.status(400).json({ message: "Email already exists" });
      }

      const hashedPassword = await hash(parsed.password, 10);

      const user = await storage.createUser({
        username: parsed.username,
        password: hashedPassword,
        email: parsed.email,
        isEmailVerified: true,
        emailVerificationCode: null,
        emailVerificationExpires: null
      });

      // Send notification to admin
      try {
        const { sendAdminNewUserEmail } = await import('./services/email');
        // Fire and forget admin email is fine, or catch it separately if strict
        sendAdminNewUserEmail(user.username || 'Unknown', user.email || 'No email').catch(console.error);

      } catch (emailError: any) {
        console.error('[Registration Email Error]', emailError);
        // Surface error to user so they know email failed
        return res.status(500).json({
          message: `Account created, but failed to send verification email: ${emailError.message}. Please contact support.`
        });
      }

      req.session.userId = user.id;
      req.session.isAdmin = user.isAdmin;
      res.json({
        id: user.id,
        username: user.username,
        email: user.email,
        isAdmin: user.isAdmin,
        isEmailVerified: true,
        message: "Registration successful."
      });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });





  app.post("/api/auth/login", async (req, res) => {
    try {
      const { identifier, password } = req.body;
      console.log(`[Auth] Login attempt for identifier: ${identifier} from IP: ${req.ip}`);

      // Support login by email or username
      let user;
      if (identifier && identifier.includes('@')) {
        user = await storage.getUserByEmail(identifier);
      } else {
        user = await storage.getUserByUsername(identifier);
      }

      if (!user || !user.password || !(await compare(password, user.password))) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      req.session.userId = user.id;
      req.session.isAdmin = user.isAdmin;
      res.json({
        id: user.id,
        username: user.username,
        email: user.email,
        isAdmin: user.isAdmin,
        isEmailVerified: user.isEmailVerified
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Forgot password - send reset email
  app.post("/api/auth/forgot-password", async (req, res) => {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({ message: "Email is required" });
      }

      const user = await storage.getUserByEmail(email);

      // Always return success to prevent email enumeration attacks
      if (!user) {
        return res.json({ message: "If an account with that email exists, you will receive a password reset link." });
      }

      // Generate a secure token
      const crypto = await import('crypto');
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now

      // Store the token
      await storage.createPasswordResetToken(user.id, token, expiresAt);

      // Build reset URL - always use production domain for emails
      const resetLink = `https://warmlike.com/reset-password?token=${token}`;

      // Send the email
      const { sendPasswordResetEmail } = await import('./services/email');
      const result = await sendPasswordResetEmail(email, resetLink, user.username || undefined);
      if (!result.success) {
        throw new Error(result.error || "Failed to send email");
      }

      res.json({ message: "If an account with that email exists, you will receive a password reset link." });
    } catch (error: any) {
      console.error('[Forgot Password Error]', error);
      res.status(500).json({ message: "Failed to process request. Please try again." });
    }
  });

  // Reset password with token
  app.post("/api/auth/reset-password", async (req, res) => {
    try {
      const { token, password } = req.body;

      if (!token || !password) {
        return res.status(400).json({ message: "Token and password are required" });
      }

      // Validate password strength
      if (password.length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters" });
      }
      if (!/[A-Z]/.test(password)) {
        return res.status(400).json({ message: "Password must contain at least one uppercase letter" });
      }
      if (!/[a-z]/.test(password)) {
        return res.status(400).json({ message: "Password must contain at least one lowercase letter" });
      }
      if (!/[0-9]/.test(password)) {
        return res.status(400).json({ message: "Password must contain at least one number" });
      }

      // Get and validate the token
      const resetToken = await storage.getPasswordResetToken(token);

      if (!resetToken) {
        return res.status(400).json({ message: "Invalid or expired reset link" });
      }

      if (resetToken.usedAt) {
        return res.status(400).json({ message: "This reset link has already been used" });
      }

      if (new Date() > resetToken.expiresAt) {
        return res.status(400).json({ message: "This reset link has expired" });
      }

      // Hash the new password and update user
      const hashedPassword = await hash(password, 10);
      await storage.updateUser(resetToken.userId, { password: hashedPassword });

      // Mark token as used
      await storage.markPasswordResetTokenUsed(token);

      // Clean up expired tokens
      await storage.deleteExpiredPasswordResetTokens();

      res.json({ message: "Password has been reset successfully" });
    } catch (error: any) {
      console.error('[Reset Password Error]', error);
      res.status(500).json({ message: "Failed to reset password. Please try again." });
    }
  });

  // Verify reset token (for UI to check if token is valid)
  app.get("/api/auth/verify-reset-token", async (req, res) => {
    try {
      const { token } = req.query;

      if (!token || typeof token !== 'string') {
        return res.status(400).json({ valid: false, message: "Token is required" });
      }

      const resetToken = await storage.getPasswordResetToken(token);

      if (!resetToken) {
        return res.status(400).json({ valid: false, message: "Invalid or expired reset link" });
      }

      if (resetToken.usedAt) {
        return res.status(400).json({ valid: false, message: "This reset link has already been used" });
      }

      if (new Date() > resetToken.expiresAt) {
        return res.status(400).json({ valid: false, message: "This reset link has expired" });
      }

      res.json({ valid: true });
    } catch (error: any) {
      res.status(500).json({ valid: false, message: "Failed to verify token" });
    }
  });

  app.post("/api/auth/logout", async (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: "Failed to logout" });
      }
      res.json({ message: "Logged out successfully" });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    // Auth guaranteed by global middleware

    const user = await storage.getUser(req.session.userId!);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Compute subscription status from subscriptions table (source of truth)
    const userSubscriptions = await storage.getAllSubscriptionsByUser(user.id);
    const activeSubscriptions = userSubscriptions.filter((s: any) =>
      s.status === 'active' || s.status === 'trialing'
    );

    // Determine effective tier and status from active subscriptions
    let subscriptionTier = 'free';
    let subscriptionStatus = 'inactive';

    if (activeSubscriptions.length > 0) {
      subscriptionStatus = activeSubscriptions.some((s: any) => s.status === 'trialing') ? 'trialing' : 'active';
      // Priority: custom > onetime > rented > owned
      if (activeSubscriptions.some((s: any) => s.plan === 'custom')) {
        subscriptionTier = 'custom';
      } else if (activeSubscriptions.some((s: any) => s.plan === 'onetime')) {
        subscriptionTier = 'onetime';
      } else if (activeSubscriptions.some((s: any) => s.plan === 'rented')) {
        subscriptionTier = 'rented';
      } else if (activeSubscriptions.some((s: any) => s.plan === 'owned')) {
        subscriptionTier = 'owned';
      }
    }

    res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      isAdmin: user.isAdmin,
      isEmailVerified: user.isEmailVerified
    });
  });

  // Webhook routes (per-campaign)
  app.get("/api/webhooks", async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ message: "Not authenticated" });
    try {
      const hooks = await storage.getWebhooksByUser(req.session.userId);
      res.json(hooks);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/campaigns/:id/webhook", async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ message: "Not authenticated" });
    try {
      const campaign = await storage.getCampaign(req.params.id);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      if (campaign.userId !== req.session.userId && !req.session.isAdmin) return res.status(403).json({ message: "Forbidden" });

      const hook = await storage.getWebhookForCampaign(req.params.id);
      res.json({ webhook: hook || null });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Campaign webhook: Allow configuration without subscription (setup)
  app.put("/api/campaigns/:id/webhook", async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ message: "Not authenticated" });
    try {
      const { url } = req.body;
      const campaign = await storage.getCampaign(req.params.id);
      if (!campaign) return res.status(404).json({ message: "Campaign not found" });
      // SECURITY: Check ownership with admin bypass, use 404 to avoid revealing existence
      if (campaign.userId !== req.session.userId && !req.session.isAdmin) return res.status(404).json({ message: "Campaign not found" });

      // If empty URL -> delete existing webhook
      if (!url || !url.trim()) {
        const existing = await storage.getWebhookForCampaign(req.params.id);
        if (existing) await storage.deleteWebhook(existing.id);
        return res.json({ success: true, webhook: null });
      }

      // Validate URL format
      try {
        new URL(url);
      } catch {
        return res.status(400).json({ message: "Invalid URL format" });
      }

      const hook = await storage.upsertWebhookForCampaign(req.session.userId, req.params.id, url);
      res.json({ success: true, webhook: hook });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Register modular routes for feeds and filters
  app.use("/api/feeds", (req, res, next) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    next();
  }, feedsRoutes);

  app.use("/api/filters", (req, res, next) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    next();
  }, filtersRoutes);

  // Campaign routes
  app.get("/api/campaigns", async (req, res) => {
    // Global auth middleware ensures req.session.userId exists
    try {
      const campaigns = await storage.getCampaignsWithReactionCounts(req.session.userId!);

      // Fetch peding change requests for each campaign
      const campaignsWithChanges = await Promise.all(campaigns.map(async (c) => {
        const changeRequest = await storage.getCampaignChangeRequestByCampaignId(c.id);
        return {
          ...c,
          pendingChanges: changeRequest && changeRequest.status === 'pending' ? changeRequest : null
        };
      }));

      res.json(campaignsWithChanges);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/campaigns", campaignRateLimit, async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const feedId = req.body.feedId;

      // Validate feed exists
      if (feedId) {
        const feed = await storage.getFeed(feedId);
        if (!feed) {
          return res.status(400).json({ message: "Selected post feed not found." });
        }
      }

      // Require feedId
      if (!feedId) {
        return res.status(400).json({ message: "Post feed selection is required." });
      }

      // Build searchParams from client's explicit params, or from the feed
      let searchParams = req.body.searchParams as LinkedInSearchParams | undefined;

      console.log(`[Routes DEBUG] Creating campaign - received searchParams:`, {
        hasSearchParams: !!searchParams,
        searchParamsKeys: searchParams ? Object.keys(searchParams) : [],
        feedId: feedId
      });

      // Check if searchParams is empty (null, undefined, or empty object)
      const isEmptySearchParams = !searchParams ||
        (typeof searchParams === 'object' && Object.keys(searchParams).length === 0);

      if (isEmptySearchParams && feedId) {
        const feed = await storage.getFeed(feedId);
        console.log(`[Routes DEBUG] Loading feed ${feedId} (searchParams was empty):`, {
          feedExists: !!feed,
          hasFeedSearchParams: !!feed?.searchParams,
          feedSearchParamsKeys: feed?.searchParams ? Object.keys(feed.searchParams as any) : [],
          feedUrl: feed?.url
        });
        if (feed?.searchParams) {
          searchParams = feed.searchParams as LinkedInSearchParams;
        } else if (feed?.url) {
          searchParams = parseLinkedInSearchUrl(feed.url);
        }
      }

      // Ensure booleanQuery is always populated from structured fields
      if (searchParams) {
        const booleanQuery = constructBooleanQueryFromParams(searchParams);
        console.log(`[Routes DEBUG] Constructed booleanQuery: "${booleanQuery}"`);
        if (booleanQuery && !(searchParams as any).booleanQuery) {
          searchParams = { ...searchParams, booleanQuery };
        }
      }

      console.log(`[Routes DEBUG] Final searchParams for campaign:`, {
        hasSearchParams: !!searchParams,
        searchParamsKeys: searchParams ? Object.keys(searchParams) : [],
        booleanQuery: searchParams?.booleanQuery
      });

      const campaignData = insertCampaignSchema.parse({
        ...req.body,
        feedUrl: "",
        userId: req.session.userId,
        searchParams: searchParams || {}
      });

      // Validate accountSource - only 'owned' and 'virtual_rented' are supported
      if (campaignData.accountSource && !['owned', 'virtual_rented'].includes(campaignData.accountSource)) {
        return res.status(400).json({ message: "Invalid account source. Must be 'owned' or 'virtual_rented'." });
      }

      // Handle virtual_rented campaigns - these bypass normal validation and go to admin approval
      if (campaignData.accountSource === 'virtual_rented') {
        // SECURITY CHECK: Verify user has a Virtually Rented Engine subscription (admin bypasses)
        const context = (req as any).subscriptionContext;

        // Admin bypasses all subscription checks for virtual rented
        if (!context?.isAdmin) {
          if (!context?.aggregatedEntitlements?.canRequestRentedAccounts) {
            return res.status(402).json({
              message: "Virtual rented campaigns require a Virtually Rented Engine subscription. Please upgrade your plan.",
              upgradeRequired: true,
              currentTier: context?.tier || 'free',
            });
          }

          // Check if user selected an existing assigned virtual account
          const selectedVirtualAccountId = req.body.selectedVirtualAccountId;
          let isReusingExistingAccount = false;

          if (selectedVirtualAccountId) {
            // Verify this virtual account is already assigned to the user and has capacity
            const selectedAccount = await storage.getVirtualAccount(selectedVirtualAccountId);
            if (selectedAccount && selectedAccount.assignedUserId === req.session.userId) {
              // Check if this account has capacity for the new campaign
              const requiredUnits = campaignData.frequency === 15 ? 4 : campaignData.frequency === 30 ? 2 : 1;
              const campaignsOnAccount = await storage.getCampaignsByVirtualAccountId(selectedVirtualAccountId);
              const activeCampaigns = campaignsOnAccount.filter(c => c.status === 'active' || c.status === 'pending_approval');
              const usedUnits = activeCampaigns.reduce((sum, c) => {
                return sum + (c.frequency === 15 ? 4 : c.frequency === 30 ? 2 : 1);
              }, 0);
              const availableUnits = 4 - usedUnits;

              if (availableUnits >= requiredUnits) {
                isReusingExistingAccount = true;
              } else {
                return res.status(409).json({
                  message: `Selected virtual account is at capacity (${usedUnits}/4 units used). Try a lower frequency or select a different account.`,
                  errorCode: "ACCOUNT_CAPACITY_EXCEEDED",
                  usedUnits,
                  requiredUnits,
                  availableUnits,
                });
              }
            }
          }

          // Only check rented account slot limits if NOT reusing an existing account
          // Users can create multiple campaigns with the same assigned virtual account
          if (!isReusingExistingAccount) {
            // Check rented account limits INCLUDING pending requests
            const agg = context.aggregatedEntitlements;
            const pendingRequests = await storage.getRentedAccountRequestsByUser(req.session.userId!);
            const pendingCount = pendingRequests.filter(r => r.status === 'pending').length;
            const assignedAccountCount = context.rentedAccountCount;
            const totalRentedUsed = assignedAccountCount + pendingCount;

            // Admin bypass: Admins have unlimited virtual accounts
            const hasUnlimitedSlots = agg.maxRentedAccounts === -1 || agg.maxRentedAccounts === Infinity;

            if (!hasUnlimitedSlots && totalRentedUsed >= agg.maxRentedAccounts) {
              // Create a helpful message based on what's using the slots
              let helpMessage = "";
              if (pendingCount > 0) {
                helpMessage = `You have ${pendingCount} pending request(s) awaiting admin approval. Wait for approval or cancel a pending campaign to free up a slot.`;
              } else {
                helpMessage = `All ${agg.maxRentedAccounts} of your rented account slots are in use. Upgrade your plan to add more slots.`;
              }

              return res.status(402).json({
                message: helpMessage,
                errorCode: "RENTED_LIMIT_REACHED",
                upgradeRequired: true,
                currentTier: context.tier,
                limit: agg.maxRentedAccounts,
                current: totalRentedUsed,
                assigned: assignedAccountCount,
                pending: pendingCount,
              });
            }
          }
        }

        // Virtual rented campaigns require a page to react as organization
        if (campaignData.reactActorType === 'organization' && !campaignData.reactAsPageId) {
          return res.status(400).json({ message: "Please select a company page to react as for virtual rented campaigns" });
        }

        // If user selected an existing virtual account, validate capacity and set it on the campaign
        if (req.body.selectedVirtualAccountId) {
          // Validate virtual account capacity
          const requiredUnits = campaignData.frequency === 15 ? 4 : campaignData.frequency === 30 ? 2 : 1;
          const capacityCheck = await storage.checkVirtualAccountCapacity(
            req.body.selectedVirtualAccountId,
            requiredUnits
          );

          if (!capacityCheck.available) {
            return res.status(409).json({
              available: false,
              requiredUnits,
              usedUnits: capacityCheck.usedUnits,
              totalUnits: capacityCheck.totalUnits,
              message: `Virtual account capacity exceeded. Required ${requiredUnits} units but only ${capacityCheck.totalUnits - capacityCheck.usedUnits} units are free.`
            });
          }

          campaignData.virtualAccountId = req.body.selectedVirtualAccountId;
          campaignData.ownedLinkedinAccountId = null;

          // If reacting as organization, get the page URN
          if (campaignData.reactAsPageId) {
            const page = await storage.getLinkedinPage(campaignData.reactAsPageId);
            if (page) {
              campaignData.reactAsActorUrn = page.pageUrn;
            }
          }
        }

        // ALL virtual account campaigns MUST go through moderation to protect pool accounts
        // This applies whether using existing virtual account or requesting a new one
        campaignData.status = 'pending_approval';
        campaignData.approvalStatus = 'pending';
        campaignData.approvalSubmittedAt = new Date();

        // If a ownedLinkedinAccountId was provided (existing virtual account), verify it's a rented account for this user
        if (campaignData.ownedLinkedinAccountId) {
          const account = await storage.getOwnedLinkedinAccount(campaignData.ownedLinkedinAccountId);
          if (!account || account.userId !== req.session.userId || account.accountType !== 'rented') {
            // If invalid, clear it - it will be newly assigned by admin
            campaignData.ownedLinkedinAccountId = null;
          }
        } else {
          // If no account provided, it will be assigned after admin approval
          campaignData.ownedLinkedinAccountId = null;
        }

        // If reacting as organization, get the page URN for later use
        if (campaignData.reactAsPageId) {
          const page = await storage.getLinkedinPage(campaignData.reactAsPageId);
          if (page) {
            campaignData.reactAsActorUrn = page.pageUrn;
          }
        }

        const campaign = await storage.createCampaign(campaignData);

        // Check if a rented account request already exists for this campaign
        const existingRequests = await storage.getRentedAccountRequestsByCampaign(campaign.id);

        if (existingRequests.length === 0) {
          // Create a rented account request for this campaign
          await storage.createRentedAccountRequest({
            userId: req.session.userId!,
            campaignId: campaign.id,
            status: 'pending',
            notes: `Virtual account request for campaign: ${campaignData.name}`,
          });

          // Notify admin of new virtual account request
          try {
            const user = await storage.getUser(req.session.userId!);
            const { sendAdminRentedRequestEmail } = await import('./services/email');
            if (user) {
              await sendAdminRentedRequestEmail(user.username || 'Unknown', campaign.name);
            }
          } catch (emailError) {
            console.error('[Admin Request Email Error]', emailError);
          }
        }

        // Notify admin of campaign pending approval
        try {
          const user = await storage.getUser(req.session.userId!);
          const { sendAdminCampaignPendingEmail } = await import('./services/email');
          if (user) {
            await sendAdminCampaignPendingEmail(user.username || 'Unknown', campaign.name);
          }
        } catch (emailError) {
          console.error('[Admin Campaign Pending Email Error]', emailError);
        }

        return res.status(201).json({
          ...campaign,
          message: "Campaign submitted for admin approval. A virtual account will be assigned after review."
        });
      }

      // Standard owned account flow - check account capacity
      // For owned accounts, ownedLinkedinAccountId is required
      if (campaignData.accountSource === 'owned' && !campaignData.ownedLinkedinAccountId) {
        return res.status(400).json({
          message: "Please select a LinkedIn account for your campaign. Every campaign must have an account attached."
        });
      }

      if (campaignData.ownedLinkedinAccountId) {
        // Validate frequency and calculate required units (allowed: 15,30,60)
        const allowedFrequencies = [15, 30, 60];
        if (!allowedFrequencies.includes(campaignData.frequency)) {
          return res.status(400).json({ message: `Invalid frequency. Allowed values: ${allowedFrequencies.join(",")}` });
        }

        // Calculate units needed based on frequency: M15=4, M30=2, M60=1
        const requiredUnits = campaignData.frequency === 15 ? 4 : campaignData.frequency === 30 ? 2 : 1;

        const capacityCheck = await storage.checkOwnedAccountCapacity(
          campaignData.ownedLinkedinAccountId,
          requiredUnits
        );

        if (!capacityCheck.available) {
          return res.status(409).json({
            available: false,
            requiredUnits,
            usedUnits: capacityCheck.usedUnits,
            totalUnits: capacityCheck.totalUnits,
            message: `Account capacity exceeded for account ${campaignData.ownedLinkedinAccountId}. Required ${requiredUnits} units but only ${capacityCheck.totalUnits - capacityCheck.usedUnits} units are free.`
          });
        }

      }

      // CRITICAL: If campaign is set to react as organization, verify account-page link is set up before allowing 'active' status
      if (campaignData.reactActorType === 'organization') {
        if (!campaignData.reactAsPageId) {
          return res.status(400).json({ message: "Please select a company page to react as" });
        }

        const page = await storage.getLinkedinPage(campaignData.reactAsPageId);
        if (!page) {
          return res.status(400).json({ message: "Selected company page not found" });
        }

        // Check if the specific account-page link is verified
        let isAccountPageVerified = false;
        if (campaignData.ownedLinkedinAccountId) {
          const pageAdminLinks = await storage.getPageAdminLinksByPage(page.id);
          const existingLink = pageAdminLinks.find(link =>
            link.ownedLinkedinAccountId === campaignData.ownedLinkedinAccountId && link.adminVerified
          );
          isAccountPageVerified = !!existingLink;
        }

        // If trying to set as active but page setup not complete, force to paused (UI will show 'Page Setup Required')
        if (campaignData.status === 'active' && !isAccountPageVerified) {
          campaignData.status = 'paused';
          console.log(`[Campaigns] Forcing new campaign "${campaignData.name}" to paused because account-page link is not verified`);
        } else if (!isAccountPageVerified && campaignData.status === 'active') {
          // If page setup not complete and trying to be active, set to paused
          campaignData.status = 'paused';
          console.log(`[Campaigns] Setting campaign "${campaignData.name}" to paused until page verification is complete`);
        }
      }

      const campaign = await storage.createCampaign(campaignData);

      // Notify admin of new campaign
      try {
        const user = await storage.getUser(req.session.userId!);
        const { sendAdminNewCampaignEmail } = await import('./services/email');
        if (user) {
          await sendAdminNewCampaignEmail(user.username || 'Unknown', campaign.name, campaignData.accountSource || 'owned');
        }
      } catch (emailError) {
        console.error('[Admin Campaign Email Error]', emailError);
      }

      // Persist slot usage on the account if campaign is active and linked to an account
      if (campaign.ownedLinkedinAccountId && campaign.status === 'active') {
        await storage.recalcOwnedAccountUsage(campaign.ownedLinkedinAccountId);
      }
      if (campaign.virtualAccountId && campaign.status === 'active') {
        await storage.recalcVirtualAccountUsage(campaign.virtualAccountId);
      }
      res.json(campaign);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Campaign updates: Allow editing without subscription, but activation requires subscription
  app.patch("/api/campaigns/:id", campaignRateLimit, async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      // Resolve searchParams from Feed object if feedId is being updated
      if (req.body.feedId) {
        const feed = await storage.getFeed(req.body.feedId);
        if (feed?.searchParams) {
          req.body.searchParams = feed.searchParams;
        } else if (feed?.url) {
          // Extract searchParams from the feed's URL
          req.body.searchParams = parseLinkedInSearchUrl(feed.url);
        }
        // Ensure feedUrl is not stored
        req.body.feedUrl = "";
      }

      // Ensure booleanQuery is always populated from structured fields
      if (req.body.searchParams) {
        const searchParams = req.body.searchParams as LinkedInSearchParams;
        const booleanQuery = constructBooleanQueryFromParams(searchParams);
        if (booleanQuery && !(searchParams as any).booleanQuery) {
          req.body.searchParams = { ...searchParams, booleanQuery };
        }
      }

      const campaign = await storage.getCampaign(req.params.id);
      if (!campaign || campaign.userId !== req.session.userId) {
        return res.status(404).json({ message: "Campaign not found" });
      }

      // FREEMIUM: Get subscription context to check activation permission
      const context = await getSubscriptionContext(req.session.userId!);

      // CRITICAL FIX: Check subscription campaign limit when activating a campaign
      // This prevents users from bypassing limits by creating paused campaigns then activating them
      const isActivating = req.body.status === 'active' && campaign.status !== 'active';
      if (isActivating) {
        // FREEMIUM: Require subscription to activate campaigns
        if (!context.isAdmin && !context.isActive) {
          return res.status(402).json({
            message: "Active subscription required to activate campaigns.",
            upgradeUrl: "/subscription",
          });
        }

        // Check campaign limits when activating
        if (!context.isAdmin && context.isActive) {
          const maxCampaigns = context.aggregatedEntitlements.maxCampaigns;
          // Count currently active campaigns (excluding this one if it's already counted)
          const activeCampaignCount = await storage.getActiveCampaignsCount(req.session.userId!);
          if (maxCampaigns !== -1 && activeCampaignCount >= maxCampaigns) {
            return res.status(402).json({
              message: `Active campaign limit reached (${activeCampaignCount}/${maxCampaigns}). Pause another campaign or upgrade your subscription.`,
              upgradeUrl: "/subscription",
            });
          }
        }

        // For virtual rented campaigns only - check approval status
        if (campaign.accountSource === 'virtual_rented') {
          if (campaign.approvalStatus === 'pending') {
            return res.status(400).json({
              message: "Cannot activate campaign - awaiting admin approval for virtual account assignment."
            });
          }
          if (campaign.approvalStatus === 'rejected') {
            return res.status(400).json({
              message: "Cannot activate campaign - your virtual account request was rejected by the admin."
            });
          }
          // Block activation of pending_approval or rejected campaigns (status check as backup)
          if (campaign.status === 'pending_approval') {
            return res.status(400).json({
              message: "Cannot activate campaign - awaiting admin approval."
            });
          }
          if (campaign.status === 'rejected') {
            return res.status(400).json({
              message: "Cannot activate campaign - the campaign was rejected."
            });
          }
        }
        // Block activation if no account is assigned (for virtual_rented campaigns)
        if (campaign.accountSource === 'virtual_rented' && !campaign.virtualAccountId && !campaign.ownedLinkedinAccountId) {
          return res.status(400).json({
            message: "Cannot activate campaign - no virtual account has been assigned yet."
          });
        }

        // CRITICAL: Block activation if campaign is set to react as organization but page is not verified
        if (campaign.reactActorType === 'organization') {
          if (!campaign.reactAsPageId && !campaign.reactAsActorUrn) {
            return res.status(400).json({
              message: "Cannot activate campaign - no company page is selected. Please edit the campaign and select a company page."
            });
          }
          if (campaign.reactAsPageId) {
            const linkedinPage = await storage.getLinkedinPage(campaign.reactAsPageId);
            if (!linkedinPage) {
              return res.status(400).json({
                message: "Cannot activate campaign - the selected company page no longer exists. Please edit the campaign and select a different page."
              });
            }
            // Check if the campaign's specific account has admin access to this page
            const effectiveAccountId = campaign.accountSource === 'virtual_rented'
              ? campaign.virtualAccountId
              : campaign.ownedLinkedinAccountId;

            if (effectiveAccountId) {
              const adminLink = await storage.getPageAdminLinkByPageAndAccount(
                linkedinPage.id,
                campaign.accountSource === 'virtual_rented' ? undefined : effectiveAccountId,
                campaign.accountSource === 'virtual_rented' ? effectiveAccountId : undefined
              );

              if (!adminLink || !adminLink.adminVerified) {
                return res.status(400).json({
                  message: `Cannot activate campaign - the assigned account is not set up as admin for page "${linkedinPage.pageName}". Please complete page setup.`,
                  requiresPageSetup: true,
                  pageId: linkedinPage.id,
                  pageName: linkedinPage.pageName
                });
              }
            } else if (!linkedinPage.isVerified) {
              // Fallback for campaigns without assigned account - check if page has any verified admin
              return res.status(400).json({
                message: `Cannot activate campaign - company page "${linkedinPage.pageName}" is not set up yet. Please complete the page setup first by verifying admin access.`,
                requiresPageSetup: true,
                pageId: linkedinPage.id,
                pageName: linkedinPage.pageName
              });
            }
          }
        }
      }

      // Attach context for downstream use
      (req as any).subscriptionContext = context;

      // Check account capacity if updating account, frequency, OR setting status to 'active'
      const isChangingAccountOrFrequency = req.body.ownedLinkedinAccountId || req.body.virtualAccountId || req.body.frequency !== undefined;

      if (isActivating || isChangingAccountOrFrequency) {
        const ownedLinkedinAccountId = req.body.ownedLinkedinAccountId || campaign.ownedLinkedinAccountId;
        const virtualAccountId = req.body.virtualAccountId || campaign.virtualAccountId;
        const frequency = req.body.frequency !== undefined ? req.body.frequency : campaign.frequency;

        const allowedFrequencies = [15, 30, 60];
        if (!allowedFrequencies.includes(frequency)) {
          return res.status(400).json({ message: `Invalid frequency. Allowed values: ${allowedFrequencies.join(",")}` });
        }

        const requiredUnits = frequency === 15 ? 4 : frequency === 30 ? 2 : 1;

        // Check owned account capacity
        if (ownedLinkedinAccountId) {
          const capacityCheck = await storage.checkOwnedAccountCapacity(
            ownedLinkedinAccountId,
            requiredUnits,
            campaign.id  // Exclude this campaign from the check
          );

          if (!capacityCheck.available) {
            return res.status(409).json({
              available: false,
              requiredUnits,
              usedUnits: capacityCheck.usedUnits,
              totalUnits: capacityCheck.totalUnits,
              message: `Account capacity exceeded for account ${ownedLinkedinAccountId}. Required ${requiredUnits} units but only ${capacityCheck.totalUnits - capacityCheck.usedUnits} units are free.`
            });
          }
        }

        // Check virtual account capacity
        if (virtualAccountId) {
          const capacityCheck = await storage.checkVirtualAccountCapacity(
            virtualAccountId,
            requiredUnits,
            campaign.id  // Exclude this campaign from the check
          );

          if (!capacityCheck.available) {
            return res.status(409).json({
              available: false,
              requiredUnits,
              usedUnits: capacityCheck.usedUnits,
              totalUnits: capacityCheck.totalUnits,
              message: `Virtual account capacity exceeded. Required ${requiredUnits} units but only ${capacityCheck.totalUnits - capacityCheck.usedUnits} units are free.`
            });
          }
        }
      }

      // Handle transition to virtual_rented if accountSource is being changed
      const currentAccountSource = campaign.accountSource;
      const newAccountSource = req.body.accountSource !== undefined ? req.body.accountSource : currentAccountSource;

      if (newAccountSource === 'virtual_rented' && currentAccountSource !== 'virtual_rented') {
        // Transitioning to virtual rented - requires approval
        req.body.status = 'pending_approval';
        req.body.approvalStatus = 'pending';
        req.body.approvalSubmittedAt = new Date();
        req.body.ownedLinkedinAccountId = req.body.ownedLinkedinAccountId || null; // Preserve if provided, otherwise null

        // Create a rented account request if one doesn't exist for this campaign
        const existingRequests = await storage.getRentedAccountRequestsByCampaign(campaign.id);
        if (existingRequests.length === 0) {
          await storage.createRentedAccountRequest({
            userId: req.session.userId!,
            campaignId: campaign.id,
            status: 'pending',
            notes: `Virtual account request for campaign (update): ${req.body.name || campaign.name}`,
          });
        }
      }

      // Grace Period Logic: Check if current or new account is rented OR if campaign uses virtual_rented
      const currentAccount = campaign.ownedLinkedinAccountId ? await storage.getOwnedLinkedinAccount(campaign.ownedLinkedinAccountId) : null;
      const newAccountId = req.body.ownedLinkedinAccountId !== undefined ? req.body.ownedLinkedinAccountId : campaign.ownedLinkedinAccountId;
      const newAccount = newAccountId ? await storage.getOwnedLinkedinAccount(newAccountId) : null;

      const isCurrentRented = currentAccount?.accountType === 'rented';
      const isNewRented = newAccount?.accountType === 'rented';
      // Also check accountSource for virtual_rented campaigns (which may not have ownedLinkedinAccountId yet)
      const isVirtualRented = newAccountSource === 'virtual_rented';
      const isAnyRented = isCurrentRented || isNewRented || isVirtualRented;

      console.log(`[Campaign Update] Grace Period Check: Campaign ${campaign.id}, isAnyRented=${isAnyRented}, isVirtualRented=${isVirtualRented}, newAccountSource=${newAccountSource}, accountSource=${campaign.accountSource}, status=${campaign.status}, approvalStatus=${campaign.approvalStatus}`);
      console.log(`[Campaign Update] Request body keys:`, Object.keys(req.body).join(', '));

      // Only apply CampaignChangeRequest review if:
      // 1. Campaign is using rented/virtual account
      // 2. Campaign is NOT already in pending_approval status
      // 3. Campaign does NOT already have a pending change request
      // 4. There are significant CONTENT changes
      if (isAnyRented) {
        // Check if there's already a pending change request
        const existingChangeRequest = await storage.getCampaignChangeRequestByCampaignId(campaign.id);
        if (existingChangeRequest) {
          console.log(`[Campaign Update] Campaign ${campaign.id} already has pending change request ${existingChangeRequest.id}, updating existing request instead`);

          // Update the existing change request with new pending values
          const updateData: Record<string, unknown> = {};
          if (req.body.feedId !== undefined && req.body.feedId !== campaign.feedId) {
            updateData.pendingFeedId = req.body.feedId;
          }
          if (req.body.reactAsActorUrn !== undefined && req.body.reactAsActorUrn !== campaign.reactAsActorUrn) {
            updateData.pendingReactAsActorUrn = req.body.reactAsActorUrn;
          }
          if (req.body.reactActorType !== undefined && req.body.reactActorType !== campaign.reactActorType) {
            updateData.pendingReactActorType = req.body.reactActorType;
          }
          if (req.body.filterId !== undefined && req.body.filterId !== campaign.filterId) {
            updateData.pendingFilterId = req.body.filterId;
          }
          if (req.body.ownedLinkedinAccountId !== undefined && req.body.ownedLinkedinAccountId !== campaign.ownedLinkedinAccountId) {
            updateData.pendingOwnedLinkedinAccountId = req.body.ownedLinkedinAccountId;
          }
          if (req.body.virtualAccountId !== undefined && req.body.virtualAccountId !== campaign.virtualAccountId) {
            updateData.pendingVirtualAccountId = req.body.virtualAccountId;
          }
          if (req.body.reactionType !== undefined && req.body.reactionType !== campaign.reactionType) {
            updateData.pendingReactionType = req.body.reactionType;
          }
          if (req.body.frequency !== undefined && req.body.frequency !== campaign.frequency) {
            updateData.pendingFrequency = req.body.frequency;
          }
          if (req.body.searchParams !== undefined && JSON.stringify(req.body.searchParams) !== JSON.stringify(campaign.searchParams)) {
            updateData.pendingSearchParams = req.body.searchParams;
          }

          if (Object.keys(updateData).length > 0) {
            await storage.updateCampaignChangeRequest(existingChangeRequest.id, updateData as any);
            console.log(`[Campaign Update] Updated existing change request ${existingChangeRequest.id} with new values`);
          }

          console.log(`[Campaign Update] Returning 202 - Added to existing change request ${existingChangeRequest.id}`);
          return res.status(202).json({
            message: 'Your changes have been added to the existing approval request.',
            requiresApproval: true,
            changeRequestId: existingChangeRequest.id
          });
        }

        // Check if there are significant CONTENT changes (not status changes)
        // These fields require admin approval for rented/virtual campaigns
        const feedIdChanged = req.body.feedId !== undefined && req.body.feedId !== campaign.feedId;
        const reactAsChanged = req.body.reactAsActorUrn !== undefined && req.body.reactAsActorUrn !== campaign.reactAsActorUrn;
        const reactTypeChanged = req.body.reactActorType !== undefined && req.body.reactActorType !== campaign.reactActorType;
        const filterChanged = req.body.filterId !== undefined && req.body.filterId !== campaign.filterId;
        const accountChanged = req.body.ownedLinkedinAccountId !== undefined && req.body.ownedLinkedinAccountId !== campaign.ownedLinkedinAccountId;
        const virtualAccountChanged = req.body.virtualAccountId !== undefined && req.body.virtualAccountId !== campaign.virtualAccountId;
        const reactionTypeChanged = req.body.reactionType !== undefined && req.body.reactionType !== campaign.reactionType;
        const frequencyChanged = req.body.frequency !== undefined && req.body.frequency !== campaign.frequency;
        const searchParamsChanged = req.body.searchParams !== undefined && JSON.stringify(req.body.searchParams) !== JSON.stringify(campaign.searchParams);

        const hasContentChanges = feedIdChanged || reactAsChanged || reactTypeChanged || 
                                filterChanged || accountChanged || virtualAccountChanged || 
                                reactionTypeChanged || frequencyChanged || searchParamsChanged;

        console.log(`[Campaign Update] Content changes detected: feedId=${feedIdChanged}, reactAs=${reactAsChanged}, reactType=${reactTypeChanged}, filter=${filterChanged}, account=${accountChanged}, virtualAccount=${virtualAccountChanged}, reactionType=${reactionTypeChanged}, frequency=${frequencyChanged}, searchParams=${searchParamsChanged}`);

        // Only content changes require grace period approval, NOT status changes
        if (hasContentChanges) {
          console.log(`[Campaign Update] Creating campaign change request for campaign ${campaign.id} - Changes detected`);
          // Create campaign change request instead of updating directly
          await storage.createCampaignChangeRequest({
            campaignId: campaign.id,
            pendingFeedUrl: null,
            pendingFeedId: feedIdChanged ? req.body.feedId : null,
            pendingReactAsActorUrn: reactAsChanged ? req.body.reactAsActorUrn : null,
            pendingReactActorType: reactTypeChanged ? req.body.reactActorType : null,
            pendingFilterId: filterChanged ? req.body.filterId : null,
            pendingOwnedLinkedinAccountId: accountChanged ? req.body.ownedLinkedinAccountId : null,
            pendingVirtualAccountId: virtualAccountChanged ? req.body.virtualAccountId : null,
            pendingStatus: null, // Status changes don't need approval
            pendingReactionType: reactionTypeChanged ? req.body.reactionType : null,
            pendingFrequency: frequencyChanged ? req.body.frequency : null,
            pendingSearchParams: searchParamsChanged ? req.body.searchParams : null,
            status: 'pending'
          });

          console.log(`[Campaign Update] Created new change request for campaign ${campaign.id} due to content changes`);

          // Notify admin of new change request
          try {
            const user = await storage.getUser(req.session.userId!);
            const { sendAdminChangeRequestEmail } = await import('./services/email');
            if (user) {
              await sendAdminChangeRequestEmail(user.username || 'Unknown', campaign.name);
            }
          } catch (emailError) {
            console.error('[Admin Change Request Email Error]', emailError);
          }

          console.log(`[Campaign Update] Returning 202 - Created new change request for campaign ${campaign.id}`);
          return res.status(202).json({
            message: 'Your changes are submitted for approval (48hr grace period).',
            requiresApproval: true
          });
        } else {
          console.log(`[Campaign Update] No significant content changes for rented campaign ${campaign.id}, allowing direct update`);
        }
      } else if (campaign.status === 'pending_approval') {
        console.log(`[Campaign Update] Campaign ${campaign.id} is already in pending_approval status, skipping grace period check`);
      } else if (!isAnyRented) {
        console.log(`[Campaign Update] Campaign ${campaign.id} is not a rented campaign (accountSource=${campaign.accountSource}), allowing direct update`);
      }

      // Handle rejected campaign re-submission
      // If campaign was rejected and is being edited, reset status for re-approval
      if (campaign.status === 'rejected' || campaign.approvalStatus === 'rejected') {
        console.log(`[Campaign Edit] âš ï¸ REJECTED CAMPAIGN DETECTED: Campaign ${campaign.id}, status=${campaign.status}, approvalStatus=${campaign.approvalStatus}`);

        // Only reset to pending_approval if:
        // 1. This is a rented/virtual campaign (owned campaigns don't need approval)
        // 2. The campaign is currently rejected (not just editing a previously rejected one)
        const isRentedCampaign = campaign.accountSource === 'virtual_rented';

        if (isRentedCampaign) {
          console.log(`[Campaign Edit] Rented campaign ${campaign.id} was rejected, resetting for re-approval`);

          // Reset approval status to pending
          req.body.status = 'pending_approval';
          req.body.approvalStatus = 'pending';
          req.body.approvalNotes = null;

          // Check if there's an existing rejected request for this campaign and reset it
          const existingRequests = await storage.getRentedAccountRequestsByUser(req.session.userId!);
          const rejectedRequest = existingRequests.find(
            (r: { campaignId: string | null; status: string }) =>
              r.campaignId === campaign.id && r.status === 'rejected'
          );

          if (rejectedRequest) {
            // Reset the existing rejected request to pending
            await storage.updateRentedAccountRequest(rejectedRequest.id, {
              status: 'pending',
              notes: 'Re-submission after rejection - campaign was edited'
            });
            console.log(`[Campaign Edit] âœ… Reset existing rejected request ${rejectedRequest.id} to pending`);
          } else if (!campaign.ownedLinkedinAccountId && !campaign.virtualAccountId) {
            // Create a new rented account request only if no existing request and needs account
            try {
              await storage.createRentedAccountRequest({
                userId: req.session.userId!,
                campaignId: campaign.id,
                notes: 'Re-submission after rejection - campaign was edited'
              });
              console.log(`[Campaign Edit] âœ… Created new rented account request for re-approval of campaign ${campaign.id}`);
            } catch (reqError: any) {
              // Ignore duplicate request errors
              if (!reqError.message?.includes('already')) {
                console.error(`[Campaign Edit] Error creating rented request:`, reqError);
              }
            }
          } else {
            console.log(`[Campaign Edit] Campaign ${campaign.id} already has account assigned, not creating new request`);
          }
        } else {
          console.log(`[Campaign Edit] Owned campaign ${campaign.id} was rejected, but owned campaigns don't require approval reset`);
          // For owned campaigns that were rejected, just update to paused
          req.body.status = 'paused';
          req.body.approvalStatus = null;
          req.body.approvalNotes = null;
        }
      }

      // Handle reactAsPageId changes - extract pageUrn for storage
      let updateData: any = {};
      
      // Only include valid campaign fields from req.body
      const validFields = [
        'name', 'feedId', 'ownedLinkedinAccountId', 'virtualAccountId', 'reactActorType', 
        'reactAsActorUrn', 'reactAsPageId', 'reactionType', 'frequency', 
        'filterId', 'status', 'accountSource', 'searchParams'
      ];

      for (const field of validFields) {
        if (req.body[field] !== undefined) {
          updateData[field] = req.body[field];
        }
      }

      if (updateData.reactAsPageId !== undefined) {
        if (updateData.reactAsPageId) {
          const page = await storage.getLinkedinPage(updateData.reactAsPageId);
          if (page) {
            updateData.reactAsActorUrn = page.pageUrn;
          }
        } else {
          // If reactAsPageId is null/empty, clear the actor URN too
          updateData.reactAsActorUrn = null;
        }
      }

      // For owned accounts or non-significant changes, update directly
      console.log(`[Campaign Update] About to call storage.updateCampaign for campaign ${req.params.id} with data:`, JSON.stringify(updateData));
      const updated = await storage.updateCampaign(req.params.id, updateData);
      console.log(`[Campaign Update] storage.updateCampaign returned:`, updated ? 'success' : 'undefined/null');

      // Sync slot usage for old/new accounts after update (both owned and virtual)
      const ownedAccountsToSync = new Set<string>();
      const virtualAccountsToSync = new Set<string>();
      if (campaign.ownedLinkedinAccountId) ownedAccountsToSync.add(campaign.ownedLinkedinAccountId);
      if (updateData.ownedLinkedinAccountId) ownedAccountsToSync.add(updateData.ownedLinkedinAccountId);
      if (campaign.virtualAccountId) virtualAccountsToSync.add(campaign.virtualAccountId);
      if (updateData.virtualAccountId) virtualAccountsToSync.add(updateData.virtualAccountId);
      await Promise.all([
        ...Array.from(ownedAccountsToSync).map(id => storage.recalcOwnedAccountUsage(id)),
        ...Array.from(virtualAccountsToSync).map(id => storage.recalcVirtualAccountUsage(id))
      ]);

      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Campaign deletion: Allow without subscription (cleanup)
  app.delete("/api/campaigns/:id", campaignRateLimit, async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const campaign = await storage.getCampaign(req.params.id);
      // SECURITY: Check ownership - use 404 to avoid revealing resource existence
      if (!campaign || (campaign.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "Campaign not found" });
      }

      await storage.deleteCampaign(req.params.id);

      // Recalc usage for both owned and virtual accounts
      if (campaign.ownedLinkedinAccountId) {
        await storage.recalcOwnedAccountUsage(campaign.ownedLinkedinAccountId);

        // Check if account still has any campaigns, if not, mark as unassigned
        const remainingCampaigns = await storage.getCampaignsByOwnedLinkedinAccountId(campaign.ownedLinkedinAccountId);
        if (remainingCampaigns.length === 0) {
          await storage.updateOwnedLinkedinAccount(campaign.ownedLinkedinAccountId, {
            isAssigned: false,
            userId: undefined
          });
        }
      }
      if (campaign.virtualAccountId) {
        await storage.recalcVirtualAccountUsage(campaign.virtualAccountId);
      }

      // Virtual accounts are NOT released on campaign deletion
      // They stay with the user for a 2-week reserve period (controlled by scheduler)
      // This allows users to keep their assigned accounts between campaigns

      res.json({ message: "Campaign deleted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // LinkedIn Account routes
  app.get("/api/linkedin-accounts", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const accounts = await storage.getAllownedLinkedinAccountsByUser(req.session.userId!);
      res.json(accounts);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // LinkedIn Profile Viewers (Using Unipile Magic Route)
  // Allow profile views check without subscription - exploration
  app.get("/api/linkedin-network/profile-views", async (req, res) => {
    try {
      const { ownedLinkedinAccountId } = req.query;
      if (!ownedLinkedinAccountId || typeof ownedLinkedinAccountId !== 'string') {
        return res.status(400).json({ message: "ownedLinkedinAccountId is required" });
      }

      const account = await storage.getOwnedLinkedinAccount(ownedLinkedinAccountId);
      if (!account || account.userId !== req.session.userId || !account.unipileAccountId) {
        return res.status(404).json({ message: "LinkedIn account not found or not connected" });
      }

      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (!unipileApiKey || !unipileDsn) {
        return res.status(500).json({ message: "Unipile API configuration missing" });
      }

      if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      console.log(`[Profile Viewers] Fetching viewers for account: ${account.displayName}`);

      const response = await fetch(`${unipileDsn}/api/v1/linkedin`, {
        method: "POST",
        headers: {
          "X-API-KEY": unipileApiKey,
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          account_id: account.unipileAccountId,
          method: "GET",
          request_url: "https://www.linkedin.com/voyager/api/graphql?includeWebMetadata=true&variables=(start:0,query:(),analyticsEntityUrn:(activityUrn:urn%3Ali%3Adummy%3A-1),surfaceType:WVMP)&queryId=voyagerPremiumDashAnalyticsObject.c31102e906e7098910f44e0cecaa5b5c",
          encoding: false
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[Profile Viewers] Unipile API error: ${response.status} - ${errorText}`);

        if (response.status === 403) {
          return res.status(403).json({
            message: "Upgrade to LinkedIn Premium to see all viewers.",
            errorCode: "PREMIUM_REQUIRED"
          });
        }

        return res.status(response.status).json({
          message: `Unipile API returned ${response.status}`,
          detail: errorText,
        });
      }

      const data = await response.json();

      // Extract viewers from Unipile response
      const elements = data?.responseData?.data?.premiumDashAnalyticsObjectByAnalyticsEntity?.elements || [];

      const viewers = elements.map((el: any) => {
        let avatarUrl = null;
        const imageAttributes = el.image?.attributes || [];
        if (imageAttributes.length > 0) {
          const detailData = imageAttributes[0].detailData;
          if (detailData?.nonEntityProfilePicture?.vectorImage) {
            const vectorImage = detailData.nonEntityProfilePicture.vectorImage;
            if (vectorImage.rootUrl && vectorImage.artifacts?.[0]?.fileIdentifyingUrlPart) {
              avatarUrl = vectorImage.rootUrl + vectorImage.artifacts[0].fileIdentifyingUrlPart;
            }
          }
        }

        return {
          name: el.title?.text,
          headline: el.subtitle?.text,
          profileUrl: el.navigationUrl,
          avatarUrl,
          timeAgo: el.caption?.text,
          relationLevel: el.label?.text
        };
      });

      res.json(viewers);
    } catch (error: any) {
      console.error("[Profile Viewers] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Send LinkedIn Connection Invitation
  app.post("/api/linkedin-network/invitations", requireSubscription(), async (req, res) => {
    try {
      const { ownedLinkedinAccountId, profileUrl, message } = req.body;
      if (!ownedLinkedinAccountId || !profileUrl) {
        return res.status(400).json({ message: "ownedLinkedinAccountId and profileUrl are required" });
      }

      const account = await storage.getOwnedLinkedinAccount(ownedLinkedinAccountId);
      if (!account || account.userId !== req.session.userId || !account.unipileAccountId) {
        return res.status(404).json({ message: "LinkedIn account not found or not connected" });
      }

      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (!unipileApiKey || !unipileDsn) {
        return res.status(500).json({ message: "Unipile API configuration missing" });
      }

      if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      console.log(`[Invitation] Sending connection request from ${account.displayName} to ${profileUrl}`);

      const response = await fetch(`${unipileDsn}/api/v1/linkedin/invitations`, {
        method: "POST",
        headers: {
          "X-API-KEY": unipileApiKey,
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          account_id: account.unipileAccountId,
          profile_url: profileUrl,
          message: message || ""
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[Invitation] Unipile API error: ${response.status} - ${errorText}`);
        return res.status(response.status).json({
          message: `Unipile API returned ${response.status}`,
          detail: errorText,
        });
      }

      const data = await response.json();
      res.json({ success: true, data });
    } catch (error: any) {
      console.error("[Invitation] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/linkedin-accounts", checkAccountConnectionLimit(), async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const accountData = insertOwnedLinkedinAccountSchema.parse({
        ...req.body,
        userId: req.session.userId
      });

      const account = await storage.createOwnedLinkedinAccount(accountData);
      res.json(account);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // LinkedIn account updates: Allow without subscription (management)
  app.patch("/api/linkedin-accounts/:id", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const account = await storage.getOwnedLinkedinAccount(req.params.id);
      if (!account || account.userId !== req.session.userId) {
        return res.status(404).json({ message: "Account not found" });
      }
      const accountUpdates: Partial<OwnedLinkedinAccount> = {};
      if (req.body.displayName !== undefined) accountUpdates.displayName = req.body.displayName;
      if (req.body.inboundFilteringEnabled !== undefined) accountUpdates.inboundFilteringEnabled = req.body.inboundFilteringEnabled;
      if (req.body.inboundFilteringKeywords !== undefined) accountUpdates.inboundFilteringKeywords = req.body.inboundFilteringKeywords;
      const updated = await storage.updateOwnedLinkedinAccount(req.params.id, accountUpdates);
      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // LinkedIn account deletion: Allow without subscription (cleanup)
  app.delete("/api/linkedin-accounts/:id", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const account = await storage.getOwnedLinkedinAccount(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed, use 404 to avoid revealing resource existence
      if (!account || (account.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "Account not found" });
      }

      // If this is a rented account, DON'T delete from Unipile - return to pool instead
      if (account.accountType === 'rented' && account.unipileAccountId) {
        console.log(`[Delete Account] Rented account detected - returning to pool instead of deleting from Unipile`);

        // Find the virtual account by unipileAccountId and release it
        const virtualAccounts = await storage.getAllVirtualAccounts();
        const linkedVirtualAccount = virtualAccounts.find(
          (va) => va.unipileAccountId === account.unipileAccountId
        );

        if (linkedVirtualAccount) {
          console.log(`[Delete Account] Releasing virtual account ${linkedVirtualAccount.id} back to pool`);

          // Clear ALL campaign references (many-to-one: one virtual account can serve multiple campaigns)
          const campaignsUsingAccount = await storage.getCampaignsByVirtualAccountId(linkedVirtualAccount.id);
          for (const campaign of campaignsUsingAccount) {
            await storage.updateCampaign(campaign.id, {
              virtualAccountId: null,
              ownedLinkedinAccountId: null,
              status: 'paused',
            });
            console.log(`[Delete Account] Cleared virtual account reference from campaign ${campaign.id}`);
          }

          // Release the virtual account back to available
          await storage.releaseVirtualAccount(linkedVirtualAccount.id);

          console.log(`[Delete Account] Virtual account ${linkedVirtualAccount.id} returned to pool`);
        }

        // Delete the user's rented account record from OwnedLinkedinAccounts table (but NOT from Unipile)
        // Note: Both owned AND rented accounts are stored in the OwnedLinkedinAccounts table.
        // The accountType field distinguishes between them: 'owned' = user's own account, 'rented' = virtual account assignment.
        await storage.deleteOwnedLinkedinAccount(req.params.id);
        return res.json({ message: "Virtual account returned to pool successfully" });
      }

      // Hard Delete: Delete from Unipile for owned accounts, then delete from local database.
      // This ensures the account is completely removed from both Unipile and our platform.
      console.log(`[Delete Account] [Hard Delete] owned account: ${account.unipileAccountId || account.id}`);

      // Hard delete from Unipile for owned accounts
      if (account.accountType === 'owned' && account.unipileAccountId) {
        console.log(`[Delete Account] Hard deleting owned account from Unipile: ${account.unipileAccountId}`);
        const unipileDeleted = await deleteUnipileAccount(account.unipileAccountId, "Delete Account - User Requested");
        if (!unipileDeleted) {
          console.warn(`[Delete Account] Failed to delete from Unipile, but continuing with local deletion`);
        }
      }

      // Delete the owned account record from OwnedLinkedinAccounts table
      // Note: Both owned AND rented accounts are stored in the OwnedLinkedinAccounts table.
      // The accountType field distinguishes between them: 'owned' = user's own account, 'rented' = virtual account assignment.
      await storage.deleteOwnedLinkedinAccount(req.params.id);
      res.json({ message: "Account deleted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Rented Account Setup Flow Endpoints
  // Step 1: User selects their company page from existing pages
  // Allow page setup without subscription - exploration/setup
  app.post("/api/linkedin-accounts/:id/setup-page", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const account = await storage.getOwnedLinkedinAccount(req.params.id);
      if (!account || account.userId !== req.session.userId) {
        return res.status(404).json({ message: "Account not found" });
      }

      if (account.accountType !== "rented") {
        return res.status(400).json({ message: "This setup is only for rented accounts" });
      }

      if (!account.unipileAccountId) {
        return res.status(400).json({ message: "Account is not properly connected" });
      }

      const { linkedinPageId } = req.body;
      if (!linkedinPageId) {
        return res.status(400).json({ message: "Please select a company page" });
      }

      // Look up the page from the database
      const linkedinPage = await storage.getLinkedinPage(linkedinPageId);
      if (!linkedinPage || linkedinPage.userId !== req.session.userId) {
        return res.status(404).json({ message: "Company page not found" });
      }

      if (!linkedinPage.pageUrn) {
        return res.status(400).json({ message: "Company page is missing organization URN" });
      }

      // MODERATION CHECK: Ensure this virtual account is authorized for this specific page
      if (account.requestId) {
        const request = await storage.getRentedAccountRequest(account.requestId);

        // strict moderation: account must have been requested for this specific page
        if (request && request.linkedinPageId !== linkedinPageId) {
          return res.status(403).json({
            message: "Security Restriction: This virtual account is not authorized for the selected page. Please request a dedicated virtual account for this page."
          });
        }
      }

      // Force the rented account to follow the organization
      const followResult = await forceFollowOrganization(account.unipileAccountId, linkedinPage.pageUrn);
      if (!followResult.success) {
        console.warn(`[Setup] Force follow warning: ${followResult.error}`);
        // Continue anyway - the account might already be following
      }

      // Update account with target page info
      await storage.updateOwnedLinkedinAccount(account.id, {
        targetCompanyPageUrl: linkedinPage.pageUrl,
        targetPageUrn: linkedinPage.pageUrn,
        setupStatus: "pending_admin",
      });

      // Get the updated account with rented profile info
      const updatedAccount = await storage.getOwnedLinkedinAccount(account.id);

      res.json({
        success: true,
        message: "Page linked successfully. Now add the rented profile as a Content Admin on your LinkedIn page.",
        rentedProfileName: account.displayName,
        rentedProfileHeadline: account.headline || "LinkedIn Professional",
        companyName: linkedinPage.pageName,
        organizationUrn: linkedinPage.pageUrn,
        account: updatedAccount,
      });
    } catch (error: any) {
      console.error("[Setup Page] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Step 2: User clicks "Verify Setup" to check if they added the rented account as admin
  // Step 2: User clicks "Verify Setup" to check if they added the rented account as admin
  // Allow admin verification without subscription - setup
  app.post("/api/linkedin-accounts/:id/verify-admin", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const account = await storage.getOwnedLinkedinAccount(req.params.id);
      if (!account || account.userId !== req.session.userId) {
        return res.status(404).json({ message: "Account not found" });
      }

      if (account.accountType !== "rented") {
        return res.status(400).json({ message: "This verification is only for rented accounts" });
      }

      if (!account.unipileAccountId) {
        return res.status(400).json({ message: "Account is not connected to Unipile" });
      }

      // Determine the target page to verify
      let targetUrn = account.targetPageUrn;
      let targetPageId: string | null = null;
      let linkedPage: LinkedinPage | undefined;

      // If explicit pageId provided (Multi-Page Setup), use it
      if (req.body.pageId) {
        const page = await storage.getLinkedinPage(req.body.pageId);
        // Ensure user owns the page
        if (page && page.userId === req.session.userId) {
          targetUrn = page.pageUrn;
          targetPageId = page.id;
          linkedPage = page;
        } else {
          return res.status(404).json({ message: "Specified page not found" });
        }
      }
      // Fallback to finding page by URN if set on account (Legacy/Context)
      else if (targetUrn) {
        const allPages = await storage.getLinkedinPagesByUser(req.session.userId!);
        linkedPage = allPages.find((p) => {
          if (!p.pageUrn || !targetUrn) return false;
          // Extract company ID from both URNs for comparison
          const pageIdMatch = p.pageUrn.match(/urn:li:(organization|company|fsd_company):(.+)/);
          const targetIdMatch = targetUrn!.match(/urn:li:(organization|company|fsd_company):(.+)/);
          if (pageIdMatch && targetIdMatch) {
            return pageIdMatch[2] === targetIdMatch[2];
          }
          return p.pageUrn === targetUrn;
        });
        if (linkedPage) targetPageId = linkedPage.id;
      }

      if (!targetUrn) {
        return res.status(400).json({ message: "Please complete page setup first or select a page to verify." });
      }

      // Verify admin role via Unipile
      const adminResult = await verifyAdminRole(account.unipileAccountId, targetUrn);

      if (adminResult.isAdmin) {
        // Use centralized helper to set admin verification
        // This handles: pageAdminLink creation/update, page isVerified update, account setupStatus update
        if (targetPageId) {
          console.log(`[Verify Admin] Setting admin verification for page ${targetPageId}`);
          await storage.setPageAdminVerified(
            targetPageId,
            account.id, // ownedLinkedinAccountId (rented accounts are stored in OwnedLinkedinAccounts table)
            null, // virtualAccountId
            adminResult.role || 'content_admin',
            'following'
          );
        }

        const updatedAccount = await storage.getOwnedLinkedinAccount(account.id);

        res.json({
          success: true,
          verified: true,
          role: adminResult.role,
          message: "Admin access verified! Your rented account is ready to use.",
          account: updatedAccount,
        });
      } else {
        res.json({
          success: true,
          verified: false,
          message: "This profile is not yet an admin. Please go to your LinkedIn Page Settings -> Manage Admins and add the rented profile as a 'Content Admin'.",
        });
      }
    } catch (error: any) {
      console.error("[Verify Admin] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Get setup status for a rented account
  app.get("/api/linkedin-accounts/:id/setup-status", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const account = await storage.getOwnedLinkedinAccount(req.params.id);
      if (!account || account.userId !== req.session.userId) {
        return res.status(404).json({ message: "Account not found" });
      }

      res.json({
        setupStatus: account.setupStatus || "none",
        targetCompanyPageUrl: account.targetCompanyPageUrl,
        targetPageUrn: account.targetPageUrn,
        rentedProfileName: account.displayName,
        rentedProfileHeadline: account.headline,
        isRented: account.accountType === "rented",
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Account Request routes
  app.get("/api/account-requests", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const requests = await storage.getAccountRequestsByUser(req.session.userId!);
      res.json(requests);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/account-requests", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const requestData = insertAccountRequestSchema.parse({
        ...req.body,
        userId: req.session.userId
      });

      const request = await storage.createAccountRequest(requestData);
      res.json(request);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Rented Account Request routes
  app.get("/api/rented-account-requests", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const requests = await storage.getRentedAccountRequestsByUser(req.session.userId);
      res.json(requests);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/rented-account-requests", checkRentedAccountRequest(), async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // Convert empty strings to null for optional foreign key fields
      const body = { ...req.body };
      if (body.campaignId === '' || body.campaignId === undefined) body.campaignId = null;
      if (body.feedId === '' || body.feedId === undefined) body.feedId = null;
      if (body.filterId === '' || body.filterId === undefined) body.filterId = null;
      if (body.linkedinPageId === '' || body.linkedinPageId === undefined) body.linkedinPageId = null;

      const requestData = insertRentedAccountRequestSchema.parse({
        ...body,
        userId: req.session.userId
      });

      // Check if a pending/approved request already exists for this campaign
      if (requestData.campaignId) {
        const existingRequest = await storage.getPendingRentedAccountRequestForCampaign(
          req.session.userId,
          requestData.campaignId
        );

        if (existingRequest) {
          return res.status(409).json({
            message: existingRequest.status === 'completed'
              ? "A virtual account has already been assigned for this campaign"
              : "A request for this campaign is already under review",
            existingRequest
          });
        }

        // Also check if the campaign already has a virtual account assigned
        const campaign = await storage.getCampaign(requestData.campaignId);
        if (campaign && campaign.virtualAccountId) {
          return res.status(409).json({
            message: "This campaign already has a virtual account assigned"
          });
        }

      }

      const request = await storage.createRentedAccountRequest(requestData);

      res.status(201).json(request);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Campaign Change Request routes
  app.get("/api/campaign-change-requests/:campaignId", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const campaign = await storage.getCampaign(req.params.campaignId);
      if (!campaign || campaign.userId !== req.session.userId) {
        return res.status(404).json({ message: "Campaign not found" });
      }

      const requests = await storage.getCampaignChangeRequestsByCampaign(req.params.campaignId);
      res.json(requests);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Reaction Log routes
  app.get("/api/reaction-logs", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const rawLimit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
      const limit = Number.isNaN(rawLimit) ? 100 : Math.min(500, Math.max(1, rawLimit));
      const logs = await storage.getReactionLogsByUser(req.session.userId!, limit);
      res.json(logs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/reaction-logs/stats", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const rawDays = req.query.days ? parseInt(String(req.query.days), 10) : undefined;
      const days = rawDays !== undefined && !Number.isNaN(rawDays) ? Math.min(365, Math.max(1, rawDays)) : undefined;
      const stats = await storage.getReactionStats(req.session.userId, days);
      res.json(stats);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Comprehensive dashboard stats endpoint
  app.get("/api/stats/summary", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const rawDays = req.query.days ? parseInt(String(req.query.days), 10) : 30;
      const days = Number.isNaN(rawDays) ? 30 : Math.min(365, Math.max(1, rawDays));

      const [stats, chartData, recentActivity, activeCampaignsCount, followers, visitors, leads] = await Promise.all([
        storage.getReactionStats(req.session.userId!, days),
        storage.getReactionChartData(req.session.userId!, days),
        storage.getReactionLogsByUser(req.session.userId!, 5),
        storage.getActiveCampaignsCount(req.session.userId!),
        storage.getTotalFollowersByUser(req.session.userId!),
        storage.getTotalVisitorsByUser(req.session.userId!),
        storage.getLeadCountByUser(req.session.userId!, days)
      ]);

      res.json({
        totalReactions: stats.total,
        successfulReactions: stats.successful,
        failedReactions: stats.failed,
        activeCampaigns: activeCampaignsCount,
        followers,
        visitors,
        leads,
        chartData,
        recentActivity
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get reaction stats for a specific day with hourly breakdown
  app.get("/api/stats/daily/:date", async (req, res) => {
    try {
      const { date } = req.params;

      // Validate date format (YYYY-MM-DD)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ message: "Invalid date format. Use YYYY-MM-DD" });
      }

      const [hourlyStats, reactions] = await Promise.all([
        storage.getReactionsByDay(req.session.userId!, date),
        storage.getReactionDetailsByDay(req.session.userId!, date)
      ]);

      const totalCount = hourlyStats.reduce((sum, h) => sum + h.count, 0);
      const successCount = hourlyStats.reduce((sum, h) => sum + h.successful, 0);
      const failedCount = hourlyStats.reduce((sum, h) => sum + h.failed, 0);

      res.json({
        date,
        summary: {
          total: totalCount,
          successful: successCount,
          failed: failedCount
        },
        hourlyBreakdown: hourlyStats,
        reactions
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Manual stats sync endpoint
  app.post("/api/stats/sync", async (req, res) => {
    // Auth guaranteed by global middleware
    try {
      // Run sync processes in parallel
      await Promise.all([
        syncPageStats(),
        syncLeadTracking()
      ]);
      res.json({ success: true, message: "Statistics sync triggered successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Subscription routes
  app.get("/api/subscription", async (req, res) => {
    // Auth guaranteed by global middleware

    try {
      const subscription = await storage.getSubscriptionByUser(req.session.userId!);
      res.json(subscription || null);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get subscription entitlements (enhanced with public-only info)
  app.get("/api/subscription/entitlements", async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    try {
      const context = await getSubscriptionContextForUser(userId);

      // Use counts from context (which now correctly counts virtual accounts for rented)
      const ownedAccounts = context.currentUsage.ownedAccounts;
      const rentedAccounts = context.currentUsage.rentedAccounts;
      const campaigns = context.currentUsage.campaigns;

      const agg = context.aggregatedEntitlements;
      const isAdmin = context.isAdmin;

      // Server calculates ALL limits (zero-knowledge frontend)
      const hasReachedAccountLimit = !isAdmin &&
        agg.maxOwnedAccounts !== -1 &&
        agg.maxOwnedAccounts !== Infinity &&
        ownedAccounts >= agg.maxOwnedAccounts;

      const hasReachedRentedLimit = !isAdmin &&
        agg.maxRentedAccounts !== -1 &&
        agg.maxRentedAccounts !== Infinity &&
        rentedAccounts >= agg.maxRentedAccounts;

      const hasReachedCampaignLimit = !isAdmin &&
        agg.maxCampaigns !== -1 &&
        agg.maxCampaigns !== Infinity &&
        campaigns >= agg.maxCampaigns;

      const hasReachedDailyReactionLimit = !isAdmin &&
        agg.maxDailyReactions !== -1 &&
        agg.maxDailyReactions !== Infinity &&
        context.currentUsage.dailyReactions >= agg.maxDailyReactions;

      return res.json({
        ...context,
        aggregatedEntitlements: {
          ...agg,
          // Add server-calculated limit checks
          hasReachedAccountLimit,
          hasReachedRentedLimit,
          hasReachedCampaignLimit,
          hasReachedDailyReactionLimit,
        }
      });
    } catch (error: any) {
      console.error('[Entitlements] Error:', error);
      return res.status(500).json({ message: error.message });
    }
  });

  // SECURITY: New endpoint for feature availability (generic, no internal details)
  app.get("/api/features/availability", async (req, res) => {
    const userId = req.session?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    try {
      const { permissionService } = await import("./middleware/permissions");
      const features = await permissionService.getUserFeatures(userId);

      return res.json({
        features,
        upgradeUrl: "/subscription"
      });
    } catch (error: any) {
      console.error("[Feature Availability] Error:", error);
      return res.status(500).json({ message: "Failed to fetch feature availability" });
    }
  });

  // LinkedIn Page routes
  app.get("/api/linkedin-pages", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const pages = await storage.getLinkedinPagesByUser(req.session.userId);
      res.json(pages);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get all page admin links for the user (across all their pages)
  app.get("/api/page-admin-links", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const pages = await storage.getLinkedinPagesByUser(req.session.userId);
      const allLinks: any[] = [];

      for (const page of pages) {
        const links = await storage.getPageAdminLinksByPage(page.id);
        allLinks.push(...links);
      }

      res.json(allLinks);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Lookup company profile from LinkedIn URL
  app.post("/api/linkedin-pages/lookup", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const { companyUrl } = req.body;

      if (!companyUrl) {
        return res.status(400).json({ message: "Company URL is required" });
      }

      // Extract company identifier from URL
      const companyIdentifier = extractCompanyIdentifier(companyUrl);
      console.log(`[LinkedIn Pages Lookup] URL: "${companyUrl}", Extracted identifier: "${companyIdentifier}"`);
      if (!companyIdentifier) {
        console.log(`[LinkedIn Pages Lookup] Failed to extract identifier from URL: "${companyUrl}"`);
        return res.status(400).json({ message: "Invalid LinkedIn company page URL. Expected format: https://www.linkedin.com/company/company-name/" });
      }

      // First, try to get user's own active accounts
      const userAccounts = await storage.getAllownedLinkedinAccountsByUser(req.session.userId);
      const activeUserAccounts = userAccounts.filter(acc => acc.status === 'active' && acc.unipileAccountId);

      let unipileAccountId: string;

      // If user has active accounts, use the first one
      if (activeUserAccounts.length > 0) {
        // Safe to use non-null assertion since filter ensures unipileAccountId exists
        unipileAccountId = activeUserAccounts[0].unipileAccountId!;
        console.log(`[LinkedIn Pages Lookup] Using user's own account for lookup`);
      } else {
        // Otherwise, fall back to functional virtual accounts from the pool (available or assigned)
        // Both available and assigned accounts can make API calls for lookups
        const allVirtualAccounts = await storage.getAllVirtualAccounts();
        const functionalVirtualAccounts = allVirtualAccounts.filter(
          acc => acc.status === 'available' || acc.status === 'assigned'
        );

        if (functionalVirtualAccounts.length === 0) {
          return res.status(400).json({
            message: "No LinkedIn accounts available for lookup. Please connect a LinkedIn account or contact support."
          });
        }

        // Validate that the virtual account has a valid unipileAccountId
        const virtualAccount = functionalVirtualAccounts[0];
        if (!virtualAccount.unipileAccountId) {
          return res.status(500).json({
            message: "Virtual account configuration error. Please contact support."
          });
        }

        unipileAccountId = virtualAccount.unipileAccountId;
        console.log(`[LinkedIn Pages Lookup] Using virtual account from pool for lookup (status: ${virtualAccount.status})`);
      }

      // Get company profile from Unipile
      // At this point, unipileAccountId is guaranteed to be a valid string due to:
      // 1. User accounts are filtered to only include those with unipileAccountId
      // 2. Virtual accounts are validated to have unipileAccountId or return error
      const companyProfile = await getCompanyProfile(unipileAccountId, companyIdentifier);
      if (!companyProfile) {
        return res.status(404).json({ message: "Company page not found. Please verify the URL is correct." });
      }

      res.json({
        pageName: companyProfile.name,
        pageUrn: companyProfile.urn,
        companyIdentifier
      });
    } catch (error: any) {
      console.error("[LinkedIn Pages Lookup] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // LinkedIn pages: Allow CRUD without subscription (setup/exploration)
  app.post("/api/linkedin-pages", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const pageData = insertLinkedinPageSchema.parse({
        ...req.body,
        userId: req.session.userId
      });

      // Check for duplicates
      const existingPages = await storage.getLinkedinPagesByUser(req.session.userId);
      const duplicate = existingPages.find(p => p.pageUrn === pageData.pageUrn);

      if (duplicate) {
        return res.status(409).json({
          message: "You have already added this company page."
        });
      }

      const page = await storage.createLinkedinPage(pageData);
      res.json(page);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.patch("/api/linkedin-pages/:id", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }
      const pageUpdates: Partial<LinkedinPage> = {};
      if (req.body.pageName !== undefined) pageUpdates.pageName = req.body.pageName;
      if (req.body.pageUrl !== undefined) pageUpdates.pageUrl = req.body.pageUrl;
      const updated = await storage.updateLinkedinPage(req.params.id, pageUpdates);
      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete("/api/linkedin-pages/:id", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      // SECURITY: Cascade - pause campaigns using this page before deletion
      // Track affected accounts for usage recalculation
      const ownedAccountsToRecalc = new Set<string>();
      const virtualAccountsToRecalc = new Set<string>();

      const userCampaigns = await storage.getCampaignsByUser(page.userId);
      let pausedCount = 0;
      for (const campaign of userCampaigns) {
        if (campaign.reactAsPageId === req.params.id && campaign.status === 'active') {
          await storage.updateCampaign(campaign.id, { status: 'paused' });
          console.log(`[LinkedIn Pages] â¸ï¸ Paused campaign ${campaign.id} due to page deletion (accountSource: ${campaign.accountSource})`);

          // Track accounts for usage recalculation
          if (campaign.ownedLinkedinAccountId) ownedAccountsToRecalc.add(campaign.ownedLinkedinAccountId);
          if (campaign.virtualAccountId) virtualAccountsToRecalc.add(campaign.virtualAccountId);
          pausedCount++;
        }
      }
      console.log(`[LinkedIn Pages] âœ… Paused ${pausedCount} campaigns due to page deletion`);

      // Recalculate usage for affected accounts
      await Promise.all([
        ...Array.from(ownedAccountsToRecalc).map(id => storage.recalcOwnedAccountUsage(id)),
        ...Array.from(virtualAccountsToRecalc).map(id => storage.recalcVirtualAccountUsage(id))
      ]);

      await storage.deleteLinkedinPage(req.params.id);
      res.json({ message: "LinkedIn page deleted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Force follow a company page using a LinkedIn account
  app.post("/api/linkedin-pages/:id/force-follow", requireSubscription(), async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const { accountId } = req.body;
    if (!accountId) {
      return res.status(400).json({ message: "Account ID is required" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      // Check both regular LinkedIn accounts and virtual accounts
      let unipileAccountId: string | null = null;
      let isVirtualAccount = false;

      const account = await storage.getOwnedLinkedinAccount(accountId);
      if (account && account.userId === req.session.userId) {
        unipileAccountId = account.unipileAccountId || null;
      } else {
        // Check if it's a virtual account assigned to this user
        const virtualAccount = await storage.getVirtualAccount(accountId);
        if (virtualAccount && virtualAccount.assignedUserId === req.session.userId) {
          unipileAccountId = virtualAccount.unipileAccountId || null;
          isVirtualAccount = true;
        } else {
          return res.status(404).json({ message: "LinkedIn account not found" });
        }
      }

      if (!unipileAccountId) {
        return res.status(400).json({ message: "Account is not connected via Unipile" });
      }

      // Normalize UNIPILE_DSN to ensure it has a proper scheme
      let unipileDsn = process.env.UNIPILE_DSN || '';
      if (unipileDsn && !unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      // Use the entity_urn stored in the database (e.g., "urn:li:fsd_company:103253831")
      const entityUrn = page.pageUrn;

      // Convert organization URN to the followingState URN format
      // Input: urn:li:organization:12345 or urn:li:company:12345 or urn:li:fsd_company:12345
      // Output: urn:li:fsd_followingState:urn:li:fsd_company:12345
      let fsdUrn = entityUrn;
      const orgMatch = entityUrn?.match(/urn:li:(organization|company|fsd_company):(.+)/);
      if (orgMatch) {
        fsdUrn = `urn:li:fsd_followingState:urn:li:fsd_company:${orgMatch[2]}`;
      }

      console.log('[Force Follow] URN transformation:', {
        originalUrn: entityUrn,
        transformedUrn: fsdUrn,
        pageName: page.pageName,
        pageUrl: page.pageUrl
      });

      // Validate Unipile configuration before calling
      if (!process.env.UNIPILE_API_KEY || !unipileDsn) {
        console.error('[Force Follow] Missing Unipile configuration:', { hasKey: !!process.env.UNIPILE_API_KEY, unipileDsn });
        return res.status(500).json({ message: 'Failed to follow page (missing configuration)' });
      }

      // Call Unipile API to follow the company page using the LinkedIn voyager endpoint
      const requestBody = {
        body: { patch: { "$set": { following: true } } },
        account_id: unipileAccountId,
        method: 'POST',
        request_url: `https://www.linkedin.com/voyager/api/feed/dash/followingStates/${fsdUrn}`,
        encoding: false,
      };

      console.log('[Force Follow] Request body:', JSON.stringify(requestBody, null, 2));

      const unipileResponse = await fetch(`${unipileDsn}/api/v1/linkedin`, {
        method: 'POST',
        headers: {
          'X-API-KEY': process.env.UNIPILE_API_KEY || '',
          'accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (!unipileResponse.ok) {
        const errorData = await unipileResponse.text().catch(() => '<unreadable>');
        console.error('[Force Follow] External Connector responded with non-2xx:', { status: unipileResponse.status, body: errorData });
        return res.status(502).json({ message: "Failed to follow page (LinkedIn Error)" });
      }

      console.log("[Force Follow] Successfully followed company page:", entityUrn);
      res.json({ message: "Successfully followed the company page" });
    } catch (error: any) {
      console.error("[Force Follow] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Verify admin access for a company page
  // Allow page admin verification without subscription - setup
  app.post("/api/linkedin-pages/:id/verify-admin", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const { accountId, virtualAccountId } = req.body;
    if (!accountId && !virtualAccountId) {
      return res.status(400).json({ message: "Account ID or Virtual Account ID is required" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      if (!page.pageUrn) {
        return res.status(400).json({ message: "Page URN is missing. Please re-add the page." });
      }

      let effectiveAccountId = accountId;
      let effectiveVirtualAccountId = virtualAccountId;
      let unipileAccountId: string | null = null;

      // If accountId is provided, check if it's a standard account or a virtual one
      if (accountId && !virtualAccountId) {
        const account = await storage.getOwnedLinkedinAccount(accountId);
        if (!account || account.userId !== req.session.userId) {
          // If not found in standard accounts, it might be a virtual account assigned to this user
          const virtualAccount = await storage.getVirtualAccount(accountId);
          if (virtualAccount && virtualAccount.assignedUserId === req.session.userId) {
            effectiveAccountId = null;
            effectiveVirtualAccountId = accountId;
            unipileAccountId = virtualAccount.unipileAccountId;
          } else {
            return res.status(404).json({ message: "LinkedIn account not found or not assigned to you" });
          }
        } else {
          unipileAccountId = account.unipileAccountId;
        }
      } else if (virtualAccountId) {
        // Virtual account ID was explicitly provided
        const virtualAccount = await storage.getVirtualAccount(virtualAccountId);
        if (!virtualAccount || virtualAccount.assignedUserId !== req.session.userId) {
          return res.status(404).json({ message: "Virtual account not found or not assigned to you" });
        }
        unipileAccountId = virtualAccount.unipileAccountId;
      }

      if (!unipileAccountId) {
        return res.status(400).json({ message: "Account is not connected to LinkedIn" });
      }

      // Actually verify admin role via Unipile API
      console.log(`[Verify Admin] Verifying admin role for page ${page.pageUrn} with unipile account ${unipileAccountId}`);
      const adminResult = await verifyAdminRole(unipileAccountId, page.pageUrn);

      if (!adminResult.isAdmin) {
        return res.status(400).json({
          message: adminResult.error || "Admin verification failed. Please ensure you've added the account as an admin on your LinkedIn page.",
          verified: false
        });
      }

      // Use centralized helper to set admin verification
      // This handles: pageAdminLink creation/update, page isVerified update, account setupStatus update
      console.log(`[Verify Admin] Admin verified! Setting admin verification for page ${req.params.id} with role: ${adminResult.role}`);
      await storage.setPageAdminVerified(
        req.params.id,
        effectiveAccountId || null,
        effectiveVirtualAccountId || null,
        adminResult.role || 'content_admin',
        'not_following'
      );

      // Also update any linked accounts that have this page's URN to complete their setup
      if (page.pageUrn) {
        const userAccounts = await storage.getAllownedLinkedinAccountsByUser(req.session.userId);
        for (const acc of userAccounts) {
          if (acc.targetPageUrn === page.pageUrn && acc.setupStatus !== 'completed') {
            await storage.updateOwnedLinkedinAccount(acc.id, { setupStatus: 'completed' });
          }
        }
      }

      // Auto-activate campaigns that were waiting for this page to be verified
      const userCampaigns = await storage.getCampaignsByUser(req.session.userId);
      const eligibleCampaigns = userCampaigns.filter(c =>
        c.reactAsPageId === req.params.id &&
        c.status === 'paused' &&
        c.approvalStatus === 'approved' &&
        ((effectiveVirtualAccountId && c.virtualAccountId === effectiveVirtualAccountId) ||
          (effectiveAccountId && c.ownedLinkedinAccountId === effectiveAccountId))
      );

      if (eligibleCampaigns.length > 0) {
        console.log(`[Verify Admin] Found ${eligibleCampaigns.length} campaigns eligible for auto-activation`);

        // Check subscription once for all campaigns (same user)
        const { getSubscriptionContext } = await import('./middleware/subscription-middleware');
        const subContext = await getSubscriptionContext(req.session.userId);

        if (!subContext.isActive && !subContext.isAdmin) {
          console.log(`[Verify Admin] User has no active subscription - campaigns remain paused`);
        } else {
          for (const campaign of eligibleCampaigns) {
            try {
              await storage.updateCampaign(campaign.id, { status: 'active' });

              // Recalculate account usage
              if (campaign.virtualAccountId) {
                await storage.recalcVirtualAccountUsage(campaign.virtualAccountId);
              } else if (campaign.ownedLinkedinAccountId) {
                await storage.recalcOwnedAccountUsage(campaign.ownedLinkedinAccountId);
              }

              console.log(`[Verify Admin] âœ… Auto-activated campaign "${campaign.name}" (${campaign.id})`);
            } catch (err: any) {
              console.error(`[Verify Admin] Failed to activate campaign ${campaign.id}:`, err.message);
            }
          }
        }
      }

      res.json({ message: "Admin access verified successfully" });
    } catch (error: any) {
      console.error("[Verify Admin] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Get verified pages for campaigns
  app.get("/api/linkedin-pages/verified", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const pages = await storage.getVerifiedPagesForCampaigns(req.session.userId);
      res.json(pages);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get admin links for a page
  app.get("/api/linkedin-pages/:id/admin-links", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      const links = await storage.getPageAdminLinksByPage(req.params.id);
      res.json(links);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Create admin link for a page
  // Allow admin link management without subscription - setup
  app.post("/api/linkedin-pages/:id/admin-links", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      const { ownedLinkedinAccountId, virtualAccountId, linkType } = req.body;

      const existingLink = await storage.getPageAdminLinkByPageAndAccount(
        req.params.id,
        ownedLinkedinAccountId,
        virtualAccountId
      );

      if (existingLink) {
        return res.status(409).json({ message: "Admin link already exists" });
      }

      const link = await storage.createPageAdminLink({
        pageId: req.params.id,
        ownedLinkedinAccountId: ownedLinkedinAccountId || null,
        virtualAccountId: virtualAccountId || null,
        isVirtual: !!virtualAccountId,
        followStatus: "not_following",
        adminVerified: false,
      });

      res.json(link);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  // Delete admin link
  // Allow admin link deletion without subscription - cleanup
  app.delete("/api/linkedin-pages/:id/admin-links/:linkId", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      const link = await storage.getPageAdminLink(req.params.linkId);
      if (!link || link.pageId !== req.params.id) {
        return res.status(404).json({ message: "Admin link not found" });
      }

      await storage.deletePageAdminLink(req.params.linkId);
      res.json({ message: "Admin link deleted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get page admin links for a specific LinkedIn account (with page details)
  app.get("/api/linkedin-accounts/:id/page-admin-links", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const account = await storage.getOwnedLinkedinAccount(req.params.id);
      if (!account || account.userId !== req.session.userId) {
        return res.status(404).json({ message: "LinkedIn account not found" });
      }

      const links = await storage.getPageAdminLinksByOwnedLinkedinAccount(req.params.id);

      // Fetch page details for each link
      const linksWithPages = await Promise.all(
        links.map(async (link) => {
          const page = await storage.getLinkedinPage(link.pageId);
          return {
            ...link,
            page: page ? {
              id: page.id,
              pageName: page.pageName,
              pageUrl: page.pageUrl,
              isVerified: page.isVerified,
            } : null,
          };
        })
      );

      res.json(linksWithPages);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Force follow a company page using a virtual account
  app.post("/api/linkedin-pages/:id/virtual-follow", requireSubscription(), async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const { virtualAccountId } = req.body;
    if (!virtualAccountId) {
      return res.status(400).json({ message: "Virtual Account ID is required" });
    }

    try {
      const page = await storage.getLinkedinPage(req.params.id);
      // SECURITY: Check ownership - admin bypass allowed
      if (!page || (page.userId !== req.session.userId && !req.session.isAdmin)) {
        return res.status(404).json({ message: "LinkedIn page not found" });
      }

      const virtualAccount = await storage.getVirtualAccount(virtualAccountId);
      if (!virtualAccount) {
        return res.status(404).json({ message: "Virtual account not found" });
      }

      if (!virtualAccount.unipileAccountId) {
        return res.status(400).json({ message: "Virtual account is not connected via Unipile" });
      }

      // Normalize UNIPILE_DSN to ensure it has a proper scheme
      let unipileDsn = process.env.UNIPILE_DSN || '';
      if (unipileDsn && !unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      // Use the entity_urn stored in the database (e.g., "urn:li:fsd_company:103253831")
      const entityUrn = page.pageUrn;

      // Call Unipile API to follow the company page using the LinkedIn voyager endpoint
      if (!process.env.UNIPILE_API_KEY || !unipileDsn) {
        console.error('[Virtual Follow] Missing Unipile configuration:', { hasKey: !!process.env.UNIPILE_API_KEY, unipileDsn });
        return res.status(500).json({ message: 'Unipile API configuration missing' });
      }

      const unipileResponse = await fetch(`${unipileDsn}/api/v1/linkedin`, {
        method: 'POST',
        headers: {
          'X-API-KEY': process.env.UNIPILE_API_KEY || '',
          'accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          body: { patch: { "$set": { following: true } } },
          account_id: virtualAccount.unipileAccountId,
          method: 'POST',
          request_url: `https://www.linkedin.com/voyager/api/feed/dash/followingStates/urn:li:fsd_followingState:${entityUrn}`,
          encoding: false,
        }),
      });

      if (!unipileResponse.ok) {
        const errorData = await unipileResponse.text().catch(() => '<unreadable>');
        console.error("[Virtual Follow] Unipile error:", { status: unipileResponse.status, body: errorData });
        return res.status(502).json({ message: "Failed to follow page via Unipile (upstream error)" });
      }

      console.log("[Virtual Follow] Successfully followed company page:", entityUrn);

      // Update admin link to mark as following
      const existingLink = await storage.getPageAdminLinkByPageAndAccount(
        req.params.id,
        undefined,
        virtualAccountId
      );

      if (existingLink) {
        await storage.updatePageAdminLink(existingLink.id, {
          followStatus: "following",
          followAttemptedAt: new Date(),
        });
      } else {
        await storage.createPageAdminLink({
          pageId: req.params.id,
          virtualAccountId: virtualAccountId,
          isVirtual: true,
          followStatus: "following",
          followAttemptedAt: new Date(),
          adminVerified: false,
        });
      }

      // Page admin status is now tracked in pageAdminLinks
      // No need to update deprecated fields on the page

      res.json({ message: "Successfully followed the company page with virtual account" });
    } catch (error: any) {
      console.error("[Virtual Follow] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Get virtual accounts assigned to the current user
  app.get("/api/virtual-accounts/assigned", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const virtualAccounts = await storage.getVirtualAccountsByUser(req.session.userId);
      res.json(virtualAccounts);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Stripe payment routes
  app.post("/api/payments/stripe/create-checkout-session", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    if (!stripe) {
      return res.status(503).json({ message: "Stripe payment gateway not configured" });
    }

    const { plan, quantity = 1 } = req.body; // "owned", "rented", or "onetime", quantity optional

    try {
      console.log("[Stripe Checkout] Creating checkout session for plan:", plan, "quantity:", quantity);

      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // Define pricing based on plan
      const prices: Record<string, string> = {
        owned: EnvConfig.stripe.prices.owned,
        rented: EnvConfig.stripe.prices.rented,
        onetime: EnvConfig.stripe.prices.onetime
      };

      const selectedPriceId = prices[plan];
      console.log("[Stripe Checkout] Price ID mapping:", {
        plan,
        priceId: selectedPriceId,
        quantity,
        isPlaceholder: selectedPriceId?.startsWith("price_") && selectedPriceId.includes("_account")
      });

      // Warn if price IDs look like placeholders but continue to let Stripe validate them
      if (selectedPriceId.startsWith("price_") && selectedPriceId.includes("_account")) {
        console.warn("[Stripe Checkout] Î“ÃœÃ¡âˆ©â••Ã… Price ID looks like a placeholder:", selectedPriceId, "- attempting to create session anyway");
      }

      if (!selectedPriceId) {
        console.error("[Stripe Checkout] Î“Â¥Ã® No price ID configured for plan:", plan);
        return res.status(400).json({
          message: `No price configured for the ${plan} plan. Please contact support.`
        });
      }

      // One-time payments use "payment" mode, subscriptions use "subscription" mode
      const isOneTime = plan === "onetime";

      // Import trial eligibility function and progressive pricing
      const { isTrialEligible, calculateProgressiveTotal, PLAN_BASE_PRICES } = await import("@shared/subscription");

      // Get all subscriptions (including cancelled ones) to check trial eligibility
      const allSubscriptions = await storage.getAllSubscriptionsByUser(req.session.userId);
      const subscriptionItems = allSubscriptions.map(sub => ({
        plan: sub.plan,
        quantity: sub.quantity || 1,
        status: sub.status,
        isTrialSubscription: sub.isTrialSubscription || false,
      }));

      const hasUsedTrial = user.trialRedeemed ?? false;
      const trialEligible = isTrialEligible(subscriptionItems, hasUsedTrial);

      // Add 14-day trial for OWNED plan only if eligible
      const trialPeriodDays = (plan === "owned" && trialEligible) ? 14 : undefined;

      // Calculate existing subscription count for progressive discount
      const existingPlanCount = subscriptionItems
        .filter(s => s.plan === plan && (s.status === 'active' || s.status === 'trialing'))
        .reduce((sum, s) => sum + s.quantity, 0);

      // Calculate progressive pricing
      const parsedQuantity = Math.max(1, parseInt(quantity) || 1);
      const progressivePricing = calculateProgressiveTotal(plan, parsedQuantity, existingPlanCount);

      console.log("[Stripe Checkout] Trial eligibility:", {
        plan,
        subscriptionCount: allSubscriptions.length,
        hasUsedTrial,
        trialEligible,
        trialPeriodDays: trialPeriodDays || "none"
      });

      console.log("[Stripe Checkout] Progressive pricing:", {
        plan,
        quantity: parsedQuantity,
        existingPlanCount,
        totalCents: progressivePricing.totalCents,
        savingsCents: progressivePricing.savingsCents,
        breakdown: progressivePricing.breakdown
      });

      // Build line items - use separate line items for each discounted slot
      const lineItems: any[] = [];

      if (plan === "onetime" || progressivePricing.savingsCents === 0) {
        // No discount or one-time payment - use standard price ID
        lineItems.push({
          price: selectedPriceId,
          quantity: parsedQuantity,
        });
      } else {
        // Use price_data for each subscription with progressive discount
        // Group by price to reduce number of line items
        const priceGroups: Record<number, number> = {};
        for (const slot of progressivePricing.breakdown) {
          priceGroups[slot.priceCents] = (priceGroups[slot.priceCents] || 0) + 1;
        }

        const basePrice = PLAN_BASE_PRICES[plan];
        // Only proceed if we have a valid base price for the plan
        if (!basePrice) {
          console.error("[Stripe Checkout] Î“Â¥Ã® No base price configured for plan:", plan);
          return res.status(400).json({
            message: `No price configured for the ${plan} plan. Please contact support.`
          });
        }
        const planName = plan === 'owned' ? 'Own Engine' : 'Virtually Rented Engine';

        for (const [priceCents, qty] of Object.entries(priceGroups)) {
          const price = parseInt(priceCents);
          const discountPercent = basePrice > 0 ? Math.round((1 - price / basePrice) * 100) : 0;

          lineItems.push({
            price_data: {
              currency: 'usd',
              unit_amount: price,
              recurring: {
                interval: 'month',
              },
              product_data: {
                name: discountPercent > 0
                  ? `${planName} (${discountPercent}% volume discount)`
                  : planName,
                description: `Monthly subscription with ${discountPercent > 0 ? discountPercent + '% discount' : 'standard pricing'}`,
              },
            },
            quantity: qty,
          });
        }
      }

      console.log("[Stripe Checkout] Creating session with:", {
        mode: isOneTime ? "payment" : "subscription",
        lineItemsCount: lineItems.length,
        userEmail: user.email,
        trialPeriodDays: trialPeriodDays || "none"
      });

      const sessionConfig: any = {
        // IMPORTANT: Reuse existing Stripe customer to consolidate billing history
        // If user already has a stripeCustomerId, use it; otherwise use email to create new customer
        ...(user.stripeCustomerId
          ? { customer: user.stripeCustomerId }
          : { customer_email: user.email || undefined }
        ),
        payment_method_types: ["card"],
        mode: isOneTime ? "payment" : "subscription",
        line_items: lineItems,
        success_url: `${req.protocol}://${req.get("host")}/subscription?success=true`,
        cancel_url: `${req.protocol}://${req.get("host")}/subscription?cancelled=true`,
        metadata: {
          userId: user.id,
          plan,
          quantity: String(parsedQuantity),
          existingPlanCount: String(existingPlanCount),
          totalCents: String(progressivePricing.totalCents),
          savingsCents: String(progressivePricing.savingsCents),
          isTrialSubscription: trialPeriodDays ? "true" : "false",
        },
        allow_promotion_codes: true, // Enable coupon/promo code field in checkout
      };

      console.log("[Stripe Checkout] Customer info:", {
        existingCustomerId: user.stripeCustomerId || "none",
        usingExistingCustomer: !!user.stripeCustomerId
      });

      // Add trial period for owned plan subscriptions (requires CC but charges $0 initially)
      if (trialPeriodDays && !isOneTime) {
        sessionConfig.subscription_data = {
          trial_period_days: trialPeriodDays,
        };
        console.log(`[Stripe Checkout] Adding ${trialPeriodDays}-day trial period for ${plan} plan`);
      }

      const session = await stripe.checkout.sessions.create(sessionConfig);

      console.log("[Stripe Checkout] Î“Â£Ã  Session created successfully:", session.id);
      res.json({ sessionId: session.id, url: session.url });
    } catch (error: any) {
      console.error("[Stripe Checkout] Î“Â¥Ã® Error creating checkout session:", {
        error: error.message,
        type: error.type,
        code: error.code,
        statusCode: error.statusCode,
        raw: error.raw?.message
      });

      // Provide more helpful error messages with appropriate status codes
      let userMessage = error.message;
      let statusCode = 500;

      if (error.message?.includes("No such price")) {
        userMessage = `The ${plan} plan price ID does not exist in Stripe. Please verify your Stripe configuration.`;
        statusCode = 400;
      } else if (error.message?.includes("not active") || error.message?.includes("inactive")) {
        userMessage = `The ${plan} plan is currently inactive in Stripe. Please activate the price in your Stripe dashboard or contact support.`;
        statusCode = 402;
      } else if (error.type === "StripeInvalidRequestError") {
        userMessage = `Invalid Stripe configuration for ${plan} plan: ${error.message}`;
        statusCode = 400;
      } else if (error.type === "StripeAPIError") {
        userMessage = "Stripe service is temporarily unavailable. Please try again in a moment.";
        statusCode = 503;
      }

      res.status(statusCode).json({ message: userMessage });
    }
  });

  // Create Stripe Customer Portal session for subscription management
  app.post("/api/payments/stripe/create-portal-session", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    if (!stripe) {
      return res.status(503).json({ message: "Stripe payment gateway not configured" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (!user.stripeCustomerId) {
        return res.status(400).json({ message: "No Stripe customer ID found. You need an active subscription first." });
      }

      console.log("[Stripe Portal] Creating portal session for customer:", user.stripeCustomerId);

      const portalSession = await stripe.billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: `${req.headers.origin || process.env.REPLIT_DEV_DOMAIN || 'http://localhost:5000'}/subscription`,
      });

      console.log("[Stripe Portal] Î“Â£Ã  Portal session created:", portalSession.id);
      res.json({ url: portalSession.url });
    } catch (error: any) {
      console.error("[Stripe Portal] Î“Â¥Ã® Error creating portal session:", error.message);
      res.status(500).json({ message: error.message || "Failed to create portal session" });
    }
  });

  // Get billing history (invoices + one-time payments) from Stripe
  app.get("/api/payments/stripe/billing-history", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    if (!stripe) {
      return res.status(503).json({ message: "Stripe payment gateway not configured" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (!user.stripeCustomerId) {
        return res.json({ invoices: [] });
      }

      console.log("[Stripe Billing] Fetching billing history for customer:", user.stripeCustomerId);

      // Fetch invoices (for recurring subscriptions)
      const invoices = await stripe.invoices.list({
        customer: user.stripeCustomerId,
        limit: 10,
      });

      const invoiceHistory = invoices.data.map((invoice) => ({
        id: invoice.id,
        date: invoice.created,
        amount: invoice.amount_paid,
        currency: invoice.currency,
        status: invoice.status,
        invoiceUrl: invoice.hosted_invoice_url,
        pdfUrl: invoice.invoice_pdf,
        description: invoice.lines.data[0]?.description || 'Subscription',
      }));

      // Fetch payment intents (for one-time payments like lifetime)
      const paymentIntents = await stripe.paymentIntents.list({
        customer: user.stripeCustomerId,
        limit: 10,
      });

      // Filter to only successful one-time payments (not from subscriptions)
      // Check metadata for plan type or if there's no subscription-related metadata
      const onetimePayments = paymentIntents.data
        .filter(pi => pi.status === 'succeeded' && (pi.metadata?.plan === 'onetime' || !pi.metadata?.subscriptionId))
        .map((pi) => ({
          id: pi.id,
          date: pi.created,
          amount: pi.amount,
          currency: pi.currency,
          status: 'paid',
          invoiceUrl: null,
          pdfUrl: null,
          description: pi.description || 'Lifetime Access',
        }));

      // Combine and sort by date (newest first)
      const billingHistory = [...invoiceHistory, ...onetimePayments]
        .sort((a, b) => b.date - a.date);

      console.log("[Stripe Billing] Î“Â£Ã  Found", invoiceHistory.length, "invoices and", onetimePayments.length, "one-time payments");
      res.json({ invoices: billingHistory });
    } catch (error: any) {
      console.error("[Stripe Billing] Î“Â¥Ã® Error fetching billing history:", error.message);
      res.status(500).json({ message: error.message || "Failed to fetch billing history" });
    }
  });

  // Cancel a specific subscription
  app.post("/api/subscriptions/:subscriptionId/cancel", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    if (!stripe) {
      return res.status(503).json({ message: "Stripe payment gateway not configured" });
    }

    const { subscriptionId } = req.params;
    const { immediate = false } = req.body;

    try {
      // Get subscription from our database
      const dbSubscription = await storage.getSubscription(subscriptionId);

      if (!dbSubscription) {
        return res.status(404).json({ message: "Subscription not found" });
      }

      // Verify ownership
      if (dbSubscription.userId !== req.session.userId) {
        return res.status(403).json({ message: "Not authorized to cancel this subscription" });
      }

      console.log(`[Cancel Subscription] Cancelling subscription ${subscriptionId} for user ${req.session.userId}`);

      // Step 1: Cancel on Stripe FIRST (must succeed before local changes)
      let stripeAlreadyCancelled = false;
      if (dbSubscription.gatewaySubscriptionId) {
        try {
          if (immediate) {
            await stripe.subscriptions.cancel(dbSubscription.gatewaySubscriptionId);
            console.log(`[Cancel Subscription] Î“Â£Ã  Stripe subscription cancelled immediately`);
          } else {
            await stripe.subscriptions.update(dbSubscription.gatewaySubscriptionId, {
              cancel_at_period_end: true,
            });
            console.log(`[Cancel Subscription] Î“Â£Ã  Stripe subscription marked for cancellation at period end`);
          }
        } catch (stripeError: any) {
          // Only proceed if subscription doesn't exist in Stripe (already cancelled)
          if (stripeError.code === 'resource_missing') {
            stripeAlreadyCancelled = true;
            console.log(`[Cancel Subscription] Î“ÃœÃ¡âˆ©â••Ã… Subscription not found in Stripe, proceeding with local cleanup`);
          } else {
            // For any other Stripe error, abort to prevent inconsistent state
            console.error(`[Cancel Subscription] Î“Â¥Ã® Stripe error:`, stripeError.message);
            return res.status(502).json({
              message: "Unable to cancel subscription with payment provider. Please try again or contact support.",
              retryable: true
            });
          }
        }
      }

      // Step 2: After Stripe success, update local database
      if (immediate || stripeAlreadyCancelled) {
        // Mark subscription as cancelled in DB (keep record for trial eligibility tracking)
        await storage.updateSubscription(subscriptionId, {
          status: "cancelled",
          cancelAtPeriodEnd: false,
        });
        console.log(`[Cancel Subscription] Î“Â£Ã  Subscription marked as cancelled in database (record preserved for history)`);

        // Step 3: Execute soft kill switch - pause campaigns, start 15-day grace period
        console.log(`[Cancel Subscription] Triggering soft kill switch for user ${req.session.userId}`);
        const killSwitchResult = await softKillSwitch(
          req.session.userId,
          `Subscription ${subscriptionId} cancelled by user`
        );
        console.log(`[Cancel Subscription] Soft kill switch result: ${killSwitchResult.paused} paused, ${killSwitchResult.errors} errors`);

        // Note: We do NOT delete the subscription record - keeping it preserves subscription history
        // which is needed for trial eligibility checks and audit purposes

        res.json({
          success: true,
          message: "Subscription cancelled immediately",
          killSwitchResult
        });
      } else {
        // Just update subscription status for period-end cancellation
        await storage.updateSubscription(subscriptionId, {
          cancelAtPeriodEnd: true,
        });
        console.log(`[Cancel Subscription] Î“Â£Ã  Subscription marked for cancellation at period end`);

        res.json({
          success: true,
          message: "Subscription will be cancelled at the end of your billing period"
        });
      }
    } catch (error: any) {
      console.error("[Cancel Subscription] Î“Â¥Ã® Error:", error.message);
      res.status(500).json({
        message: error.message || "Failed to cancel subscription. Please contact support if this persists.",
        retryable: true
      });
    }
  });

  // Get user's subscriptions list
  app.get("/api/subscriptions", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const subscriptionsList = await storage.getAllSubscriptionsByUser(req.session.userId);
      res.json(subscriptionsList);
    } catch (error: any) {
      console.error("[Subscriptions List] Î“Â¥Ã® Error:", error.message);
      res.status(500).json({ message: error.message || "Failed to fetch subscriptions" });
    }
  });

  app.post("/api/payments/stripe/webhook", async (req, res) => {
    console.log("[Stripe Webhook] ========== INCOMING WEBHOOK ==========");
    console.log("[Stripe Webhook] Timestamp:", new Date().toISOString());

    if (!stripe) {
      console.error("[Stripe Webhook] Î“Â¥Ã® Stripe not configured");
      return res.status(503).json({ message: "Stripe payment gateway not configured" });
    }

    const sig = req.headers["stripe-signature"];
    const webhookSecret = EnvConfig.stripe.webhookSecret;

    console.log("[Stripe Webhook] Signature present:", !!sig);
    console.log("[Stripe Webhook] Environment:", EnvConfig.isLive ? "Production" : "Development");
    console.log("[Stripe Webhook] Webhook secret configured:", !!webhookSecret);

    let event: Stripe.Event;

    try {
      if (!req.rawBody) {
        console.error("[Stripe Webhook] Î“Â¥Ã® Raw body is missing or undefined");
        return res.status(400).send("Webhook Error: Raw body not available");
      }

      if (!sig) {
        console.error("[Stripe Webhook] Î“Â¥Ã® Stripe signature header missing");
        return res.status(400).send("Webhook Error: Missing stripe-signature header");
      }

      if (!webhookSecret) {
        console.error("[Stripe Webhook] Î“Â¥Ã® EnvConfig.stripe.webhookSecret not configured");
        return res.status(500).send("Webhook Error: Webhook secret not configured");
      }

      event = stripe.webhooks.constructEvent(
        req.rawBody as Buffer,
        sig as string,
        webhookSecret
      );
      console.log("[Stripe Webhook] Î“Â£Ã  Signature verified successfully");
    } catch (err: any) {
      console.error("[Stripe Webhook] Î“Â¥Ã® Signature verification failed:", {
        error: err.message,
        type: err.type,
        rawBodyLength: req.rawBody ? (req.rawBody as Buffer).length : 0
      });
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    // Handle the event
    console.log("[Stripe Webhook] Î“Â£Ã  Event received:", {
      type: event.type,
      id: event.id,
      created: new Date(event.created * 1000).toISOString()
    });

    // IDEMPOTENCY CHECK: Skip if event has already been processed successfully
    const alreadyProcessed = await storage.isEventProcessed(event.id);
    if (alreadyProcessed) {
      console.log(`[Stripe Webhook] Event ${event.id} already processed, skipping`);
      return res.json({ received: true, duplicate: true });
    }

    try {
      // USE DATABASE TRANSACTION: Ensure all updates succeed or none do
      await db.transaction(async (tx: any) => {
        switch (event.type) {
          case "checkout.session.completed": {
            const session = event.data.object as Stripe.Checkout.Session;
            console.log("[Stripe Webhook] Checkout session completed:", {
              sessionId: session.id,
              customer: session.customer,
              paymentStatus: session.payment_status,
              subscription: session.subscription,
              metadata: session.metadata
            });

            const userId = session.metadata?.userId;
            const plan = session.metadata?.plan;

            console.log("[Stripe Webhook] Extracted metadata:", { userId, plan });

            if (!userId || !plan) {
              console.error("[Stripe Webhook] Î“Â¥Ã® Missing userId or plan in metadata");
              break;
            }

            try {
              if (session.subscription) {
                // Handle recurring subscription (owned/rented plans)
                const subscriptionId = session.subscription as string;
                console.log("[Stripe Webhook] Retrieving subscription:", subscriptionId);

                const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId) as any;
                console.log("[Stripe Webhook] Subscription details:", {
                  id: stripeSubscription.id,
                  status: stripeSubscription.status,
                  currentPeriodStart: stripeSubscription.current_period_start,
                  currentPeriodEnd: stripeSubscription.current_period_end,
                  trialStart: stripeSubscription.trial_start,
                  trialEnd: stripeSubscription.trial_end
                });

                // Handle period dates - use trial dates as fallback if regular period dates are undefined
                const now = new Date();
                let periodStart: Date;
                let periodEnd: Date;

                if (stripeSubscription.current_period_start && stripeSubscription.current_period_end) {
                  periodStart = new Date(stripeSubscription.current_period_start * 1000);
                  periodEnd = new Date(stripeSubscription.current_period_end * 1000);
                } else if (stripeSubscription.trial_start && stripeSubscription.trial_end) {
                  // Use trial period for subscriptions in trial
                  periodStart = new Date(stripeSubscription.trial_start * 1000);
                  periodEnd = new Date(stripeSubscription.trial_end * 1000);
                } else {
                  // Fallback to current date + 30 days
                  console.warn("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… No period dates found, using fallback");
                  periodStart = now;
                  periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
                }

                console.log("[Stripe Webhook] Calculated period:", {
                  periodStart: periodStart.toISOString(),
                  periodEnd: periodEnd.toISOString()
                });

                // SECURITY: Calculate quantity from STRIPE data, not from metadata (which could be spoofed)
                // With progressive pricing, each slot becomes a separate subscription item
                // So the true quantity is the sum of quantities across ALL subscription items
                const subscriptionItems = stripeSubscription.items?.data || [];
                const stripeVerifiedQuantity = subscriptionItems.reduce((total: number, item: any) => {
                  return total + (item.quantity || 1);
                }, 0) || 1;

                // Log metadata for debugging, but DON'T use it for quantity
                const metadataQuantity = session.metadata?.quantity ? parseInt(session.metadata.quantity) : 1;
                const isTrialSubscription = session.metadata?.isTrialSubscription === "true";

                // SECURITY: Always use Stripe-verified quantity, warn if mismatch
                if (metadataQuantity !== stripeVerifiedQuantity) {
                  console.warn("[Stripe Webhook] âš ï¸ SECURITY: Quantity mismatch detected!", {
                    metadataQuantity,
                    stripeVerifiedQuantity,
                    subscriptionItemsCount: subscriptionItems.length,
                    itemQuantities: subscriptionItems.map((item: any) => item.quantity)
                  });
                }

                // Use the verified quantity from Stripe subscription items
                const subscriptionQuantity = stripeVerifiedQuantity;

                console.log("[Stripe Webhook] Subscription quantity (verified):", {
                  stripeVerifiedQuantity,
                  metadataQuantity,
                  subscriptionItemsCount: subscriptionItems.length,
                  isTrialSubscription
                });

                // Check for duplicate subscription (webhook replay protection)
                const existingSubscription = await storage.getSubscriptionByGatewayId(subscriptionId);
                if (existingSubscription) {
                  console.log("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… Subscription already exists, updating instead of creating:", subscriptionId);
                  await storage.updateSubscription(existingSubscription.id, {
                    status: "active",
                    currentPeriodStart: periodStart,
                    currentPeriodEnd: periodEnd,
                    quantity: subscriptionQuantity,
                  });
                } else {
                  console.log("[Stripe Webhook] Creating subscription record for user:", userId);
                  await storage.createSubscription({
                    userId,
                    plan,
                    gateway: "stripe",
                    gatewaySubscriptionId: subscriptionId,
                    status: "active",
                    currentPeriodStart: periodStart,
                    currentPeriodEnd: periodEnd,
                    quantity: subscriptionQuantity,
                    isTrialSubscription,
                  });
                }

                console.log("[Stripe Webhook] Updating user subscription status:", {
                  userId,
                  tier: plan,
                  status: "active",
                  customerId: session.customer
                });

                // Check if this subscription started with a trial
                const hasTrial = stripeSubscription.trial_start && stripeSubscription.trial_end;

                // Update user with Stripe customer ID and mark trial as redeemed
                // Note: subscriptionTier/Status are DEPRECATED - subscription data comes from subscriptions table
                await storage.updateUser(userId, {
                  stripeCustomerId: session.customer as string,
                  trialRedeemed: true, // Always set - any subscription disqualifies from future trials
                });

                console.log("[Stripe Webhook] Î“Â£Ã  Successfully activated recurring subscription for user:", userId, hasTrial ? "(with trial)" : "(no trial)");

                // Reactivate accounts if they were previously disconnected
                await reactivateAllUserAccounts(userId).catch(err =>
                  console.error("[Stripe Webhook] âŒ Error triggering reactivation:", err.message)
                );
              } else if (plan === "onetime" && session.payment_status === "paid") {
                // Handle one-time payment (lifetime access)
                console.log("[Stripe Webhook] Processing one-time payment for user:", userId);

                // Check for duplicate (webhook replay protection)
                const existingSubscription = await storage.getSubscriptionByGatewayId(session.id);
                if (existingSubscription) {
                  console.log("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… One-time subscription already exists, skipping:", session.id);
                } else {
                  const now = new Date();
                  const lifetimeEnd = new Date(now.getFullYear() + 100, now.getMonth(), now.getDate()); // 100 years from now

                  await storage.createSubscription({
                    userId,
                    plan,
                    gateway: "stripe",
                    gatewaySubscriptionId: session.id, // Use session ID for one-time payments
                    status: "active",
                    currentPeriodStart: now,
                    currentPeriodEnd: lifetimeEnd,
                  });

                  console.log("[Stripe Webhook] Updating user for one-time payment:", userId);
                  // Note: subscriptionTier/Status are DEPRECATED - subscription data comes from subscriptions table
                  await storage.updateUser(userId, {
                    stripeCustomerId: session.customer as string,
                    trialRedeemed: true, // Any subscription disqualifies from future trials
                  });

                  // Process affiliate commission - use actual amount from session
                  const paymentAmount = session.amount_total || 49900; // Fallback to $499
                  await processAffiliateCommission(userId, session.id, paymentAmount, true);

                  console.log("[Stripe Webhook] Î“Â£Ã  Successfully activated one-time subscription for user:", userId);

                  // Reactivate accounts if they were previously disconnected
                  await reactivateAllUserAccounts(userId).catch(err =>
                    console.error("[Stripe Webhook] âŒ Error triggering reactivation:", err.message)
                  );
                }
              } else {
                console.warn("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… Unexpected payment configuration:", {
                  hasSubscription: !!session.subscription,
                  plan,
                  paymentStatus: session.payment_status
                });
              }
            } catch (error: any) {
              console.error("[Stripe Webhook] Î“Â¥Ã® Error processing checkout.session.completed:", {
                userId,
                plan,
                error: error.message,
                stack: error.stack
              });

              // SECURITY: Log silent failure
              await storage.createAuditLog({
                action: 'WEBHOOK_ERROR',
                resourceType: 'stripe_webhook',
                granted: false,
                denialReason: error.message,
                responseStatus: 500,
                metadata: { event: event.type, userId, plan, checkoutSessionId: session.id }
              }).catch(err => console.error('[Audit] Failed to log webhook error', err));
            }
            break;
          }

          case "customer.subscription.updated": {
            const stripeSubscription = event.data.object as any;
            console.log("[Stripe Webhook] Subscription updated:", {
              subscriptionId: stripeSubscription.id,
              status: stripeSubscription.status,
              cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end
            });

            try {
              const dbSubscription = await storage.getSubscriptionByGatewayId(stripeSubscription.id);

              if (dbSubscription) {
                console.log("[Stripe Webhook] Updating subscription for user:", dbSubscription.userId);

                // Determine new status - treat trialing as active since user has full access during trial
                const stripeStatus = stripeSubscription.status;
                const newStatus = (stripeStatus === "active" || stripeStatus === "trialing") ? "active" :
                  stripeStatus === "canceled" ? "cancelled" :
                    stripeStatus === "incomplete" ? "incomplete" : "past_due";

                // Calculate period dates with fallbacks
                let periodStart: Date | undefined;
                let periodEnd: Date | undefined;

                if (stripeSubscription.current_period_start && stripeSubscription.current_period_end) {
                  periodStart = new Date(stripeSubscription.current_period_start * 1000);
                  periodEnd = new Date(stripeSubscription.current_period_end * 1000);
                } else if (stripeSubscription.trial_start && stripeSubscription.trial_end) {
                  periodStart = new Date(stripeSubscription.trial_start * 1000);
                  periodEnd = new Date(stripeSubscription.trial_end * 1000);
                }

                // Sync quantity from Stripe subscription items
                let updatedQuantity = dbSubscription.quantity || 1;
                if (stripeSubscription.items?.data?.[0]?.quantity) {
                  updatedQuantity = stripeSubscription.items.data[0].quantity;
                }

                const updateData: any = {
                  status: newStatus,
                  cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
                  quantity: updatedQuantity,
                };

                if (periodStart && periodEnd) {
                  updateData.currentPeriodStart = periodStart;
                  updateData.currentPeriodEnd = periodEnd;
                }

                console.log("[Stripe Webhook] Updating subscription with:", { updateData, updatedQuantity });
                await storage.updateSubscription(dbSubscription.id, updateData);

                // REACTIVATION: If subscription becomes active/trialing again, restore accounts
                if (newStatus === "active" && dbSubscription.status !== "active") {
                  console.log("[Stripe Webhook] ðŸ”„ Subscription reactivated - triggering account restoration");
                  await reactivateAllUserAccounts(dbSubscription.userId).catch(err =>
                    console.error("[Stripe Webhook] âŒ Error during reactivation:", err.message)
                  );
                }

                // Note: subscriptionStatus on user is DEPRECATED - subscription status comes from subscriptions table
                // The kill switch below handles access revocation when needed

                // SOFT KILL SWITCH: Pause campaigns if subscription becomes unpaid or canceled (15-day grace period)
                const killSwitchStatuses = ["unpaid", "canceled", "incomplete_expired", "past_due"];
                if (killSwitchStatuses.includes(stripeSubscription.status)) {
                  console.log(`[Stripe Webhook] âš ï¸ Subscription status changed to ${stripeSubscription.status} - triggering soft kill switch`);
                  const result = await softKillSwitch(
                    dbSubscription.userId,
                    `Subscription status changed to ${stripeSubscription.status}`
                  );
                  console.log(`[Stripe Webhook] Soft kill switch result: ${result.paused} paused, ${result.errors} errors`);
                }

                console.log("[Stripe Webhook] Î“Â£Ã  Subscription updated successfully");
              } else {
                console.warn("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… Subscription not found in database:", stripeSubscription.id);
              }
            } catch (error: any) {
              console.error("[Stripe Webhook] Î“Â¥Ã® Error processing customer.subscription.updated:", {
                subscriptionId: stripeSubscription.id,
                error: error.message,
                stack: error.stack
              });
              // Don't throw - acknowledge receipt to Stripe even if our DB update fails
            }
            break;
          }

          case "customer.subscription.deleted": {
            const stripeSubscription = event.data.object as Stripe.Subscription;
            console.log("[Stripe Webhook] Subscription deleted:", stripeSubscription.id);

            try {
              const dbSubscription = await storage.getSubscriptionByGatewayId(stripeSubscription.id);

              if (dbSubscription) {
                console.log("[Stripe Webhook] Cancelling subscription for user:", dbSubscription.userId);

                await storage.updateSubscription(dbSubscription.id, {
                  status: "cancelled",
                });

                // Note: subscriptionTier/Status on user are DEPRECATED - subscription data comes from subscriptions table
                // Kill switch below handles access revocation

                // SOFT KILL SWITCH: Pause campaigns when subscription is deleted (15-day grace period)
                console.log("[Stripe Webhook] âš ï¸ Subscription deleted - triggering soft kill switch");
                const result = await softKillSwitch(
                  dbSubscription.userId,
                  "Subscription deleted/canceled"
                );
                console.log(`[Stripe Webhook] Soft kill switch result: ${result.paused} paused, ${result.errors} errors`);

                console.log("[Stripe Webhook] Î“Â£Ã  Subscription cancelled and accounts disconnected successfully");
              } else {
                console.warn("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… Subscription not found in database:", stripeSubscription.id);
              }
            } catch (error: any) {
              console.error("[Stripe Webhook] Î“Â¥Ã® Error processing customer.subscription.deleted:", {
                subscriptionId: stripeSubscription.id,
                error: error.message,
                stack: error.stack
              });
              // Don't throw - acknowledge receipt to Stripe even if our DB update fails
            }
            break;
          }

          case "invoice.payment_succeeded": {
            const invoice = event.data.object as any;
            console.log("[Stripe Webhook] Invoice payment succeeded:", {
              invoiceId: invoice.id,
              customerId: invoice.customer,
              subscriptionId: invoice.subscription,
              amountPaid: invoice.amount_paid,
              billingReason: invoice.billing_reason
            });

            try {
              // Skip initial subscription invoices - those are handled by checkout.session.completed
              if (invoice.billing_reason === 'subscription_cycle') {
                // Find user by Stripe customer ID
                const stripeCustomerId = invoice.customer as string;
                const user = await storage.getUserByStripeCustomerId(stripeCustomerId);

                if (user) {
                  // Process affiliate commission for recurring payment
                  await processAffiliateCommission(
                    user.id,
                    invoice.id,
                    invoice.amount_paid, // Amount in cents
                    false // Recurring, not lifetime
                  );
                  console.log("[Stripe Webhook] Î“Â£Ã  Recurring payment processed for affiliate commission");
                }
              }
            } catch (error: any) {
              console.error("[Stripe Webhook] Î“Â¥Ã® Error processing invoice.payment_succeeded:", {
                invoiceId: invoice.id,
                error: error.message
              });
            }
            break;
          }

          case "invoice.payment_failed": {
            const invoice = event.data.object as any; // Use any for flexibility with Stripe API versions
            console.log("[Stripe Webhook] Invoice payment failed:", {
              invoiceId: invoice.id,
              customerId: invoice.customer,
              subscriptionId: invoice.subscription,
              attemptCount: invoice.attempt_count
            });

            try {
              // Find user by Stripe customer ID
              const stripeCustomerId = invoice.customer as string;
              const user = await storage.getUserByStripeCustomerId(stripeCustomerId);

              if (user) {
                console.log(`[Stripe Webhook] Payment failed for user ${user.id} (attempt ${invoice.attempt_count})`);

                // Update subscription status to past_due
                const subscriptionId = invoice.subscription;
                if (subscriptionId) {
                  const dbSubscription = await storage.getSubscriptionByGatewayId(subscriptionId as string);
                  if (dbSubscription) {
                    await storage.updateSubscription(dbSubscription.id, {
                      status: "past_due",
                    });
                  }
                }

                // Always trigger soft kill switch on payment failure (starts/continues 15-day grace period)
                console.log(`[Stripe Webhook] âš ï¸ Payment failed (attempt ${invoice.attempt_count}) - triggering soft kill switch for user ${user.id}`);
                const result = await softKillSwitch(
                  user.id,
                  `Invoice payment failed (attempt ${invoice.attempt_count})`
                );
                console.log(`[Stripe Webhook] Soft kill switch result: ${result.paused} paused, ${result.errors} errors`);

                console.log("[Stripe Webhook] Î“Â£Ã  Payment failure processed");
              } else {
                console.warn("[Stripe Webhook] Î“ÃœÃ¡âˆ©â••Ã… User not found for customer:", stripeCustomerId);
              }
            } catch (error: any) {
              console.error("[Stripe Webhook] Î“Â¥Ã® Error processing invoice.payment_failed:", {
                invoiceId: invoice.id,
                error: error.message,
                stack: error.stack
              });
              // Don't throw - acknowledge receipt to Stripe even if our DB update fails
            }
            break;
          }
        }

        // MARK EVENT AS PROCESSED SUCCESSFULLY
        await storage.markEventProcessed(event.id, event.type, { metadata: event.data.object instanceof Object ? (event.data.object as any).metadata : undefined }, tx);
      });

      res.json({ received: true });
    } catch (error: any) {
      console.error("[Stripe Webhook] Î“Â¥Ã® Error processing Stripe webhook:", {
        eventId: event.id,
        eventType: event.type,
        error: error.message,
        stack: error.stack
      });

      // SECURITY: Log critical failure
      await storage.createAuditLog({
        action: 'WEBHOOK_FAILED',
        resourceType: 'stripe_webhook',
        granted: false,
        denialReason: error.message,
        responseStatus: 500,
        metadata: { event: event.type, eventId: event.id }
      }).catch(err => console.error('[Audit] Failed to log webhook error', err));

      res.status(500).send(`Webhook Error: ${error.message}`);
    }
  });

  // Unipile LinkedIn integration routes
  app.post("/api/linkedin/auth-url", checkAccountConnectionLimit(), async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const { accountType } = req.body; // Add support for accountType in request body
      const user = await storage.getUser(req.session.userId);

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (!unipileApiKey || !unipileDsn) {
        console.error("[Unipile] Missing configuration:", {
          hasApiKey: !!unipileApiKey,
          hasDsn: !!unipileDsn
        });
        return res.status(500).json({ message: "Unipile configuration missing - please configure UNIPILE_API_KEY and UNIPILE_DSN" });
      }

      // Ensure DSN has https:// scheme
      if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      // Set expiration to 1 hour from now
      const expiresOn = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      // Determine redirect URLs based on user type and account type
      // If admin is adding virtual account, redirect to admin console, otherwise redirect to accounts page
      const redirectBase = (user.isAdmin && accountType === "virtual") ? "/app-console-ops" : "/accounts";

      const requestBody = {
        type: "create",
        providers: ["LINKEDIN"],
        api_url: unipileDsn,
        expiresOn,
        success_redirect_url: `${req.protocol}://${req.get("host")}${redirectBase}?connected=true`,
        failure_redirect_url: `${req.protocol}://${req.get("host")}${redirectBase}?error=true`,
        notify_url: `${req.protocol}://${req.get("host")}/api/linkedin/webhook`,
        name: `${req.session.userId}|${accountType || 'owned'}`,
      };

      console.log("[Unipile] Requesting hosted auth URL:", {
        url: `${unipileDsn}/api/v1/hosted/accounts/link`,
        userId: req.session.userId,
        isAdmin: user.isAdmin,
        accountType: accountType || 'owned',
        redirectBase,
        hasApiKey: !!unipileApiKey
      });

      // Request hosted auth URL from Unipile
      const response = await fetch(`${unipileDsn}/api/v1/hosted/accounts/link`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": unipileApiKey,
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorData = await response.text();
        console.error("[Unipile] API error:", {
          status: response.status,
          statusText: response.statusText,
          error: errorData
        });
        throw new Error(`Unipile API error: ${response.status} - ${errorData}`);
      }

      const data = await response.json();
      console.log("[Unipile] Successfully got auth URL");
      console.log("[LinkedIn] Webhook callback URL:", `${req.protocol}://${req.get("host")}/api/linkedin/webhook`);

      // White-label: Replace Unipile's domain with custom auth domain
      const whitelabeledUrl = data.url.replace('account.unipile.com', 'auth.warmlike.com');
      console.log("[Unipile] White-labeled auth URL:", whitelabeledUrl);

      res.json({ url: whitelabeledUrl, accountId: data.account_id });
    } catch (error: any) {
      console.error("[Unipile] Error in auth-url endpoint:", error.message, error.cause);
      res.status(500).json({ message: error.message });
    }
  });

  // Check for connection errors after OAuth redirect
  app.get("/api/linkedin/connection-status", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    // Find and clear any error for this user (single-use)
    const error = connectionErrors.get(req.session.userId);
    if (error) {
      // Immediately delete to ensure single-use (prevents stale errors on refresh)
      connectionErrors.delete(req.session.userId);
      console.log("[Connection Status] Retrieved and cleared error for user:", req.session.userId);
      return res.json({ error: error.message });
    }

    res.json({ error: null });
  });

  // Webhook endpoint for Unipile to notify about account lifecycle events
  app.post("/api/linkedin/webhook", async (req, res) => {
    // Error message constant for duplicate account error
    const ERROR_DUPLICATE_ACCOUNT = "This LinkedIn account is already connected to another user. Please use a different LinkedIn account.";

    // Flag to track if response has been sent (prevents double response bug)
    let responseSent = false;

    try {
      await db.transaction(async (tx: any) => {
        console.log("[Unipile Webhook] Received:", JSON.stringify(req.body, null, 2));

        // Unipile sends webhooks in two formats:
        // 1. Direct format: { account_id, name (userId), provider, status }
        // 2. AccountStatus format: { AccountStatus: { account_id, account_type, message } }

        let accountId: string;
        let userId: string | undefined;
        let provider: string;
        let status: string;

        let accountTypeAttribute = "owned";
        if (req.body.AccountStatus) {
          // Format from account lifecycle webhook
          accountId = req.body.AccountStatus.account_id;
          provider = req.body.AccountStatus.account_type;
          status = req.body.AccountStatus.message;
        } else {
          // Format from notify_url callback
          accountId = req.body.account_id;
          const nameValue = req.body.name || "";
          if (nameValue.includes("|")) {
            const parts = nameValue.split("|");
            userId = parts[0];
            accountTypeAttribute = parts[1];
          } else {
            userId = nameValue;
          }
          provider = req.body.provider;
          status = req.body.status;
        }

        console.log("[Unipile Webhook] Parsed:", { accountId, userId, provider, status, accountTypeAttribute });

        const unipileApiKey = process.env.UNIPILE_API_KEY;
        let unipileDsn = process.env.UNIPILE_DSN;

        // Ensure DSN has https:// scheme (same as auth-url endpoint)
        if (unipileDsn && !unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
          unipileDsn = `https://${unipileDsn}`;
        }

        // Handle account creation or reconnection
        if (status === "CREATION_SUCCESS" || status === "RECONNECTED" || status === "OK") {
          try {
            // Fetch account details from Unipile to get the provider type
            console.log("[Unipile Webhook] Fetching account details from:", `${unipileDsn}/api/v1/accounts/${accountId}`);
            const response = await fetch(`${unipileDsn}/api/v1/accounts/${accountId}`, {
              headers: {
                "X-API-KEY": unipileApiKey!,
              },
            });

            if (!response.ok) {
              console.error("[Unipile Webhook] Failed to fetch account details:", response.status);
              // Delete the account from Unipile since we cannot process it
              await deleteUnipileAccount(accountId, "Unipile Webhook - Fetch Failed");
              responseSent = true;
              res.json({ received: true, error: "Failed to fetch account details" });
              return;
            }

            const accountData = await response.json();

            // Log ONLY the structure (field presence) to debug missing URNs - NEVER log full objects (security risk)
            console.log("[Unipile Webhook] Î“Â£Ã  Account data received from Unipile API");
            console.log("[Unipile Webhook] Field presence check:", {
              hasType: !!accountData.type,
              hasName: !!accountData.name,
              hasDisplayName: !!accountData.display_name,
              hasProfileUrl: !!accountData.profile_url || !!accountData.profileUrl,
              hasProviderId: !!accountData.provider_id,
              hasPublicIdentifier: !!accountData.public_identifier,
              hasPersonUrn: !!accountData.person_urn,
              hasIdentifiers: !!accountData.identifiers,
              hasPerson: !!accountData.person,
              hasMeta: !!accountData.meta,
              hasLinkedin: !!accountData.linkedin,
              hasData: !!accountData.data,
              hasAccount: !!accountData.account,
              hasConnectionParams: !!accountData.connection_params,
              hasConnectionParamsIm: !!accountData.connection_params?.im,
              topLevelKeys: Object.keys(accountData)
            });

            // Log nested object structure (NOT values - security risk)
            if (accountData.identifiers) {
              console.log("[Unipile Webhook] identifiers keys:", Object.keys(accountData.identifiers));
            }
            if (accountData.person) {
              console.log("[Unipile Webhook] person keys:", Object.keys(accountData.person));
            }
            if (accountData.meta?.person) {
              console.log("[Unipile Webhook] meta.person keys:", Object.keys(accountData.meta.person));
            }
            if (accountData.linkedin?.member) {
              console.log("[Unipile Webhook] linkedin.member keys:", Object.keys(accountData.linkedin.member));
            }
            if (accountData.connection_params?.im) {
              console.log("[Unipile Webhook] connection_params.im keys:", Object.keys(accountData.connection_params.im));
            }

            // Only process LinkedIn accounts
            if (accountData.type !== "LINKEDIN") {
              console.log("[Unipile Webhook] Ignoring non-LinkedIn account:", accountData.type);
              // Delete non-LinkedIn accounts from Unipile since we only support LinkedIn
              await deleteUnipileAccount(accountId, "Unipile Webhook - Non-LinkedIn");
              responseSent = true;
              res.json({ received: true });
              return;
            }

            // FALLBACK: If webhook payload didn't include top-level name/userId (AccountStatus format),
            // try to extract it from the fetched account details (accountData.name).
            if (!userId && accountData.name) {
              const nameValue = accountData.name || "";
              if (nameValue.includes("|")) {
                const parts = nameValue.split("|");
                userId = parts[0];
                accountTypeAttribute = parts[1] || accountTypeAttribute;
                console.log("[Unipile Webhook] Î“Â£Ã  Extracted userId/accountType from accountData.name:", { userId, accountTypeAttribute });
              } else {
                userId = nameValue;
                console.log("[Unipile Webhook] Î“Â£Ã  Extracted userId from accountData.name:", { userId });
              }
            }

            // ACCOUNT DEDUPLICATION: Prevent duplicate connections
            // Extract deduplication keys from Unipile data
            // Check multiple possible URN locations in the Unipile response
            let personUrn: string | null = null;
            let publicIdentifier: string | null = null;
            let urnSource = "not_found";

            console.log("[Unipile Webhook] â‰¡Æ’Ã¶Ã¬ Attempting URN extraction from multiple possible locations...");

            // For LinkedIn accounts, extract publicIdentifier from connection_params.im
            // This is the correct location per Unipile API documentation
            if (accountData.connection_params?.im?.publicIdentifier) {
              publicIdentifier = accountData.connection_params.im.publicIdentifier;
              console.log("[Unipile Webhook] Î“Â£Ã  Found publicIdentifier at: connection_params.im.publicIdentifier");
            }

            // Try all possible URN locations in order of preference
            // Priority: connection_params.im.id > identifiers > top-level fields
            if (accountData.connection_params?.im?.id) {
              personUrn = accountData.connection_params.im.id;
              urnSource = "connection_params.im.id";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.identifiers?.linkedin_member_urn) {
              personUrn = accountData.identifiers.linkedin_member_urn;
              urnSource = "identifiers.linkedin_member_urn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.provider_id) {
              personUrn = accountData.provider_id;
              urnSource = "provider_id";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.public_identifier) {
              personUrn = accountData.public_identifier;
              urnSource = "public_identifier";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.connection_params?.im?.publicIdentifier) {
              // Use publicIdentifier as fallback if no URN found
              personUrn = accountData.connection_params.im.publicIdentifier;
              urnSource = "connection_params.im.publicIdentifier";
              console.log("[Unipile Webhook] Î“Â£Ã  Using publicIdentifier as URN:", urnSource);
            } else if (accountData.person?.urn) {
              personUrn = accountData.person.urn;
              urnSource = "person.urn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.meta?.person?.urn) {
              personUrn = accountData.meta.person.urn;
              urnSource = "meta.person.urn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.linkedin?.member?.personUrn) {
              personUrn = accountData.linkedin.member.personUrn;
              urnSource = "linkedin.member.personUrn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.person_urn) {
              personUrn = accountData.person_urn;
              urnSource = "person_urn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.data?.provider_id) {
              personUrn = accountData.data.provider_id;
              urnSource = "data.provider_id";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.account?.provider_id) {
              personUrn = accountData.account.provider_id;
              urnSource = "account.provider_id";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.identifiers?.member_urn) {
              personUrn = accountData.identifiers.member_urn;
              urnSource = "identifiers.member_urn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else if (accountData.member_urn) {
              personUrn = accountData.member_urn;
              urnSource = "member_urn";
              console.log("[Unipile Webhook] Î“Â£Ã  Found URN at:", urnSource);
            } else {
              console.warn("[Unipile Webhook] Î“Â¥Ã® URN not found in any checked locations");
              console.warn("[Unipile Webhook] Î“Â¥Ã® Checked locations: connection_params.im.id, connection_params.im.publicIdentifier, identifiers.linkedin_member_urn, provider_id, public_identifier, person.urn, meta.person.urn, linkedin.member.personUrn, person_urn, data.provider_id, account.provider_id, identifiers.member_urn, member_urn");
            }

            // Build profile URL from publicIdentifier if not provided directly
            let profileUrl = accountData.profile_url || accountData.profileUrl;
            if (!profileUrl && publicIdentifier) {
              profileUrl = `https://www.linkedin.com/in/${publicIdentifier}`;
              console.log("[Unipile Webhook] Î“Â£Ã  Built profileUrl from publicIdentifier");
            }
            const displayName = accountData.display_name || accountData.name || "LinkedIn Account";

            // Mask PII in logs - only show presence and source, not actual values
            console.log("[Unipile Webhook] â‰¡Æ’Ã´Ã¨ Deduplication data extracted:", {
              hasPersonUrn: !!personUrn,
              urnSource,
              hasPublicIdentifier: !!publicIdentifier,
              hasProfileUrl: !!profileUrl,
              hasDisplayName: !!displayName
            });

            // Warn if missing deduplication keys, but allow account creation anyway
            // The account will be created with null URN/profileUrl and can be synced later
            if (!personUrn && !profileUrl) {
              console.warn("[Unipile Webhook] Î“ÃœÃ¡âˆ©â••Ã… CRITICAL: Missing both person_urn and profile_url!");
              console.warn("[Unipile Webhook] Î“ÃœÃ¡âˆ©â••Ã… Account will be created with null deduplication keys");
              console.warn("[Unipile Webhook] Î“ÃœÃ¡âˆ©â••Ã… This account will need manual sync to populate URN data");
              console.warn("[Unipile Webhook] Î“ÃœÃ¡âˆ©â••Ã… Check Unipile API response above for available fields");
            }

            // Look up existing account by personUrn (primary key), profileUrl (fallback), or Unipile account ID (last resort)
            let existingAccount: OwnedLinkedinAccount | undefined;

            if (personUrn) {
              existingAccount = await storage.getOwnedLinkedinAccountByPersonUrn(personUrn);
              console.log("[Unipile Webhook] Lookup by personUrn:", existingAccount ? "found" : "not found");
            }

            if (!existingAccount && profileUrl) {
              existingAccount = await storage.getOwnedLinkedinAccountByProfileUrl(profileUrl);
              console.log("[Unipile Webhook] Lookup by profileUrl:", existingAccount ? "found" : "not found");
            }

            // Fallback: Use Unipile account ID for deduplication when URN/profileUrl are missing
            // This prevents duplicate account creation on webhook replays
            if (!existingAccount) {
              existingAccount = await storage.getOwnedLinkedinAccountByUnipileId(accountId);
              console.log("[Unipile Webhook] Lookup by Unipile accountId:", existingAccount ? "found" : "not found");
            }

            if (existingAccount) {
              // Duplicate detected - check if it's the same user or different user

              if (existingAccount.userId === userId) {
                // CASE A: Same user reconnecting their account

                // Check if the existing record already has a Unipile account ID
                if (existingAccount.unipileAccountId && existingAccount.unipileAccountId !== accountId) {
                  // Existing Unipile account already present - delete the new one to avoid duplicates
                  console.log("[Unipile Webhook] Î“Â£Ã  User reconnecting - existing Unipile account found");
                  console.log("[Unipile Webhook] Keeping existing Unipile ID:", existingAccount.unipileAccountId);
                  console.log("[Unipile Webhook] Deleting new Unipile ID:", accountId);

                  await deleteUnipileAccount(accountId, "Unipile Webhook - Duplicate Unipile Account");

                  // Update the record to ensure it's active, but keep the existing Unipile account ID
                  await storage.updateOwnedLinkedinAccount(existingAccount.id, {
                    status: "active",
                    displayName: displayName || existingAccount.displayName,
                    personUrn: personUrn || existingAccount.personUrn,
                    profileUrl: profileUrl || existingAccount.profileUrl,
                  });
                  console.log("[Unipile Webhook] Î“Â£Ã  Updated account status, kept existing Unipile ID");
                } else {
                  // No existing Unipile account or same Unipile account - update with new/same ID
                  console.log("[Unipile Webhook] Î“Â£Ã  Same user reconnecting - updating account");
                  await storage.updateOwnedLinkedinAccount(existingAccount.id, {
                    unipileAccountId: accountId,
                    status: "active",
                    displayName: displayName || existingAccount.displayName,
                    personUrn: personUrn || existingAccount.personUrn,
                    profileUrl: profileUrl || existingAccount.profileUrl,
                  });
                  console.log("[Unipile Webhook] Î“Â£Ã  Successfully updated account:", {
                    accountId: existingAccount.id,
                    oldUnipileId: existingAccount.unipileAccountId,
                    newUnipileId: accountId,
                    hasPersonUrn: !!personUrn,
                    hasProfileUrl: !!profileUrl
                  });
                }
              } else {
                // CASE B: Different user trying to connect an already-registered account
                // Block this connection to prevent duplicate billing and cross-account takeover
                console.error("[Unipile Webhook] Î“Â¥Ã® SECURITY: Duplicate account detected - different user");
                console.error("[Unipile Webhook] Account already owned by user:", existingAccount.userId);
                console.error("[Unipile Webhook] Attempted connection by user (requester):", userId);
                console.error("[Unipile Webhook] Deduplication keys:", { personUrn, profileUrl });

                // Delete the duplicate account from Unipile to prevent confusion
                await deleteUnipileAccount(accountId, "Unipile Webhook - Duplicate Account");

                // Store error in cache for the REQUESTER (userId from webhook) to retrieve
                // NOT for the existing account owner
                if (userId) {
                  connectionErrors.set(userId, {
                    message: ERROR_DUPLICATE_ACCOUNT,
                    timestamp: Date.now()
                  });
                  console.log("[Unipile Webhook] Î“Â£Ã  Stored connection error for REQUESTER:", userId);

                  // SECURITY: Log security event
                  await storage.createAuditLog({
                    userId: userId,
                    action: 'SECURITY_EVENT: DUPLICATE_ACCOUNT',
                    resourceType: 'unipile_webhook',
                    granted: false,
                    denialReason: ERROR_DUPLICATE_ACCOUNT,
                    responseStatus: 409,
                    metadata: { accountId, personUrn, profileUrl }
                  }).catch(err => console.error('[Audit] Failed to log duplicate account security event', err));
                }

                responseSent = true;
                res.status(409).json({
                  received: true,
                  error: ERROR_DUPLICATE_ACCOUNT,
                  duplicate: true
                });
                return;
              }
            } else if (userId) {
              // No duplicate found - check if admin connecting for virtual pool
              const user = await storage.getUser(userId);

              // Check if this is an admin adding to virtual accounts pool
              if (user?.isAdmin && accountTypeAttribute === "virtual") {
                // Check for existing virtual account by URN or Unipile ID
                let existingVirtualAccount = null;

                if (personUrn) {
                  existingVirtualAccount = await storage.getVirtualAccountByPersonUrn(personUrn);
                }

                if (!existingVirtualAccount) {
                  existingVirtualAccount = await storage.getVirtualAccountByUnipileId(accountId);
                }

                if (existingVirtualAccount) {
                  // Update existing virtual account
                  console.log("[Unipile Webhook] Î“Â£Ã  Admin reconnecting virtual account - updating");
                  await storage.updateVirtualAccount(existingVirtualAccount.id, {
                    unipileAccountId: accountId,
                    displayName: displayName || existingVirtualAccount.displayName,
                    personUrn: personUrn || existingVirtualAccount.personUrn,
                    profileUrl: profileUrl || existingVirtualAccount.profileUrl,
                  });
                  console.log("[Unipile Webhook] Î“Â£Ã  Successfully updated virtual account:", existingVirtualAccount.id);
                } else {
                  // Create new virtual account
                  console.log("[Unipile Webhook] Î“Â£Ã  Creating new virtual account for admin:", userId);
                  const newVirtualAccount = await storage.createVirtualAccount({
                    unipileAccountId: accountId,
                    displayName: displayName,
                    personUrn: personUrn || null,
                    profileUrl: profileUrl || null,
                    status: "available",
                    notes: `Added by admin ${user.username || user.email} via OAuth`,
                  });
                  console.log("[Unipile Webhook] Î“Â£Ã  Successfully created virtual account:", {
                    accountId: newVirtualAccount.id,
                    hasDisplayName: !!newVirtualAccount.displayName,
                    unipileAccountId: newVirtualAccount.unipileAccountId,
                    hasPersonUrn: !!newVirtualAccount.personUrn,
                    hasProfileUrl: !!newVirtualAccount.profileUrl
                  });
                }
              } else {
                // Regular user or admin adding an owned account - check subscription limits
                // Admins bypass subscription checks for their own accounts (owned) as well
                if (!user?.isAdmin) {
                  console.log("[Unipile Webhook] Checking subscription limits for user:", userId);
                  const subContext = await getSubscriptionContextForUser(userId);
                  const agg = subContext.aggregatedEntitlements;

                  // Calculate total account usage
                  const totalAccountsUsed = subContext.currentUsage.ownedAccounts + subContext.currentUsage.rentedAccounts;
                  const totalAccountSlots = agg.personalSlots + agg.companySlots + agg.onetimeSlots;

                  // Check if user is over their account limit
                  if (!subContext.isActive) {
                    console.error("[Unipile Webhook] Î“Â¥Ã® User has no active subscription:", userId);
                    await deleteUnipileAccount(accountId, "Unipile Webhook - No Subscription");
                    connectionErrors.set(userId, {
                      message: "Active subscription required to connect accounts. Please subscribe to a plan.",
                      timestamp: Date.now()
                    });
                    responseSent = true;
                    res.status(402).json({
                      received: true,
                      error: "Active subscription required",
                      upgradeRequired: true
                    });
                    return;
                  }

                  if (!agg.canConnectOwnAccounts) {
                    console.error("[Unipile Webhook] Î“Â¥Ã® User plan does not allow connecting accounts:", userId);
                    await deleteUnipileAccount(accountId, "Unipile Webhook - Plan Restriction");
                    connectionErrors.set(userId, {
                      message: "Your plan does not allow connecting own accounts. Please upgrade.",
                      timestamp: Date.now()
                    });
                    responseSent = true;
                    res.status(402).json({
                      received: true,
                      error: "Plan does not allow connecting accounts",
                      upgradeRequired: true
                    });
                    return;
                  }

                  if (totalAccountsUsed >= totalAccountSlots) {
                    console.error("[Unipile Webhook] Î“Â¥Ã® User has reached account limit:", {
                      userId,
                      used: totalAccountsUsed,
                      limit: totalAccountSlots
                    });
                    await deleteUnipileAccount(accountId, "Unipile Webhook - Limit Reached");
                    connectionErrors.set(userId, {
                      message: `Account limit reached (${totalAccountsUsed}/${totalAccountSlots}). Subscribe to more plans for additional accounts.`,
                      timestamp: Date.now()
                    });
                    responseSent = true;
                    res.status(402).json({
                      received: true,
                      error: "Account limit reached",
                      upgradeRequired: true,
                      limit: totalAccountSlots,
                      current: totalAccountsUsed
                    });
                    return;
                  }
                }

                // Limits passed or admin - create the account
                console.log("[Unipile Webhook] Î“Â£Ã  Validation passed - creating account for user:", userId);
                const newAccount = await storage.createOwnedLinkedinAccount({
                  userId,
                  accountType: "owned",
                  unipileAccountId: accountId,
                  displayName: displayName,
                  personUrn: personUrn,
                  profileUrl: profileUrl,
                  status: "active",
                });

                // For logging purposes, calculate usage stats
                const newSubContext = await getSubscriptionContextForUser(userId);
                const newUsedSlots = newSubContext.currentUsage.ownedAccounts + newSubContext.currentUsage.rentedAccounts;
                const newTotalSlots = newSubContext.aggregatedEntitlements.personalSlots + newSubContext.aggregatedEntitlements.companySlots + newSubContext.aggregatedEntitlements.onetimeSlots;

                console.log("[Unipile Webhook] Î“Â£Ã  Successfully created account:", {
                  accountId: newAccount.id,
                  hasDisplayName: !!newAccount.displayName,
                  unipileAccountId: newAccount.unipileAccountId,
                  hasPersonUrn: !!newAccount.personUrn,
                  hasProfileUrl: !!newAccount.profileUrl,
                  usedSlots: newUsedSlots,
                  totalSlots: newTotalSlots
                });
              }
            } else {
              console.error("[Unipile Webhook] Î“Â¥Ã® No userId found - cannot create account");
              // Delete the account from Unipile since we cannot process it without a userId
              await deleteUnipileAccount(accountId, "Unipile Webhook - No UserId");
            }
          } catch (fetchError: any) {
            console.error("[Unipile Webhook] Error fetching account details:", fetchError.message);
            // Delete the account from Unipile since we cannot process it due to fetch error
            await deleteUnipileAccount(accountId, "Unipile Webhook - Fetch Error");
            // Return success to prevent webhook retry storms, but log the error
            responseSent = true;
            res.json({ received: true, error: "Unipile API unreachable" });
            return;
          }
        }

        // Handle account disconnection or credential issues
        else if (status === "CREDENTIALS" || status === "ERROR" || status === "STOPPED") {
          console.log("[Unipile Webhook] Account disconnected/error:", status);

          // Check if it's a regular LinkedIn account (owned)
          const account = await storage.getOwnedLinkedinAccountByUnipileId(accountId);
          if (account) {
            await storage.updateOwnedLinkedinAccount(account.id, { status: "disconnected" });
            console.log("[Unipile Webhook] Updated owned account status to disconnected");

            // CRITICAL: Pause all active campaigns using this account
            const affectedCampaigns = await storage.getCampaignsByOwnedLinkedinAccountId(account.id);
            for (const campaign of affectedCampaigns) {
              if (campaign.status === 'active') {
                await storage.updateCampaign(campaign.id, { status: 'paused' });
                console.log(`[Unipile Webhook] Paused campaign ${campaign.id} due to account disconnection`);
              }
            }

            // Recalculate account usage (will be 0 since all campaigns are paused)
            await storage.recalcOwnedAccountUsage(account.id);
            console.log(`[Unipile Webhook] Recalculated usage for owned account ${account.id}`);
          } else {
            // Check if it's a virtual account from the pool
            const virtualAccount = await storage.getVirtualAccountByUnipileId(accountId);
            if (virtualAccount) {
              // Set to maintenance - the account needs admin attention (re-auth)
              await storage.updateVirtualAccount(virtualAccount.id, { status: "maintenance" });
              console.log(`[Unipile Webhook] Virtual account ${virtualAccount.id} set to maintenance due to auth issue`);

              // Pause ALL campaigns using this virtual account (not just assignedCampaignId which is deprecated)
              const affectedCampaigns = await storage.getCampaignsByVirtualAccountId(virtualAccount.id);
              let pausedCount = 0;
              for (const campaign of affectedCampaigns) {
                if (campaign.status === 'active') {
                  await storage.updateCampaign(campaign.id, { status: 'paused' });
                  console.log(`[Unipile Webhook] â¸ï¸ Paused campaign ${campaign.id} (${campaign.name}) due to virtual account auth issue (accountSource: ${campaign.accountSource})`);
                  pausedCount++;
                }
              }
              console.log(`[Unipile Webhook] âœ… Paused ${pausedCount} campaigns due to virtual account ${virtualAccount.id} auth issue`);

              // Recalculate virtual account usage (will be 0 since all campaigns are paused)
              await storage.recalcVirtualAccountUsage(virtualAccount.id);
              console.log(`[Unipile Webhook] Recalculated usage for virtual account ${virtualAccount.id}`);

              // Send email notification to admin about account needing attention
              try {
                const { sendAdminVirtualAccountMaintenanceEmail } = await import('./services/email');
                await sendAdminVirtualAccountMaintenanceEmail(
                  virtualAccount.displayName || 'Unknown',
                  virtualAccount.id,
                  status,
                  virtualAccount.assignedUserId || undefined
                );
                console.log(`[Unipile Webhook] Admin notified about virtual account maintenance`);
              } catch (emailError: any) {
                console.error(`[Unipile Webhook] Failed to send admin email:`, emailError.message);
              }
            }
          }
        }

      });
      // Only send default success response if no response was sent inside the transaction
      if (!responseSent) {
        res.json({ received: true });
      }
    } catch (error: any) {
      console.error("[Unipile Webhook] Error:", error.message);

      // SECURITY: Log silent failure
      await storage.createAuditLog({
        action: 'WEBHOOK_ERROR',
        resourceType: 'unipile_webhook',
        granted: false,
        denialReason: error.message,
        responseStatus: 500,
        metadata: { body: sanitizeForAudit(req.body) }
      }).catch(err => console.error('[Audit] Failed to log unipile webhook error', err));

      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/linkedin/verify-account", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const { accountId } = req.body;
      const unipileApiKey = process.env.UNIPILE_API_KEY;
      const unipileDsn = process.env.UNIPILE_DSN;

      // Fetch account details from Unipile
      const response = await fetch(`${unipileDsn}/api/v1/accounts/${accountId}`, {
        headers: {
          "X-API-KEY": unipileApiKey!,
        },
      });

      const accountData = await response.json();

      // Store the account in our database
      const OwnedLinkedinAccount = await storage.createOwnedLinkedinAccount({
        userId: req.session.userId,
        accountType: "owned",
        unipileAccountId: accountId,
        displayName: accountData.name || "LinkedIn Account",
        profileUrl: accountData.profile_url,
        status: "active",
      });

      res.json(OwnedLinkedinAccount);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });


  app.get("/api/admin/users", async (req, res) => { 
     if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const users = await storage.getAllUsers();

      // Enhance each user with computed subscription status from subscriptions table
      const enhancedUsers = await Promise.all(users.map(async (u) => {
        const userSubs = await storage.getAllSubscriptionsByUser(u.id);
        const activeSubs = userSubs.filter((s: any) => s.status === 'active' || s.status === 'trialing');

        // Compute effective tier and status
        let computedTier = 'free';
        let computedStatus = 'inactive';

        if (activeSubs.length > 0) {
          computedStatus = activeSubs.some((s: any) => s.status === 'trialing') ? 'trialing' : 'active';
          if (activeSubs.some((s: any) => s.plan === 'custom')) computedTier = 'custom';
          else if (activeSubs.some((s: any) => s.plan === 'onetime')) computedTier = 'onetime';
          else if (activeSubs.some((s: any) => s.plan === 'rented')) computedTier = 'rented';
          else if (activeSubs.some((s: any) => s.plan === 'owned')) computedTier = 'owned';
        }

        return {
          ...u,
          subscriptionTier: computedTier,
          subscriptionStatus: computedStatus,
          subscriptions: userSubs.map((s: any) => ({ plan: s.plan, status: s.status, quantity: s.quantity || 1 }))
        };
      }));

      res.json(enhancedUsers);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });
  // ===== AFFILIATE ENDPOINTS =====

  // Generate unique affiliate code
  function generateAffiliateCode(): string {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  // MLM Commission rates by referral chain level
  // Level 1: Direct referrals (you referred them directly) - 15%
  // Level 2: Second generation (your referrals' referrals) - 10%
  // Level 3: Third generation (your referrals' referrals' referrals) - 5%
  const MLM_COMMISSION_RATES: Record<1 | 2 | 3, number> = {
    1: 0.15, // 15% for direct referrals
    2: 0.10, // 10% for second-level referrals
    3: 0.05  // 5% for third-level referrals
  };

  // Calculate and record MLM chain commissions (up to 3 levels deep)
  async function processAffiliateCommission(
    userId: string,
    transactionId: string,
    transactionAmount: number,
    isLifetime: boolean
  ): Promise<void> {
    try {
      // Get user to find their referring affiliate
      const user = await storage.getUser(userId);
      if (!user?.referredByAffiliateId) {
        console.log(`[Affiliate] User ${userId} has no referrer - skipping commission`);
        return;
      }

      // Process up to 3 levels of MLM commissions
      let currentAffiliateId: string | null = user.referredByAffiliateId;

      for (let level = 1; level <= 3 && currentAffiliateId; level++) {
        const affiliate = await storage.getAffiliate(currentAffiliateId);
        if (!affiliate) {
          console.log(`[Affiliate] Affiliate ${currentAffiliateId} not found - stopping chain at level ${level}`);
          break;
        }

        // IDEMPOTENCY CHECK: Ensure we haven't already processed this transaction for this affiliate
        const existingCommission = await storage.getCommissionByTransactionAndAffiliate(transactionId, affiliate.id);
        if (existingCommission) {
          console.log(`[Affiliate] Commission for transaction ${transactionId} already exists for affiliate ${affiliate.id} - skipping`);
          continue;
        }

        // Calculate commission for this level
        const rate = MLM_COMMISSION_RATES[level as 1 | 2 | 3];
        const commissionAmount = Math.round(transactionAmount * rate);
        const commissionRate = `${rate * 100}% (Level ${level})`;

        // Find or create the referral record for this relationship
        let referral = await storage.getReferralByAffiliateAndUser(affiliate.id, userId);

        if (!referral) {
          // Create referral record for this level
          referral = await storage.createReferral({
            affiliateId: affiliate.id,
            referredUserId: userId,
            level,
            converted: true
          });
        } else if (!referral.converted) {
          // Mark as converted if not already
          await storage.updateReferral(referral.id, { converted: true });
        }

        // Create commission record
        await storage.createAffiliateCommission({
          affiliateId: affiliate.id,
          referralId: referral.id,
          transactionId,
          transactionAmount,
          commissionAmount,
          commissionRate,
          level,
          status: 'pending'
        });

        // Update affiliate's pending earnings
        await storage.updateAffiliatePendingEarnings(affiliate.id, commissionAmount);

        console.log(`[Affiliate] Level ${level} commission: $${commissionAmount / 100} for affiliate ${affiliate.affiliateCode}`);

        // Move up the chain - find who referred this affiliate
        const affiliateUser = await storage.getUser(affiliate.userId);
        currentAffiliateId = affiliateUser?.referredByAffiliateId || null;
      }

      console.log(`[Affiliate] MLM commission chain processed for user ${userId}`);
    } catch (error: any) {
      console.error(`[Affiliate] Error processing commission:`, error.message);
      // Don't throw - commission processing shouldn't break the main payment flow
    }
  }

  // Get affiliate data for current user
  app.get("/api/affiliate", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const affiliate = await storage.getAffiliateByUser(req.session.userId);
      if (!affiliate) {
        return res.json({ affiliate: null });
      }

      const referrals = await storage.getReferralsByAffiliate(affiliate.id);
      const commissions = await storage.getCommissionsByAffiliate(affiliate.id);
      const payouts = await storage.getPayoutsByAffiliate(affiliate.id);

      res.json({
        affiliate,
        mlmRates: MLM_COMMISSION_RATES,
        referrals,
        commissions,
        payouts
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Create affiliate account for current user
  app.post("/api/affiliate", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      // Check if user already has an affiliate account
      const existing = await storage.getAffiliateByUser(req.session.userId);
      if (existing) {
        return res.status(400).json({ message: "You already have an affiliate account" });
      }

      // Generate unique code
      let affiliateCode = generateAffiliateCode();
      let attempts = 0;
      while (await storage.getAffiliateByCode(affiliateCode) && attempts < 10) {
        affiliateCode = generateAffiliateCode();
        attempts++;
      }

      const affiliate = await storage.createAffiliate({
        userId: req.session.userId,
        affiliateCode,
        paypalEmail: req.body.paypalEmail || null
      });

      res.json({ affiliate });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Update affiliate code
  app.patch("/api/affiliate/code", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const affiliate = await storage.getAffiliateByUser(req.session.userId);
      if (!affiliate) {
        return res.status(404).json({ message: "No affiliate account found" });
      }

      const { affiliateCode } = req.body;
      if (!affiliateCode || affiliateCode.length < 3 || affiliateCode.length > 20) {
        return res.status(400).json({ message: "Affiliate code must be between 3 and 20 characters" });
      }

      // Check if code is already taken
      const existing = await storage.getAffiliateByCode(affiliateCode);
      if (existing && existing.id !== affiliate.id) {
        return res.status(400).json({ message: "This affiliate code is already taken" });
      }

      const updated = await storage.updateAffiliate(affiliate.id, { affiliateCode });
      res.json({ affiliate: updated });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Update PayPal email
  app.patch("/api/affiliate/paypal", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const affiliate = await storage.getAffiliateByUser(req.session.userId);
      if (!affiliate) {
        return res.status(404).json({ message: "No affiliate account found" });
      }

      const { paypalEmail } = req.body;
      if (!paypalEmail || !paypalEmail.includes('@')) {
        return res.status(400).json({ message: "Please provide a valid PayPal email" });
      }

      const updated = await storage.updateAffiliate(affiliate.id, { paypalEmail });
      res.json({ affiliate: updated });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Track referral (called when user registers with referral code)
  // SECURITY: Requires authentication and verifies userId matches session user
  app.post("/api/affiliate/track-referral", async (req, res) => {
    // Require authentication to prevent abuse
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const { referralCode, userId } = req.body;

      if (!referralCode || !userId) {
        return res.status(400).json({ message: "Missing referral code or user ID" });
      }

      // SECURITY: Verify the userId matches the authenticated session
      // This prevents attackers from setting referrals for other users
      if (userId !== req.session.userId) {
        console.warn(`[Affiliate Security] Attempted track-referral with mismatched userId. Session: ${req.session.userId}, Request: ${userId}`);
        return res.status(403).json({ message: "Cannot set referral for another user" });
      }

      // Find affiliate by code
      const affiliate = await storage.getAffiliateByCode(referralCode);
      if (!affiliate) {
        return res.status(404).json({ message: "Invalid referral code" });
      }

      // Check if user already has a referredByAffiliateId set
      const user = await storage.getUser(userId);
      if (user?.referredByAffiliateId) {
        return res.status(400).json({ message: "User already has a referral" });
      }

      // Don't allow self-referral
      if (affiliate.userId === userId) {
        return res.status(400).json({ message: "Cannot refer yourself" });
      }

      // Set the referredByAffiliateId on the user for MLM chain tracking
      await storage.updateUser(userId, { referredByAffiliateId: affiliate.id });

      // Increment the affiliate's total referrals count
      await storage.updateAffiliate(affiliate.id, {
        totalReferrals: affiliate.totalReferrals + 1
      });

      // Create level 1 referral record (direct referral)
      const referral = await storage.createReferral({
        affiliateId: affiliate.id,
        referredUserId: userId,
        level: 1,
        converted: false
      });

      console.log(`[Affiliate] Referral tracked: User ${userId} referred by affiliate ${affiliate.affiliateCode}`);
      res.json({ success: true, referral });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Request payout
  app.post("/api/affiliate/request-payout", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const affiliate = await storage.getAffiliateByUser(req.session.userId);
      if (!affiliate) {
        return res.status(404).json({ message: "No affiliate account found" });
      }

      if (!affiliate.paypalEmail) {
        return res.status(400).json({ message: "Please set up your PayPal email first" });
      }

      // Minimum payout of $25 (2500 cents)
      if (affiliate.pendingEarnings < 2500) {
        return res.status(400).json({ message: "Minimum payout is $25" });
      }

      // SECURITY: Check for existing pending payouts to prevent duplicate requests
      const existingPayouts = await storage.getPayoutsByAffiliate(affiliate.id);
      const hasPendingPayout = existingPayouts.some(p => p.status === 'pending');
      if (hasPendingPayout) {
        return res.status(400).json({ message: "You already have a pending payout request. Please wait for it to be processed." });
      }

      const payout = await storage.createAffiliatePayout({
        affiliateId: affiliate.id,
        amount: affiliate.pendingEarnings,
        paypalEmail: affiliate.paypalEmail,
        status: 'pending',
        requestedAt: new Date()
      });

      res.json({ payout });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Validate referral code (public endpoint for landing page)
  app.get("/api/affiliate/validate/:code", async (req, res) => {
    try {
      const affiliate = await storage.getAffiliateByCode(req.params.code);
      if (!affiliate) {
        return res.status(404).json({ valid: false });
      }
      res.json({ valid: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== ADMIN AFFILIATE ENDPOINTS =====

  // Get affiliate stats
  app.get("/api/admin/affiliate-stats", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const stats = await storage.getAffiliateStats();
      res.json(stats);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get all affiliates
  app.get("/api/admin/affiliates", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const affiliates = await storage.getAllAffiliates();
      res.json(affiliates);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get all payouts
  app.get("/api/admin/affiliate-payouts", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const payouts = await storage.getAllPayouts();
      res.json(payouts);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Process payout (mark as paid)
  app.post("/api/admin/process-payout", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { payoutId, paypalTransactionId, adminNote } = req.body;

      const payout = await storage.getAffiliatePayout(payoutId);
      if (!payout) {
        return res.status(404).json({ message: "Payout not found" });
      }

      if (payout.status === 'paid') {
        return res.status(400).json({ message: "Payout already processed" });
      }

      // Update payout status
      await storage.updateAffiliatePayout(payoutId, {
        status: 'paid',
        paypalTransactionId,
        adminNote,
        processedAt: new Date()
      });

      // Update affiliate earnings
      const affiliate = await storage.getAffiliate(payout.affiliateId);
      if (affiliate) {
        await storage.updateAffiliate(affiliate.id, {
          pendingEarnings: affiliate.pendingEarnings - payout.amount,
          paidEarnings: affiliate.paidEarnings + payout.amount
        });

        // Mark commissions as paid
        await storage.updateCommissionStatus(affiliate.id, 'paid');
      }

      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Reject payout
  app.post("/api/admin/reject-payout", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { payoutId, adminNote } = req.body;

      const payout = await storage.getAffiliatePayout(payoutId);
      if (!payout) {
        return res.status(404).json({ message: "Payout not found" });
      }

      if (payout.status !== 'pending') {
        return res.status(400).json({ message: "Can only reject pending payouts" });
      }

      await storage.updateAffiliatePayout(payoutId, {
        status: 'rejected',
        adminNote,
        processedAt: new Date()
      });

      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // =====================================================
  // Campaign Approval Workflow Endpoints
  // =====================================================

  // User submits campaign for approval (for virtual rented accounts)
  app.post("/api/campaigns/:id/submit-approval", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const { id } = req.params;
      const campaign = await storage.getCampaign(id);

      if (!campaign) {
        return res.status(404).json({ message: "Campaign not found" });
      }

      if (campaign.userId !== req.session.userId) {
        return res.status(403).json({ message: "Not authorized" });
      }

      if (campaign.accountSource !== 'virtual_rented') {
        return res.status(400).json({ message: "Only virtual rented account campaigns require approval" });
      }

      if (campaign.approvalStatus === 'pending') {
        return res.status(400).json({ message: "Campaign is already pending approval" });
      }

      const updatedCampaign = await storage.submitCampaignForApproval(id);
      console.log(`[Campaign Approval] Campaign ${id} submitted for approval by user ${req.session.userId}`);
      res.json(updatedCampaign);
    } catch (error: any) {
      console.error("[Campaign Approval] Error submitting campaign:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Get pending campaign approvals
  app.get("/api/admin/pending-campaign-approvals", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const pendingCampaigns = await storage.getPendingApprovalCampaigns();
      res.json(pendingCampaigns);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Approve a campaign and assign virtual account
  app.post("/api/admin/approve-campaign/:id", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      const { notes, virtualAccountId } = req.body;

      const campaign = await storage.getCampaign(id);
      if (!campaign) {
        return res.status(404).json({ message: "Campaign not found" });
      }

      if (campaign.approvalStatus !== 'pending') {
        return res.status(400).json({ message: "Campaign is not pending approval" });
      }

      // CHECK 1: Verify user's subscription status - don't approve if user is in grace period
      const campaignOwner = await storage.getUser(campaign.userId);
      if (campaignOwner?.gracePeriodStartedAt) {
        return res.status(400).json({
          message: "Cannot approve campaign - user is in grace period due to subscription issues. User must resolve payment first."
        });
      }

      // CHECK 2: Verify user has active subscription
      const { getSubscriptionContext } = await import('./middleware/subscription-middleware');
      const subContext = await getSubscriptionContext(campaign.userId);
      if (!subContext.isActive && !subContext.isAdmin) {
        return res.status(400).json({
          message: "Cannot approve campaign - user does not have an active subscription."
        });
      }

      // Get a functional virtual account from pool (use specified or get first available/assigned)
      // With many-to-one relationship, assigned accounts can be reused across multiple campaigns
      let accountToAssign;
      if (virtualAccountId) {
        accountToAssign = await storage.getVirtualAccount(virtualAccountId);
        if (!accountToAssign || (accountToAssign.status !== 'available' && accountToAssign.status !== 'assigned')) {
          return res.status(400).json({ message: "Specified virtual account is not available" });
        }
      } else {
        // First try available accounts, then assigned ones (can be reused)
        const allVirtualAccounts = await storage.getAllVirtualAccounts();
        const functionalAccounts = allVirtualAccounts.filter(
          acc => acc.status === 'available' || acc.status === 'assigned'
        );
        if (functionalAccounts.length === 0) {
          return res.status(400).json({ message: "No virtual accounts available in pool" });
        }
        // Prefer available accounts first, then assigned
        accountToAssign = functionalAccounts.find(acc => acc.status === 'available') || functionalAccounts[0];
      }

      // CHECK 3: Verify virtual account has capacity for this campaign
      const requiredUnits = campaign.frequency === 15 ? 4 : campaign.frequency === 30 ? 2 : 1;
      const capacityCheck = await storage.checkVirtualAccountCapacity(accountToAssign.id, requiredUnits);
      if (!capacityCheck.available) {
        return res.status(400).json({
          message: `Virtual account does not have enough capacity (${capacityCheck.usedUnits}/${capacityCheck.totalUnits} units used, need ${requiredUnits})`
        });
      }

      // Assign the virtual account to the campaign
      await storage.assignVirtualAccountToCampaign(accountToAssign.id, id, campaign.userId);

      // Update campaign with virtual account
      await storage.updateCampaign(id, {
        virtualAccountId: accountToAssign.id
      });

      // Determine if campaign can be auto-activated or needs page setup
      // For organization campaigns, check if the page admin link is verified
      let targetStatus: 'active' | 'paused' = 'active';
      let requiresPageSetup = false;

      if (campaign.reactActorType === 'organization' && campaign.reactAsPageId) {
        // Check if the virtual account has verified admin access to this page
        const adminLink = await storage.getPageAdminLinkByPageAndAccount(
          campaign.reactAsPageId,
          undefined, // no ownedLinkedinAccountId
          accountToAssign.id // virtualAccountId
        );

        if (!adminLink || !adminLink.adminVerified) {
          // Page setup required - set status to paused, UI will show 'Page Setup Required'
          targetStatus = 'paused';
          requiresPageSetup = true;
          console.log(`[Campaign Approval] Campaign ${id} approved but requires page setup (admin link not verified)`);

          // Ensure page admin link exists (if not, create it)
          if (!adminLink) {
            await storage.createPageAdminLink({
              pageId: campaign.reactAsPageId,
              virtualAccountId: accountToAssign.id,
              isVirtual: true,
              adminVerified: false,
            });
            console.log(`[Campaign Approval] Created pending page admin link for page ${campaign.reactAsPageId}`);
          }
        }
      }

      const updatedCampaign = await storage.approveCampaign(id, req.session.userId, notes, targetStatus);

      // Recalculate virtual account usage if campaign is now active
      if (targetStatus === 'active') {
        await storage.recalcVirtualAccountUsage(accountToAssign.id);
        console.log(`[Campaign Approval] Recalculated usage for virtual account ${accountToAssign.id}`);
      }

      console.log(`[Campaign Approval] Campaign ${id} approved by admin ${req.session.userId}, assigned virtual account ${accountToAssign.id}, status: ${targetStatus}`);

      // Notify user of campaign approval
      try {
        if (campaignOwner?.email) {
          const { sendCampaignApprovedEmail } = await import('./services/email');
          await sendCampaignApprovedEmail(
            campaignOwner.email,
            campaignOwner.username || 'there',
            campaign.name
          );
        }
      } catch (emailError) {
        console.error('[Campaign Approved Email Error]', emailError);
      }

      res.json({
        ...updatedCampaign,
        requiresPageSetup,
        message: requiresPageSetup
          ? 'Campaign approved! Page admin verification is required before the campaign can be activated.'
          : 'Campaign approved and activated successfully.'
      });
    } catch (error: any) {
      console.error("[Campaign Approval] Error approving campaign:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Reject a campaign
  app.post("/api/admin/reject-campaign/:id", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      const { notes } = req.body;

      const campaign = await storage.getCampaign(id);
      if (!campaign) {
        return res.status(404).json({ message: "Campaign not found" });
      }

      if (campaign.approvalStatus !== 'pending') {
        return res.status(400).json({ message: "Campaign is not pending approval" });
      }

      const updatedCampaign = await storage.rejectCampaign(id, req.session.userId, notes);

      // Notify user of campaign rejection
      try {
        const campaignOwner = await storage.getUser(campaign.userId);
        if (campaignOwner?.email) {
          const { sendCampaignRejectedEmail } = await import('./services/email');
          await sendCampaignRejectedEmail(
            campaignOwner.email,
            campaignOwner.username || 'there',
            campaign.name,
            notes
          );
        }
      } catch (emailError) {
        console.error('[Campaign Rejected Email Error]', emailError);
      }

      console.log(`[Campaign Approval] Campaign ${id} rejected by admin ${req.session.userId}`);
      res.json(updatedCampaign);
    } catch (error: any) {
      console.error("[Campaign Approval] Error rejecting campaign:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // =====================================================
  // Virtual Account Pool Management Endpoints (Admin)
  // =====================================================

  // Admin: Get all virtual accounts in pool
  app.get("/api/admin/virtual-accounts", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const accounts = await storage.getAllVirtualAccounts();
      res.json(accounts);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Expose safe environment config to frontend
  app.get("/api/config", (_req, res) => {
    res.json({
      stripePublicKey: EnvConfig.stripe.publicKey,
      paypalClientId: EnvConfig.paypal.clientId,
      isLive: EnvConfig.isLive
    });
  });

  // Admin: Add new virtual account to pool
  app.post("/api/admin/virtual-accounts", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { unipileAccountId, displayName, profileUrl, personUrn, notes } = req.body;

      if (!unipileAccountId || !displayName) {
        return res.status(400).json({ message: "Unipile account ID and display name are required" });
      }

      const account = await storage.createVirtualAccount({
        unipileAccountId,
        displayName,
        profileUrl: profileUrl || null,
        personUrn: personUrn || null,
        notes: notes || null,
        status: 'available'
      });

      // SECURITY: Log admin action
      await storage.createAuditLog({
        userId: req.session.userId,
        action: 'CREATE_VIRTUAL_ACCOUNT',
        resourceType: 'virtual_account',
        resourceId: account.id,
        granted: true,
        responseStatus: 200,
        metadata: { unipileAccountId, displayName }
      }).catch(err => console.error('[Audit] Failed to log virtual account creation', err));

      console.log(`[Virtual Accounts] Added new virtual account ${account.id} by admin ${req.session.userId}`);
      res.json(account);
    } catch (error: any) {
      console.error("[Virtual Accounts] Error adding account:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Add virtual account from existing Unipile account ID
  // This fetches account details from Unipile API and adds to the pool
  app.post("/api/admin/virtual-accounts/from-external", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }
      // Expect Unipile account ID in request body
      const { unipileAccountId, notes } = req.body;

      if (!unipileAccountId) {
        return res.status(400).json({ message: "unipileAccountId is required" });
      }

      // Fetch account details from Unipile API
      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (!unipileApiKey || !unipileDsn) {
        return res.status(500).json({ message: "Unipile API not configured" });
      }

      if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      const response = await fetch(`${unipileDsn}/api/v1/accounts/${unipileAccountId}`, {
        headers: { "X-API-KEY": unipileApiKey }
      });

      if (!response.ok) {
        if (response.status === 404) return res.status(404).json({ message: "Unipile account not found" });
        return res.status(response.status).json({ message: `Failed to fetch from Unipile: ${response.statusText}` });
      }

      const accountData = await response.json();

      // Extract display name
      const displayName = accountData.name ||
        accountData.display_name ||
        accountData.connection_params?.im?.firstName + ' ' + accountData.connection_params?.im?.lastName ||
        'Unknown Account';

      // Extract profile URL
      const profileUrl = accountData.profile_url ||
        accountData.profileUrl ||
        (accountData.connection_params?.im?.publicIdentifier
          ? `https://linkedin.com/in/${accountData.connection_params.im.publicIdentifier}`
          : null);

      // Extract person URN from various possible locations
      let personUrn: string | null = null;
      if (accountData.connection_params?.im?.id) {
        personUrn = accountData.connection_params.im.id;
      } else if (accountData.identifiers?.linkedin_member_urn) {
        personUrn = accountData.identifiers.linkedin_member_urn;
      } else if (accountData.provider_id) {
        personUrn = accountData.provider_id;
      } else if (accountData.public_identifier) {
        personUrn = accountData.public_identifier;
      } else if (accountData.connection_params?.im?.publicIdentifier) {
        personUrn = accountData.connection_params.im.publicIdentifier;
      }

      // Extract headline if available
      const headline = accountData.connection_params?.im?.headline || null;

      // Create virtual account
      const account = await storage.createVirtualAccount({
        unipileAccountId,
        displayName: displayName.trim(),
        profileUrl: profileUrl || null,
        personUrn: personUrn || null,
        notes: notes || `Added by admin ${user.username || user.email} via Unipile import${headline ? ` - ${headline}` : ''}`,
        status: 'available'
      });

      console.log(`[Virtual Accounts] Î“Â£Ã  Added virtual account ${account.id} from Unipile by admin ${req.session.userId}`);
      res.json({
        ...account,
        message: "Virtual account successfully added from Unipile"
      });
    } catch (error: any) {
      console.error("[Virtual Accounts] Error adding account from Unipile:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Preview Unipile account details before adding
  app.get("/api/admin/virtual-accounts/preview-external/:unipileAccountId", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { unipileAccountId } = req.params;

      if (!unipileAccountId) {
        return res.status(400).json({ message: "Unipile account ID is required" });
      }

      // Check if account already exists
      const existingVirtual = await storage.getVirtualAccountByUnipileId(unipileAccountId);
      const existingLinked = await storage.getOwnedLinkedinAccountByUnipileId(unipileAccountId);

      // Fetch account details from Unipile API
      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (!unipileApiKey || !unipileDsn) {
        return res.status(500).json({ message: "Unipile API not configured" });
      }

      if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      const response = await fetch(`${unipileDsn}/api/v1/accounts/${unipileAccountId}`, {
        headers: {
          "X-API-KEY": unipileApiKey,
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          return res.status(404).json({ message: "Unipile account not found" });
        }
        return res.status(response.status).json({
          message: `Failed to fetch from Unipile: ${response.statusText}`
        });
      }

      const accountData = await response.json();

      // Extract preview data
      const displayName = accountData.name ||
        accountData.display_name ||
        (accountData.connection_params?.im?.firstName && accountData.connection_params?.im?.lastName
          ? `${accountData.connection_params.im.firstName} ${accountData.connection_params.im.lastName}`
          : 'Unknown Account');

      const profileUrl = accountData.profile_url ||
        accountData.profileUrl ||
        (accountData.connection_params?.im?.publicIdentifier
          ? `https://linkedin.com/in/${accountData.connection_params.im.publicIdentifier}`
          : null);

      let personUrn: string | null = null;
      if (accountData.connection_params?.im?.id) {
        personUrn = accountData.connection_params.im.id;
      } else if (accountData.identifiers?.linkedin_member_urn) {
        personUrn = accountData.identifiers.linkedin_member_urn;
      } else if (accountData.provider_id) {
        personUrn = accountData.provider_id;
      }

      const headline = accountData.connection_params?.im?.headline || null;

      res.json({
        unipileAccountId,
        type: accountData.type,
        displayName: displayName.trim(),
        profileUrl,
        personUrn,
        headline,
        isLinkedIn: accountData.type === "LINKEDIN",
        alreadyInPool: !!existingVirtual,
        alreadyLinkedToUser: !!existingLinked,
        canAdd: accountData.type === "LINKEDIN" && !existingVirtual && !existingLinked
      });
    } catch (error: any) {
      console.error("[Virtual Accounts] Error previewing Unipile account:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Get pages pending moderation
  app.get("/api/admin/linkedin-pages/pending", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const pages = await storage.getPendingModerationPages();
      res.json(pages);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Approve page moderation
  app.post("/api/admin/linkedin-pages/:id/approve", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      await storage.approveLinkedinPageModeration(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Reject page moderation
  app.post("/api/admin/linkedin-pages/:id/reject", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      await storage.rejectLinkedinPageModeration(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Update virtual account
  app.patch("/api/admin/virtual-accounts/:id", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      const updates = req.body;

      const account = await storage.updateVirtualAccount(id, updates);
      if (!account) {
        return res.status(404).json({ message: "Virtual account not found" });
      }

      res.json(account);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Get all pending rented account requests with user/campaign data
  app.get("/api/admin/rented-account-requests", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const requests = await storage.getAllPendingRentedAccountRequests();
      res.json(requests);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Approve rented account request
  app.post("/api/admin/rented-account-requests/:id/approve", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      let { accountId } = req.body;

      // CHECK 1: Get request details and verify user is not in grace period
      const request = await storage.getRentedAccountRequest(id);
      if (!request) {
        return res.status(404).json({ message: "Request not found" });
      }

      const requestOwner = await storage.getUser(request.userId);
      if (requestOwner?.gracePeriodStartedAt) {
        return res.status(400).json({
          message: "Cannot approve request - user is in grace period due to subscription issues."
        });
      }

      // If no accountId provided, check if the associated campaign already has a virtualAccountId
      if (!accountId) {
        if (request?.campaignId) {
          const campaign = await storage.getCampaign(request.campaignId);
          if (campaign?.virtualAccountId) {
            // Use the campaign's existing virtual account
            accountId = campaign.virtualAccountId;
            console.log(`[Admin Approve] Using campaign's existing virtualAccountId: ${accountId}`);
          }
        }
      }

      if (!accountId) {
        return res.status(400).json({ message: "Virtual account ID is required - campaign has no assigned account" });
      }

      const result = await storage.approveRentedAccountRequest(id, req.session.userId, accountId);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Reject rented account request
  app.post("/api/admin/rented-account-requests/:id/reject", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;
      const { reason } = req.body;

      // Get request details before rejection to update the campaign
      const requestDetails = await storage.getRentedAccountRequest(id);

      const request = await storage.rejectRentedAccountRequest(id, req.session.userId, reason);

      // CRITICAL: Also update the associated campaign status to rejected
      if (requestDetails?.campaignId) {
        await storage.updateCampaign(requestDetails.campaignId, {
          status: 'rejected',
          approvalStatus: 'rejected',
          approvalNotes: reason || 'Virtual account request rejected by admin',
        });
        console.log(`[Admin] Updated campaign ${requestDetails.campaignId} status to rejected`);
      }

      res.json(request);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Delete virtual account from pool
  app.delete("/api/admin/virtual-accounts/:id", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;

      const account = await storage.getVirtualAccount(id);
      if (!account) {
        return res.status(404).json({ message: "Virtual account not found" });
      }

      if (account.status === 'assigned') {
        return res.status(400).json({ message: "Cannot delete assigned account. Release it first." });
      }

      await storage.deleteVirtualAccount(id);

      // SECURITY: Log admin action
      await storage.createAuditLog({
        userId: req.session.userId,
        action: 'DELETE_VIRTUAL_ACCOUNT',
        resourceType: 'virtual_account',
        resourceId: id,
        granted: true,
        responseStatus: 200,
        metadata: { unipileAccountId: account.unipileAccountId, displayName: account.displayName }
      }).catch(err => console.error('[Audit] Failed to log virtual account deletion', err));

      console.log(`[Virtual Accounts] Deleted virtual account ${id} by admin ${req.session.userId}`);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Release virtual account back to pool (simple release)
  app.post("/api/admin/virtual-accounts/:id/release", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;

      const account = await storage.getVirtualAccount(id);
      if (!account) {
        return res.status(404).json({ message: "Virtual account not found" });
      }

      // Clear ALL campaign references (many-to-one: one virtual account can serve multiple campaigns)
      const campaignsUsingAccount = await storage.getCampaignsByVirtualAccountId(id);
      for (const campaign of campaignsUsingAccount) {
        // FIX: Don't reset approvalStatus to 'pending' - this causes campaigns to show as "under moderation"
        // Instead, set to 'rejected' to indicate the account was revoked, or keep existing status
        // The campaign will need to be re-approved for a new virtual account
        await storage.updateCampaign(campaign.id, {
          virtualAccountId: null,
          status: 'paused',
          approvalStatus: campaign.approvalStatus === 'pending' ? 'rejected' : campaign.approvalStatus
        });
        console.log(`[Virtual Accounts] âš ï¸ Cleared virtual account reference from campaign ${campaign.id}, kept approvalStatus: ${campaign.approvalStatus}`);
      }

      const releasedAccount = await storage.releaseVirtualAccount(id);
      console.log(`[Virtual Accounts] Released virtual account ${id} by admin ${req.session.userId}, cleared ${campaignsUsingAccount.length} campaign(s)`);
      res.json(releasedAccount);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Fully unassign virtual account from user (with detailed info)
  // This endpoint returns current assignment info and removes all connections
  app.post("/api/admin/virtual-accounts/:id/unassign", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const adminUser = await storage.getUser(req.session.userId);
      if (!adminUser?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      const { id } = req.params;

      const account = await storage.getVirtualAccount(id);
      if (!account) {
        return res.status(404).json({ message: "Virtual account not found" });
      }

      // Get ALL campaigns using this virtual account (many-to-one relationship)
      const campaignsUsingAccount = await storage.getCampaignsByVirtualAccountId(id);

      // Gather current assignment info before unassigning
      let assignmentInfo: any = {
        virtualAccountId: id,
        virtualAccountName: account.displayName,
        wasAssigned: account.status === 'assigned',
        previousUserId: account.assignedUserId,
        campaignCount: campaignsUsingAccount.length,
        previousCampaigns: [] as any[],
      };

      // Get user info if assigned
      if (account.assignedUserId) {
        const assignedUser = await storage.getUser(account.assignedUserId);
        assignmentInfo.previousUser = assignedUser ? {
          id: assignedUser.id,
          username: assignedUser.username,
          email: assignedUser.email
        } : null;
      }

      // Process ALL campaigns using this virtual account
      for (const campaign of campaignsUsingAccount) {
        const campaignInfo: any = {
          id: campaign.id,
          name: campaign.name,
          status: campaign.status,
          feedId: campaign.feedId
        };

        // Get connected page info
        if (campaign.reactAsPageId) {
          const page = await storage.getLinkedinPage(campaign.reactAsPageId);
          campaignInfo.page = page ? {
            id: page.id,
            name: page.pageName,
            pageUrl: page.pageUrl
          } : null;
        }

        assignmentInfo.previousCampaigns.push(campaignInfo);

        // Pause the campaign and clear virtual account reference
        await storage.updateCampaign(campaign.id, {
          virtualAccountId: null,
          status: 'paused',
          approvalStatus: null
        });
        console.log(`[Virtual Accounts] Cleared virtual account reference from campaign ${campaign.id}`);
      }

      // Delete associated LinkedIn account record (the rented account entry in user's accounts)
      if (account.assignedUserId) {
        const userAccounts = await storage.getAllownedLinkedinAccountsByUser(account.assignedUserId);
        const rentedAccount = userAccounts.find(a =>
          a.accountType === 'rented' && a.unipileAccountId === account.unipileAccountId
        );
        if (rentedAccount) {
          await storage.deleteOwnedLinkedinAccount(rentedAccount.id);
          assignmentInfo.deletedownedLinkedinAccountId = rentedAccount.id;
        }
      }

      // Release the virtual account back to pool
      const releasedAccount = await storage.releaseVirtualAccount(id);

      console.log(`[Virtual Accounts] Fully unassigned virtual account ${id} from user ${account.assignedUserId} by admin ${req.session.userId}`);

      res.json({
        success: true,
        message: 'Virtual account unassigned from user and returned to pool',
        assignmentInfo,
        account: releasedAccount
      });
    } catch (error: any) {
      console.error('[Virtual Accounts] Unassign error:', error);
      res.status(500).json({ message: error.message });
    }
  });


  // LinkedIn Search Parameters Proxy
  app.get("/api/linkedin/search/parameters", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const { limit, keywords, service, type } = req.query;
      let { account_id } = req.query;

      if (!type) {
        return res.status(400).json({ message: "type is required" });
      }

      // Always use pool accounts for API calls to preserve user account rate limits
      let resolvedAccountId: string | undefined;

      // Use a virtual account from the pool
      const virtualAccounts = await storage.getAllVirtualAccounts();
      const availableAccount = virtualAccounts.find(
        (a: { status: string; unipileAccountId?: string }) =>
          (a.status === "available" || a.status === "assigned") && a.unipileAccountId
      );

      if (availableAccount?.unipileAccountId) {
        resolvedAccountId = availableAccount.unipileAccountId;
        console.log(`[LinkedIn Search Params] Using pool account: ${resolvedAccountId}`);
      } else {
        return res.status(400).json({ message: "No LinkedIn account available for search. Please wait for admin to configure pool accounts." });
      }

      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (!unipileApiKey || !unipileDsn) {
        return res.status(500).json({ message: "Unipile API configuration missing" });
      }

      if (unipileDsn && !unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
        unipileDsn = `https://${unipileDsn}`;
      }

      const url = new URL(`${unipileDsn}/api/v1/linkedin/search/parameters`);
      if (limit) url.searchParams.append("limit", limit.toString());
      if (keywords) url.searchParams.append("keywords", keywords.toString());
      if (service) url.searchParams.append("service", service.toString());
      url.searchParams.append("type", type.toString());
      url.searchParams.append("account_id", resolvedAccountId!);

      console.log(`[LinkedIn Search Params] Proxying request to Unipile for type: ${type}`);

      const response = await fetch(url.toString(), {
        headers: { "X-API-KEY": unipileApiKey },
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[LinkedIn Search Params] Unipile API error: ${response.status} - ${errorText}`);
        return res.status(response.status).json({
          message: `Unipile API returned ${response.status}`,
          detail: errorText,
        });
      }

      const data = await response.json();
      res.json(data);
    } catch (error: any) {
      console.error("[LinkedIn Search Params] Proxy Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin initial setup endpoint - promote user to admin via email and secret key
  app.post("/api/admin/promote", async (req, res) => {
    const { email, secretKey } = req.body;

    if (!email || !secretKey) {
      return res.status(400).json({ message: "Email and secretKey are required" });
    }

    // Verify secret key
    if (secretKey !== EnvConfig.adminSecretKey) {
      return res.status(403).json({ message: "Invalid secret key" });
    }

    try {
      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      await storage.updateUserAdmin(user.id, true);

      console.log(`[Admin] User ${email} promoted to admin via secret key`);
      res.json({ success: true, message: `User ${email} promoted to admin successfully` });
    } catch (error: any) {
      console.error("[Admin Promotion] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Cleanup corrupted campaign data (both ownedLinkedinAccountId and virtualAccountId set)
  app.post("/api/admin/cleanup-corrupted-campaigns", async (req, res) => {
    // Verify admin authentication
    if (!req.session.userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user?.isAdmin) {
        return res.status(403).json({ message: "Forbidden: Admin access required" });
      }

      // Import campaigns table and drizzle-orm functions
      const { campaigns } = require("@shared/schema");
      const { and, isNotNull, eq } = require("drizzle-orm");
      
      // Step 1: Identify corrupted campaigns
      const { db } = require("./db");
      
      const corrupted = await db.select({
        id: campaigns.id,
        name: campaigns.name,
        accountSource: campaigns.accountSource,
        ownedLinkedinAccountId: campaigns.ownedLinkedinAccountId,
        virtualAccountId: campaigns.virtualAccountId,
      })
      .from(campaigns)
      .where(and(
        isNotNull(campaigns.ownedLinkedinAccountId),
        isNotNull(campaigns.virtualAccountId)
      ));

      if (corrupted.length === 0) {
        return res.json({ 
          success: true, 
          message: "No corrupted campaigns found",
          cleaned: 0 
        });
      }

      console.log(`[Admin Cleanup] Found ${corrupted.length} corrupted campaign(s):`, 
        corrupted.map((c: any) => ({ id: c.id, name: c.name, accountSource: c.accountSource })));

      // Step 2: Clean up corrupted campaigns
      let cleaned = 0;
      for (const campaign of corrupted) {
        if (campaign.accountSource === 'virtual_rented') {
          // For virtual_rented campaigns, clear ownedLinkedinAccountId
          await db.update(campaigns)
            .set({ ownedLinkedinAccountId: null })
            .where(eq(campaigns.id, campaign.id));
          console.log(`[Admin Cleanup] Cleared ownedLinkedinAccountId for campaign ${campaign.name} (${campaign.id})`);
        } else {
          // For owned campaigns, clear virtualAccountId
          await db.update(campaigns)
            .set({ virtualAccountId: null })
            .where(eq(campaigns.id, campaign.id));
          console.log(`[Admin Cleanup] Cleared virtualAccountId for campaign ${campaign.name} (${campaign.id})`);
        }
        cleaned++;
      }

      res.json({
        success: true,
        message: `Cleaned up ${cleaned} corrupted campaign(s)`,
        cleaned,
        campaigns: corrupted.map((c: any) => ({ id: c.id, name: c.name, accountSource: c.accountSource }))
      });
    } catch (error: any) {
      console.error("[Admin Cleanup] Error:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Register admin routes from modular files
  registerAdminRoutes(app);

  const httpServer = createServer(app);

  return httpServer;
}


