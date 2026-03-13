import { storage, getUnipileDsn } from "../repositories/storage";


// Work Processor imports
import {
  processCampaignWork,
  processCampaignBatch,
} from "./work-processor.service";

// LinkedIn Actions imports (avoids circular dependency)
import {
  fetchLinkedInFeed,
  reactToPost,
  shouldProcessPost,
  getCampaignAccount,
  type CampaignAccountResult,
} from "./linkedin.service";

// Utils imports
import {
  type LinkedInPost,
  type ClassicSearchPayload,
  normalizeLinkedInUrl,
  validateLinkedInUrl,
} from "../lib/linkedin-utils";


// Re-export for backward compatibility
export {
  fetchLinkedInFeed,
  reactToPost,
  shouldProcessPost,
  getCampaignAccount,
  normalizeLinkedInUrl,
  validateLinkedInUrl,
  type CampaignAccountResult,
  type LinkedInPost,
  type ClassicSearchPayload,
};

/**
 * Sends a webhook notification for a successful reaction
 * Non-blocking - errors are logged but don't affect the main flow
 */
async function sendWebhookNotification(
  campaignId: string,
  campaignName: string,
  accountName: string,
  reactionType: string,
  post: LinkedInPost
): Promise<void> {
  try {
    const webhook = await storage.getWebhookForCampaign(campaignId);
    if (!webhook?.url) return;

    const payload = {
      timestamp: new Date().toISOString(),
      account: accountName,
      campaign: campaignName,
      campaignId: campaignId,
      reactionType: reactionType,
      postUrl: post.url,
      postId: post.id,
      postContent: post.text?.substring(0, 500) || '',
      authorName: post.author?.name || 'Unknown',
      authorProfileUrl: post.author?.memberUrn
        ? `https://www.linkedin.com/in/${post.author.publicIdentifier || post.author.memberUrn}`
        : undefined,
      authorHeadline: post.author?.headline,
      authorLocation: post.author?.location,
      authorIndustry: post.author?.industry,
      authorFollowers: post.author?.followersCount,
      isCompanyPost: post.author?.isCompany || false,
    };

    const response = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'WarmLike-Webhook/1.0',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000), // 10 second timeout
    });

    if (!response.ok) {
      console.warn(`[Webhook] Failed to send notification for campaign ${campaignId}: HTTP ${response.status}`);
    } else {
      console.log(`[Webhook] Notification sent for campaign ${campaignName} to ${webhook.url}`);
    }
  } catch (error: any) {
    // Non-blocking - just log the error
    console.warn(`[Webhook] Error sending notification for campaign ${campaignId}:`, error.message);
  }
}

/**

/**
 * Process a single campaign in isolation.
 * This ensures that if one campaign fails, it doesn't affect others.
 */


/**
 * Slot-based campaign processing
 * 
 * This function:
 * 1. Gets active campaigns ready to run (nextRunAt <= now)
 * 2. Tries to acquire a slot for each campaign
 * 3. If slot acquired, dispatches work to the work processor
 * 4. If no slot available, re-queues for next cycle
 */
export async function processCampaigns() {
  try {
    const campaigns = await storage.getActiveCampaigns();
    const now = new Date();
    const STALE_LOCK_THRESHOLD = 15 * 60 * 1000; // 15 minutes

    // Categorize campaigns
    const readyCampaigns: typeof campaigns = [];
    const futureCampaigns: typeof campaigns = [];
    const processingCampaigns: typeof campaigns = [];

    for (const campaign of campaigns) {
      if (campaign.isProcessing) {
        // Check if lock is stale (processing for more than 15 minutes)
        const isStale = campaign.lastRunAt && (now.getTime() - campaign.lastRunAt.getTime() > STALE_LOCK_THRESHOLD);
        if (isStale) {
          console.log(`[Scheduler] Detected stale lock for campaign ${campaign.id}, releasing...`);
          await storage.unlockCampaign(campaign.id);
          if (campaign.nextRunAt && campaign.nextRunAt <= now) {
            readyCampaigns.push({ ...campaign, isProcessing: false });
          } else if (!campaign.nextRunAt) {
            readyCampaigns.push({ ...campaign, isProcessing: false });
          } else {
            futureCampaigns.push({ ...campaign, isProcessing: false });
          }
        } else {
          processingCampaigns.push(campaign);
        }
        continue;
      }
      if (campaign.nextRunAt && campaign.nextRunAt > now) {
        futureCampaigns.push(campaign);
        continue;
      }
      readyCampaigns.push(campaign);
    }

    // Concurrency limit - process up to 10 campaigns at once
    const CONCURRENCY_LIMIT = 10;
    const activePromises: Promise<any>[] = [];

    for (const campaign of readyCampaigns) {
      // STAGGER DELAY: Small random delay between campaign starts
      await new Promise(resolve => setTimeout(resolve, Math.floor(Math.random() * 400) + 100));

      const p = processCampaignWork(campaign).then(async (result) => {
        const idx = activePromises.indexOf(p);
        if (idx !== -1) activePromises.splice(idx, 1);
      });

      activePromises.push(p);

      if (activePromises.length >= CONCURRENCY_LIMIT) {
        await Promise.race(activePromises);
      }
    }

    await Promise.all(activePromises);

  } catch (error) {
    console.error("[Scheduler] Error in campaign processing:", error);
  }
}



