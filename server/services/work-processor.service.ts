import { storage } from "../repositories/storage";
import type { Campaign, Filter, Feed } from "@shared/schema";
import { getSubscriptionContextForUser } from "../middleware/subscription-middleware";

// Import LinkedIn actions from the dedicated module (avoids circular dependency)
import {
  fetchLinkedInFeed,
  reactToPost,
  shouldProcessPost,
  getCampaignAccount,
  type CampaignAccountResult,
} from "./linkedin.service";
import { DELAYS, DEFAULT_PAGES_PER_RUN, DEFAULT_POSTS_PER_PAGE } from "../lib/constants";

/**
 * Delay utility for rate limiting between API calls
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Process a single page of posts for a campaign
 * Uses the existing fetchLinkedInFeed and reactToPost from scheduler
 */
async function processPage(
  campaign: Campaign,
  account: CampaignAccountResult,
  pageNum: number,
  Filter: Filter | null
): Promise<{ postsProcessed: number; reactionsApplied: number }> {
  let postsProcessed = 0;
  let reactionsApplied = 0;

  try {
    // Fetch posts using the existing fetchLinkedInFeed function from scheduler
    // This handles all the complexity of LinkedIn search, filters, and pagination
    const posts = await fetchLinkedInFeed(
      account.unipileAccountId,
      Filter,
      1, // Only fetch 1 page at a time for controlled processing
      campaign.searchParams as any
    );

    console.log(`[WorkProcessor] Page ${pageNum}: Found ${posts.length} posts for campaign ${campaign.id}`);

     // Process each post
    for (const post of posts) {
      // Determine actor URN
      let actorUrn = campaign.reactAsActorUrn;

      // Skip if already reacted to this post by the same account (prevents duplicates across campaigns)
      const hasReacted = await storage.hasAccountReactedToPost(account.accountId, post.id, 24, actorUrn);
      if (hasReacted) {
        console.log(`[WorkProcessor] Skipping already reacted post: ${post.id} by account ${account.accountId}`);
        continue;
      }

      // Check if post should be processed using existing filters from scheduler
      const shouldProcess = await shouldProcessPost(
        post,
        campaign,
        Filter ?? null
      );
      if (!shouldProcess) {
        console.log(`[WorkProcessor] Post ${post.id} filtered out by criteria - skipping`);
        continue;
      }

      // Apply reaction using the existing reactToPost function from scheduler
      const result = await reactToPost(
        post.id,
        campaign.reactionType,
        account.unipileAccountId,
        actorUrn
      );

      if (result.success) {
        // Log the reaction
        await storage.createReactionLog({
          campaignId: campaign.id,
          linkedinPostId: post.id,
          linkedinPostUrl: post.url,
          reactionType: campaign.reactionType,
          success: true,
          errorMessage: null,
        });

        reactionsApplied++;
        postsProcessed++;

        console.log(`[WorkProcessor] Applied ${campaign.reactionType} to: ${post.url}`);
      } else {
        // Log failed reaction
        await storage.createReactionLog({
          campaignId: campaign.id,
          linkedinPostId: post.id,
          linkedinPostUrl: post.url,
          reactionType: campaign.reactionType,
          success: false,
          errorMessage: result.errorMessage,
        });

        console.warn(`[WorkProcessor] Failed to apply reaction to ${post.id}: ${result.errorMessage}`);
      }

      // Delay between reactions to prevent rate limiting
      await delay(DELAYS.BETWEEN_REACTIONS);
    }

    return { postsProcessed, reactionsApplied };
  } catch (error) {
    console.error(`[WorkProcessor] Error processing page ${pageNum} for campaign ${campaign.id}:`, error);
    return { postsProcessed, reactionsApplied };
  }
}

/**
 * Main work processing function for a campaign
 * 
 * This function:
 * 1. Gets the campaign's assigned account
 * 2. Processes pagesPerRun (default 2) pages
 * 3. Applies reactions to posts
 * 4. Adds delays between pages
 * 5. Calculates nextRunAt = now + frequency
 * 6. Updates campaign and releases slot
 */