/**
 * Syncs page statistics (followers, visitors) from LinkedIn via Unipile
 */
export async function syncPageStats() {
  console.log("[Scheduler] Syncing LinkedIn page statistics...");

  try {
    const pages = await storage.getAllLinkedinPages();
    for (const page of pages) {
      // Use pageAdminLinks to find a verified admin account for this page
      const { account: adminAccount, virtualAccount } = await storage.getVerifiedAdminAccountForPage(page.id);

      // Get the unipileAccountId from either owned or virtual account
      const unipileAccountId = adminAccount?.unipileAccountId || virtualAccount?.unipileAccountId;
      const adminDisplayName = adminAccount?.displayName || virtualAccount?.displayName || 'Unknown';

      if (!unipileAccountId) continue;

      // Fetch organization details from Unipile
      try {
        const unipileApiKey = process.env.UNIPILE_API_KEY;
        const unipileDsn = getUnipileDsn();

        if (!unipileDsn) {
          console.warn(`[Scheduler] UNIPILE_DSN not configured, skipping page sync`);
          return;
        }

        console.log(`[Scheduler] Fetching stats for page: ${page.pageName} (${page.pageUrn}) using admin ${adminDisplayName}`);

        // Extract company ID from URN (handles organization, company, fsd_company formats)
        const companyIdMatch = page.pageUrn?.match(/urn:li:(?:organization|company|fsd_company):(\d+)/);
        if (!companyIdMatch) {
          console.warn(`[Scheduler] Could not extract company ID from URN: ${page.pageUrn}`);
          continue;
        }
        const companyId = companyIdMatch[1];

        let followersCount = 0;
        let statsFound = false;

        // Method 1: Try company profile endpoint first
        try {
          const response = await fetch(`${unipileDsn}/api/v1/linkedin/company/${companyId}?account_id=${unipileAccountId}`, {
            headers: { "X-API-KEY": unipileApiKey! }
          });

          if (response.ok) {
            const data: any = await response.json();
            if (data.followers_count && data.followers_count > 0) {
              followersCount = data.followers_count;
              statsFound = true;
              console.log(`[Scheduler] Company profile endpoint returned followers: ${followersCount}`);
            }
          }
        } catch (err) {
          console.warn(`[Scheduler] Company profile endpoint failed for ${page.pageName}`);
        }

        // Method 2: Fallback to classic API search if stats not found
        if (!statsFound) {
          console.log(`[Scheduler] Trying classic API search for company stats...`);
          try {
            const searchResponse = await fetch(`${unipileDsn}/api/v1/linkedin/search?account_id=${unipileAccountId}`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-API-KEY": unipileApiKey!
              },
              body: JSON.stringify({
                api: "classic",
                category: "companies",
                keywords: page.pageName
              })
            });

            if (searchResponse.ok) {
              const searchData: any = await searchResponse.json();
              const items = searchData.items || [];

              // Find matching company by ID
              const matchingCompany = items.find((item: any) =>
                item.id === companyId ||
                item.profile_url?.includes(`/company/${page.pageUrl?.split('/').pop()}/`)
              );

              if (matchingCompany && matchingCompany.followers_count) {
                followersCount = matchingCompany.followers_count;
                statsFound = true;
                console.log(`[Scheduler] Classic API search returned followers: ${followersCount}`);
              }
            }
          } catch (err) {
            console.warn(`[Scheduler] Classic API search failed for ${page.pageName}`);
          }
        }

        // Update this page and all other pages with the same URN (handles duplicates)
        // This ensures all pages representing the same company have consistent stats
        await storage.updateLinkedinPage(page.id, {
          followersCount: followersCount,
          visitorsCount: 0 // Visitors count requires special API access
        });

        // Also update any other pages with the same URN
        const allPages = await storage.getAllLinkedinPages();
        for (const otherPage of allPages) {
          if (otherPage.id !== page.id && otherPage.pageUrn === page.pageUrn) {
            await storage.updateLinkedinPage(otherPage.id, {
              followersCount: followersCount,
              visitorsCount: 0
            });
            console.log(`[Scheduler] Also updated duplicate page ${otherPage.id} with same URN`);
          }
        }

        console.log(`[Scheduler] Updated stats for page: ${page.pageName} - Followers: ${followersCount}`);
      } catch (err) {
        console.error(`[Scheduler] Error syncing page ${page.id}:`, err);
      }
    }
  } catch (error) {
    console.error("[Scheduler] Error in syncPageStats:", error);
  }
}

/**
 * Syncs inbound messages and tracks new leads
 */
export async function syncLeadTracking() {
  console.log("[Scheduler] Syncing inbound messages for lead tracking...");

  try {
    const accounts = await storage.getAllownedLinkedinAccounts();
    for (const account of accounts) {
      if (!account.unipileAccountId || account.status !== 'active') continue;

      try {
        const unipileApiKey = process.env.UNIPILE_API_KEY;
        const unipileDsn = getUnipileDsn();

        if (!unipileDsn) {
          console.warn(`[Scheduler] UNIPILE_DSN not configured, skipping lead sync`);
          return;
        }

        // Fetch recent messages: GET /api/v1/messages?account_id={account_id}&limit=50
        const response = await fetch(`${unipileDsn}/api/v1/messages?account_id=${account.unipileAccountId}&limit=50`, {
          headers: { "X-API-KEY": unipileApiKey! }
        });

        if (response.ok) {
          const data: any = await response.json();
          const messages = data.items || [];

          for (const msg of messages) {
            // Only process incoming messages (not sent by us)
            // msg.sender_id is the URN of the sender
            if (msg.sender_id === account.personUrn) continue;

            // Check if this is a first-time message from this sender for this user
            const existingLead = await storage.getLeadBySenderUrn(account.userId, msg.sender_id);
            if (!existingLead) {
              await storage.createLead({
                userId: account.userId,
                linkedinAccountId: account.id,
                senderUrn: msg.sender_id,
                senderName: msg.sender_name || "LinkedIn User",
                firstMessageText: msg.text || ""
              });
              console.log(`[Scheduler] New lead tracked for user ${account.userId}: ${msg.sender_id}`);
            }
          }
        }
      } catch (err) {
        console.error(`[Scheduler] Error syncing messages for account ${account.id}:`, err);
      }
    }
  } catch (error) {
    console.error("[Scheduler] Error in syncLeadTracking:", error);
  }
}

/**
 * Syncs inbound connection requests and auto-accepts based on keywords
 */