export async function processCampaignWork(
  campaign: Campaign
): Promise<{ success: boolean; pagesProcessed: number; postsProcessed: number; error?: string }> {
  console.log(`[WorkProcessor] Starting work processing for campaign ${campaign.id}`);

  let pagesProcessed = 0;
  let postsProcessed = 0;
  let error: string | undefined;

  // ATOMIC LOCK: Prevent overlapping execution
  const locked = await storage.tryLockCampaign(campaign.id);
  if (!locked) {
    console.log(`[WorkProcessor] Campaign ${campaign.id} is already being processed`);
    return { success: false, pagesProcessed: 0, postsProcessed: 0, error: "Campaign already processing" };
  }

  try {
    // Update lastRunAt immediately upon acquiring lock
    await storage.updateCampaign(campaign.id, {
      lastRunAt: new Date(),
    });

    // Get user's subscription context to check limits
    const user = await storage.getUserByCampaignId(campaign.id);
    if (!user) {
      error = "User not found for campaign";
      console.error(`[WorkProcessor] ${error} for campaign ${campaign.id}`);
      return { success: false, pagesProcessed: 0, postsProcessed: 0, error };
    }

    const subscriptionContext = await getSubscriptionContextForUser(user.id);
    if (!subscriptionContext.canReact) {
      console.log(`[WorkProcessor] Daily reaction limit reached for user ${user.id}, stopping campaign ${campaign.id}`);
      await storage.updateCampaign(campaign.id, {
        nextRunAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // Next run tomorrow
      });
      return { success: true, pagesProcessed: 0, postsProcessed: 0 };
    }

    // Get campaign's assigned account
    const account = await getCampaignAccount(campaign);
    if (!account) {
      error = "No valid account assigned to campaign";
      console.error(`[WorkProcessor] ${error} for campaign ${campaign.id}`);
      return { success: false, pagesProcessed: 0, postsProcessed: 0, error };
    }

    console.log(`[WorkProcessor] Using account ${account.unipileAccountId} (${account.source}) for campaign ${campaign.id}`);

    // Get filter template if specified
    let filter: Filter | null = null;
    if (campaign.filterId) {
      const template = await storage.getFilter(campaign.filterId);
      if (template) {
        filter = template;
      }
    }

    // Process pagesPerRun (default 2)
    const pagesPerRun = DEFAULT_PAGES_PER_RUN;

    for (let pageNum = 0; pageNum < pagesPerRun; pageNum++) {
      const result = await processPage(campaign, account, pageNum, filter);
      pagesProcessed += 1; // Count the page attempt
      postsProcessed += result.reactionsApplied;

      // Delay between pages to prevent rate limiting
      if (pageNum < pagesPerRun - 1) {
        await delay(DELAYS.BETWEEN_PAGES);
      }
    }

    // Calculate next run time
    const nextRunAt = new Date(Date.now() + campaign.frequency * 60 * 1000);

    // Update campaign with next run time
    await storage.updateCampaign(campaign.id, {
      nextRunAt,
    });

    console.log(
      `[WorkProcessor] Completed work for campaign ${campaign.id}: ` +
      `${pagesProcessed} pages, ${postsProcessed} reactions. Next run at: ${nextRunAt.toISOString()}`
    );

    return { success: true, pagesProcessed, postsProcessed };
  } catch (err) {
    error = err instanceof Error ? err.message : "Unknown error";
    console.error(`[WorkProcessor] Error processing campaign ${campaign.id}:`, err);

    return { success: false, pagesProcessed, postsProcessed, error };
  } finally {
    // ALWAYS release the lock, even if a critical error occurred
    await storage.unlockCampaign(campaign.id);
  }
}

/**
 * Process a batch of campaigns
 */
export async function processCampaignBatch(
  campaigns: Array<Campaign>
): Promise<Array<{ campaignId: string; success: boolean; error?: string }>> {
  const results: Array<{ campaignId: string; success: boolean; error?: string }> = [];

  for (const campaign of campaigns) {
    const result = await processCampaignWork(campaign);
    results.push({
      campaignId: campaign.id,
      success: result.success,
      error: result.error,
    });

    // Small delay between campaign processing to prevent overwhelming the system
    await delay(DELAYS.BETWEEN_SEARCHES);
  }

  return results;
}

/**
 * Get processing statistics for a campaign
 */
export async function getCampaignProcessingStats(
  campaignId: string,
  hoursBack: number = 24
): Promise<{
  totalReactions: number;
  successfulReactions: number;
  failedReactions: number;
  lastRunAt: Date | null;
}> {
  const stats = await storage.getReactionStats(campaignId, hoursBack);
  const campaign = await storage.getCampaign(campaignId);

  return {
    totalReactions: stats.successful + stats.failed,
    successfulReactions: stats.successful,
    failedReactions: stats.failed,
    lastRunAt: campaign?.lastRunAt || null,
  };
}