export async function syncInboundInvitations() {
  console.log("[Scheduler] Syncing inbound invitations for auto-filtering...");

  try {
    const accounts = await storage.getAllownedLinkedinAccounts();
    const unipileApiKey = process.env.UNIPILE_API_KEY;
    const unipileDsn = getUnipileDsn();

    if (!unipileDsn || !unipileApiKey) {
      console.warn(`[Scheduler] Unipile configuration missing, skipping invitation sync`);
      return;
    }

    for (const account of accounts) {
      if (!account.unipileAccountId || account.status !== 'active' || !account.inboundFilteringEnabled) continue;

      try {
        // Fetch pending invitations (received): GET /api/v1/linkedin/invitations?account_id={account_id}&role=RECEIVER&status=PENDING
        const response = await fetch(
          `${unipileDsn}/api/v1/linkedin/invitations?account_id=${account.unipileAccountId}&role=RECEIVER`,
          { headers: { "X-API-KEY": unipileApiKey } }
        );

        if (response.ok) {
          const data: any = await response.json();
          const invitations = data.items || [];
          const keywords = account.inboundFilteringKeywords || [];

          if (keywords.length === 0) continue;

          for (const inv of invitations) {
            // Only process PENDING invitations from others
            if (inv.status !== 'PENDING') continue;

            const inviterName = inv.inviter_name || "";
            const inviterHeadline = inv.inviter_headline || "";
            const message = inv.message || "";

            // Check if any keyword matches name, headline, or message
            const hasMatch = keywords.some(kw => {
              const lowerKw = kw.toLowerCase();
              return inviterName.toLowerCase().includes(lowerKw) ||
                inviterHeadline.toLowerCase().includes(lowerKw) ||
                message.toLowerCase().includes(lowerKw);
            });

            if (hasMatch) {
              console.log(`[Scheduler] Auto-accepting invitation from ${inviterName} for account ${account.displayName} (Match found)`);

              // Accept invitation: POST /api/v1/linkedin/invitations/{id}/accept
              const acceptResponse = await fetch(
                `${unipileDsn}/api/v1/linkedin/invitations/${inv.id}/accept`,
                {
                  method: 'POST',
                  headers: { "X-API-KEY": unipileApiKey }
                }
              );

              if (acceptResponse.ok) {
                console.log(`[Scheduler] Successfully accepted invitation from ${inviterName}`);
                // Audit log could be added here
              } else {
                console.warn(`[Scheduler] Failed to accept invitation ${inv.id}: ${acceptResponse.status}`);
              }
            }
          }
        }
      } catch (err) {
        console.error(`[Scheduler] Error processing invitations for account ${account.id}:`, err);
      }
    }
  } catch (error) {
    console.error("[Scheduler] Error in syncInboundInvitations:", error);
  }
}

/**
 * Release virtual accounts that have been inactive for more than 2 weeks
 * and have no active campaigns referencing them
 */
export async function releaseInactiveVirtualAccounts() {
  console.log("[Scheduler] Checking for inactive virtual accounts to release...");

  try {
    const RESERVE_PERIOD_DAYS = 14; // 2 weeks reserve period
    const inactiveAccounts = await storage.getInactiveVirtualAccounts(RESERVE_PERIOD_DAYS);

    for (const account of inactiveAccounts) {
      try {
        await storage.releaseVirtualAccount(account.id);
        console.log(`[Scheduler] Released inactive virtual account ${account.id} (${account.displayName}) - last active: ${account.lastActiveAt || 'never'}`);
      } catch (err) {
        console.error(`[Scheduler] Error releasing virtual account ${account.id}:`, err);
      }
    }

    if (inactiveAccounts.length > 0) {
      console.log(`[Scheduler] Released ${inactiveAccounts.length} inactive virtual account(s) back to pool`);
    }
  } catch (error) {
    console.error("[Scheduler] Error in releaseInactiveVirtualAccounts:", error);
  }
}

export function startScheduler() {
  // Run every minute to check which campaigns need to be processed
  setInterval(() => {
    processCampaigns().catch(console.error);
  }, 60 * 1000);

  // Sync page stats every 6 hours
  setInterval(() => {
    syncPageStats().catch(console.error);
  }, 6 * 60 * 60 * 1000);

  // Sync lead tracking every 30 minutes
  setInterval(() => {
    syncLeadTracking().catch(console.error);
  }, 30 * 60 * 60 * 1000);

  // Sync inbound invitations every 30 minutes
  setInterval(() => {
    syncInboundInvitations().catch(console.error);
  }, 30 * 60 * 60 * 1000);

  // Check for inactive virtual accounts to release daily
  setInterval(() => {
    releaseInactiveVirtualAccounts().catch(console.error);
  }, 24 * 60 * 60 * 1000);

  // Run immediately on startup
  processCampaigns().catch(console.error);
  syncPageStats().catch(console.error);
  syncLeadTracking().catch(console.error);
  syncInboundInvitations().catch(console.error);
  releaseInactiveVirtualAccounts().catch(console.error);
}
