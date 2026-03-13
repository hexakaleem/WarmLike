/**
 * LinkedIn Actions Module
 * 
 * This module contains core LinkedIn API interaction functions that are shared
 * between the scheduler and work-processor modules.
 * 
 * Extracted to avoid circular dependencies between scheduler.ts and work-processor.ts
 */

import { storage, getUnipileDsn } from "../repositories/storage";
import type { Filter, Campaign } from "@shared/schema";
import { type LinkedInSearchParams } from "@shared/linkedin-utils";
import { 
  type LinkedInPost, 
  type ClassicSearchPayload, 
  buildClassicPayloadFromSearchParams, 
  normalizeLinkedInUrl, 
  validateLinkedInUrl 
} from "../lib/linkedin-utils";

/**
 * LinkedIn Sales Navigator filter types
 */

// ============================================================================
// Types and Interfaces
// ============================================================================

/**
 * Result of getting the campaign's assigned account
 */
export interface CampaignAccountResult {
  unipileAccountId: string;
  source: 'campaign' | 'campaign_virtual';
  accountId: string; // The ownedLinkedinAccountId or virtualAccountId
}

// ============================================================================
// Campaign Account Management
// ============================================================================

/**
 * Gets the campaign's assigned account for searching and reacting to LinkedIn posts.
 * Strict enforcement: Only returns the campaign's directly assigned account.
 * If no account is assigned, returns null and the campaign should be skipped.
 * 
 * Priority:
 * 1. Campaign's assigned ownedLinkedinAccountId (owned accounts)
 * 2. Campaign's assigned virtualAccountId (rented accounts)
 * 
 * @param campaign - The campaign to get an account for
 * @returns The account info, or null if no account is assigned
 */
export async function getCampaignAccount(campaign: Campaign): Promise<CampaignAccountResult | null> {
  // Priority 1: Check if campaign has a directly assigned LinkedIn account (owned)
  if (campaign.ownedLinkedinAccountId) {
    const linkedinAccount = await storage.getOwnedLinkedinAccount(campaign.ownedLinkedinAccountId);
    // Account must exist, have unipileAccountId, and be active (not disconnected/error)
    if (linkedinAccount?.unipileAccountId && linkedinAccount.status === 'active') {
      return {
        unipileAccountId: linkedinAccount.unipileAccountId,
        source: 'campaign',
        accountId: linkedinAccount.id
      };
    }
    // Log why account was rejected
    if (linkedinAccount && linkedinAccount.status !== 'active') {
      console.warn(`[LinkedInActions] Campaign ${campaign.id} account ${campaign.ownedLinkedinAccountId} is ${linkedinAccount.status} - skipping`);
    }
  }

  // Priority 2: Check if campaign has an assigned virtual account (rented)
  if (campaign.virtualAccountId) {
    const virtualAccount = await storage.getVirtualAccount(campaign.virtualAccountId);
    if (virtualAccount?.unipileAccountId && virtualAccount.status === 'assigned') {
      return {
        unipileAccountId: virtualAccount.unipileAccountId,
        source: 'campaign_virtual',
        accountId: virtualAccount.id
      };
    }
    // Log why virtual account was rejected
    if (virtualAccount && virtualAccount.status !== 'assigned') {
      console.warn(`[LinkedInActions] Campaign ${campaign.id} virtual account ${campaign.virtualAccountId} is ${virtualAccount.status} - skipping`);
    }
  }

  // No account assigned - campaign cannot run
  return null;
}

// ============================================================================
// LinkedIn API Interactions
// ============================================================================

/**
 * Fetches LinkedIn posts using Unipile's classic search API with cursor-based pagination
 * Returns posts and cursor for fetching subsequent pages
 */
async function fetchWithClassicApi(
  payload: ClassicSearchPayload,
  unipileAccountId: string,
  unipileDsn: string,
  unipileApiKey: string,
  cursor?: string,
): Promise<{ posts: LinkedInPost[]; cursor?: string }> {
  // Build URL with cursor if provided
  const url = new URL(`${unipileDsn}/api/v1/linkedin/search`);
  url.searchParams.append("account_id", unipileAccountId);
  if (cursor) url.searchParams.append("cursor", cursor);

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": unipileApiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Classic API search failed (${response.status}): ${errorText}`,
    );
  }

  const data = await response.json();

  // Map posts with language metadata and extended profile info for post-processing filters
  const posts: LinkedInPost[] = (data.items || []).map((post: any) => {
    const postId = post.social_id || post.id;
    return {
      id: postId,
      url: post.url || `https://www.linkedin.com/feed/update/${postId}`,
      author: {
        name: post.author?.name || post.sender?.display_name || "Unknown",
        location: post.author?.location || post.sender?.location,
        headline: post.author?.headline || post.sender?.headline,
        industry: post.author?.industry || post.sender?.industry,
        followersCount: post.author?.followers_count || post.author?.follower_count || post.sender?.followers_count || 0,
        isCompany: post.author?.is_company || post.sender?.is_company || false,
        badges: post.author?.badges || post.sender?.badges || [],
        // Additional fields from Unipile Sales Navigator
        premium: post.author?.premium || post.premium || false,
        openProfile: post.author?.open_profile || post.open_profile || false,
        networkDistance: post.author?.network_distance || post.network_distance,
        publicIdentifier: post.author?.public_identifier || post.public_identifier,
        memberUrn: post.author?.member_urn || post.member_urn,
      },
      text: post.text || "",
      language: post.language || post.lang || post.detected_language,
    };
  });

  return { posts, cursor: data.cursor };
}

/**
 * Checks if a filter template has any meaningful filter criteria
 */
function hasFilterCriteria(filter: Filter): boolean {
  const authorLocations = filter.authorLocations ?? [];
  const industryKeywords = filter.industryKeywords ?? [];
  const authorTitleKeywords = filter.authorTitleKeywords ?? [];
  const negativeAuthorTitleKeywords = filter.negativeAuthorTitleKeywords ?? [];
  const authorPositionKeywords = filter.authorPositionKeywords ?? [];
  const negativeAuthorPositionKeywords = filter.negativeAuthorPositionKeywords ?? [];
  const badges = filter.badges ?? [];

  const hasMinFollowers = filter.minFollowers !== null && filter.minFollowers !== undefined;
  const hasMaxFollowers = filter.maxFollowers !== null && filter.maxFollowers !== undefined;
  const hasTargetType = !!(filter.targetType && filter.targetType !== "both");

  return (
    authorLocations.length > 0 ||
    industryKeywords.length > 0 ||
    authorTitleKeywords.length > 0 ||
    negativeAuthorTitleKeywords.length > 0 ||
    authorPositionKeywords.length > 0 ||
    negativeAuthorPositionKeywords.length > 0 ||
    badges.length > 0 ||
    hasMinFollowers ||
    hasMaxFollowers ||
    hasTargetType
  );
}

/**
 * Builds a classic API payload from filter for use with Unipile's classic search
 */

/**
 * Fetches LinkedIn posts from a URL using Unipile API
 *
 * Supports fetching from:
 * - General feed: "https://www.linkedin.com/feed/"
 * - User profile: "https://www.linkedin.com/in/john-doe-123456/"
 * - Company page: "https://www.linkedin.com/company/company-name/"
 * - Search URLs: "https://www.linkedin.com/search/results/all/?keywords=..."
 * - Sales Navigator URLs: "https://www.linkedin.com/sales/search/people?query=..."
 *
 * For main feed URLs (/feed/ or just linkedin.com):
 * - Converts to content search URL: https://www.linkedin.com/search/results/content/
 * - Uses Unipile's search endpoint with URL parameter
 *
 * For search URLs:
 * 1. First attempts to normalize /all/ to /posts/ and use URL-based search
 * 2. If that fails, falls back to classic API with extracted parameters
 *
 * For Sales Navigator URLs:
 * - Uses Unipile's URL-based search which can parse Sales Navigator filter parameters
 * - Example: POST /api/v1/linkedin/search with { "url": "https://www.linkedin.com/sales/search/people?query=..." }
 *
 * If a Filter is provided:
 * - Builds a search URL with filter criteria (keywords, locations, titles, etc.)
 * - Falls back to classic API with filter-enhanced payload if URL search fails
 *
 * Unipile API Endpoint:
 * - POST /api/v1/linkedin/search?account_id={account_id}&limit=50 with { "url": "..." } or { "api": "classic", ... }
 * 
 * Pagination: Uses cursor parameter to fetch multiple pages (up to maxPages)
 * - LinkedIn Classic: max 50 results per page
 * - Each page requires a new request with the cursor from previous response
 */
export async function fetchLinkedInFeed(
  unipileAccountId: string,
  filter?: Filter | null,
  maxPages: number = 2,
  searchParams?: LinkedInSearchParams | null,
): Promise<LinkedInPost[]> {
  const unipileApiKey = process.env.UNIPILE_API_KEY;
  let unipileDsn = process.env.UNIPILE_DSN;

  if (!unipileApiKey || !unipileDsn) {
    console.error("[LinkedInActions] Unipile configuration missing");
    return [];
  }

  // Ensure DSN has https:// scheme
  if (!unipileDsn.startsWith("http://") && !unipileDsn.startsWith("https://")) {
    unipileDsn = `https://${unipileDsn}`;
  }

  // Build classic API payload from searchParams or Filter
  let classicPayload: ClassicSearchPayload;

  if (searchParams && Object.keys(searchParams).length > 0) {
    classicPayload = buildClassicPayloadFromSearchParams(searchParams);
  } else {
    console.error("[LinkedInActions] No searchParams - cannot fetch posts");
    return [];
  }

  try {
    const result = await fetchWithClassicApi(
      classicPayload,
      unipileAccountId,
      unipileDsn,
      unipileApiKey,
    );
    return result.posts;
  } catch (classicError: any) {
    console.error(`[LinkedInActions] Classic API failed:`, classicError.message);
    return [];
  }
}

/**
 * Adds a reaction to a LinkedIn post using Unipile API
 *
 * IMPORTANT: postId must be in URN format (social_id) from the post object
 * Example: "urn:li:activity:7332661864792854528"
 *
 * Supported reaction types (case-insensitive):
 * - like, celebrate, support, love, insightful, funny
 *
 * Unipile API Endpoint: POST /api/v1/posts/reaction
 * Documentation: https://developer.unipile.com/reference/postscontroller_addpostreaction
 *
 * @param actorUrn - Optional actor URN (person or organization) to perform reaction as
 */
export async function reactToPost(
  postId: string,
  reactionType: string,
  unipileAccountId: string,
  actorUrn?: string | null,
): Promise<{ success: boolean; errorMessage?: string }> {
  try {
    const unipileApiKey = process.env.UNIPILE_API_KEY;
    let unipileDsn = process.env.UNIPILE_DSN;

    if (!unipileApiKey || !unipileDsn) {
      throw new Error("Unipile configuration missing");
    }

    // Ensure DSN has https:// scheme
    if (
      !unipileDsn.startsWith("http://") &&
      !unipileDsn.startsWith("https://")
    ) {
      unipileDsn = `https://${unipileDsn}`;
    }

    // Normalize reaction type to lowercase (Unipile accepts: like, celebrate, support, love, insightful, funny)
    const normalizedReaction = reactionType.toLowerCase();

    // Build request body - include actor URN if reacting as someone other than the account owner
    const requestBody: any = {
      account_id: unipileAccountId,
      post_id: postId,
      reaction_type: normalizedReaction,
    };

    if (actorUrn) {
      // Determine if this is an organization URN or person URN
      // LinkedIn URN formats:
      // - Organization: urn:li:organization:123456
      // - Person: urn:li:person:abc123
      if (actorUrn.includes("urn:li:organization")) {
        requestBody.as_organization = actorUrn;
      } else if (actorUrn.includes("urn:li:person")) {
        // For person URN, we might not need to set anything special
        // Note: Unipile API might not support reacting as a different person
      } else {
        console.warn(
          `[LinkedInActions] Unknown actor URN format: ${actorUrn}`,
        );
      }
    }

    // POST /api/v1/posts/reaction
    const response = await fetch(`${unipileDsn}/api/v1/posts/reaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": unipileApiKey,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      let errorMessage = `Failed to react (${response.status})`;
      try {
        const errorData = await response.json();
        errorMessage = errorData.message || errorData.error || errorMessage;
      } catch {
        errorMessage = (await response.text()) || errorMessage;
      }

      return {
        success: false,
        errorMessage,
      };
    }

    return { success: true };
  } catch (error: any) {
    return {
      success: false,
      errorMessage: error.message,
    };
  }
}

/**
 * Determines if a post should be processed based on filter criteria.
 * 
 * Filtering is applied in this order:
 * 1. Language (from searchParams or filter)
 * 2. Keywords (from searchParams)
 * 3. Author targeting (from filter template)
 */
export async function shouldProcessPost(
  post: LinkedInPost,
  campaign: any,
  filter: Filter | null,
): Promise<boolean> {
  const searchParams = campaign.searchParams as LinkedInSearchParams | null;
  const authorHeadline = post.author.headline?.toLowerCase() || "";
  const authorIndustry = post.author.industry?.toLowerCase() || "";
  const postText = post.text?.toLowerCase() || "";
  const postLanguage = post.language?.toLowerCase();

  // 1. Language Filtering (Feed Level / SearchParams preference)
  const targetLanguage = searchParams?.language;
  if (targetLanguage && targetLanguage.trim().length > 0 && targetLanguage.toLowerCase() !== 'all') {
    const lang = targetLanguage.trim().toLowerCase();

    // If no language metadata from Unipile, attempt detection
    let detectedLang = postLanguage;
    if (!detectedLang && post.text) {
      try {
        const { detectLanguage } = await import("../lib/languageDetector");
        detectedLang = (await detectLanguage(post.text))?.toLowerCase();
      } catch (e: any) {
        console.warn("[LinkedInActions] Language detection failed:", e.message);
      }
    }

    if (detectedLang) {
      if (!detectedLang.startsWith(lang) && !lang.startsWith(detectedLang)) {
        return false;
      }
    }
  }

  // 2. Keyword Filtering (Feed Level / SearchParams)
  if (searchParams) {
    // Keywords logic (AND/OR)
    if (Array.isArray(searchParams.keywordsArray) && searchParams.keywordsArray.length > 0) {
      const matchKeywords = searchParams.keywordsArray.map(kw => kw.toLowerCase());
      if (searchParams.keywordsLogic === 'OR') {
        const hasAny = matchKeywords.some(kw => postText.includes(kw));
        if (!hasAny) return false;
      } else {
        const hasAll = matchKeywords.every(kw => postText.includes(kw));
        if (!hasAll) return false;
      }
    }

    // Negative Keywords
    if (Array.isArray(searchParams.negativeKeywords) && searchParams.negativeKeywords.length > 0) {
      const hasNegative = searchParams.negativeKeywords.some(kw => postText.includes(kw.toLowerCase()));
      if (hasNegative) return false;
    }
  }

  // 3. Author Targeting (Template Level)
  if (filter) {
    // Target Type (Profiles vs Pages)
    if (filter.targetType && filter.targetType !== 'both') {
      const isCompany = post.author.isCompany === true;
      if (filter.targetType === 'profiles' && isCompany) return false;
      if (filter.targetType === 'pages' && !isCompany) return false;
    }

    // Follower Count
    const followers = post.author.followersCount || 0;
    if (filter.minFollowers !== null && followers < filter.minFollowers) return false;
    if (filter.maxFollowers !== null && followers > filter.maxFollowers) return false;

    // Industry
    if (Array.isArray(filter.industryKeywords) && filter.industryKeywords.length > 0) {
      const hasIndustry = filter.industryKeywords.some(kw => authorIndustry.includes(kw.toLowerCase()));
      if (!hasIndustry) return false;
    }

    // Title / Position Include
    const titlePositionText = authorHeadline; // Headline usually contains title + position
    const titleInclude = filter.authorTitleKeywords || [];
    if (Array.isArray(titleInclude) && titleInclude.length > 0) {
      const hasTitle = titleInclude.some(kw => titlePositionText.includes(kw.toLowerCase()));
      if (!hasTitle) return false;
    }

    const posInclude = filter.authorPositionKeywords || [];
    if (Array.isArray(posInclude) && posInclude.length > 0) {
      const hasPos = posInclude.some(kw => titlePositionText.includes(kw.toLowerCase()));
      if (!hasPos) return false;
    }

    // Title / Position Exclude (Negative)
    const titleExclude = filter.negativeAuthorTitleKeywords || [];
    if (Array.isArray(titleExclude) && titleExclude.length > 0) {
      const hasNegTitle = titleExclude.some(kw => titlePositionText.includes(kw.toLowerCase()));
      if (hasNegTitle) return false;
    }

    const posExclude = filter.negativeAuthorPositionKeywords || [];
    if (Array.isArray(posExclude) && posExclude.length > 0) {
      const hasNegPos = posExclude.some(kw => titlePositionText.includes(kw.toLowerCase()));
      if (hasNegPos) return false;
    }

    // Badges / Signals
    if (Array.isArray(filter.badges) && filter.badges.length > 0) {
      const postBadges = post.author.badges || [];
      const hasSignal = filter.badges.some((badge: string) => {
        const b = badge.toLowerCase();
        if (b === 'premium') return post.author.premium === true;
        if (b === 'open_profile') return post.author.openProfile === true;
        if (b === '1st_connection') return post.author.networkDistance === 'DISTANCE_1';
        if (b === '2nd_connection') return post.author.networkDistance === 'DISTANCE_2';
        if (b === '3rd_connection') return post.author.networkDistance === 'DISTANCE_3' || post.author.networkDistance === 'OUT_OF_NETWORK';
        if (b === 'is_company') return post.author.isCompany === true;
        if (b === 'is_person') return post.author.isCompany !== true;

        if (b === 'open_to_work') {
          return titlePositionText.includes('open to work') || titlePositionText.includes('opentowork') ||
            titlePositionText.includes('#opentowork') || postBadges.some(pb => pb.toLowerCase().includes('open'));
        }
        if (b === 'hiring') {
          return titlePositionText.includes('hiring') || titlePositionText.includes('recruiting') ||
            postBadges.some(pb => pb.toLowerCase().includes('hiring'));
        }
        return postBadges.some(pb => pb.toLowerCase().includes(b)) || titlePositionText.includes(b);
      });
      if (!hasSignal) return false;
    }


  }

  return true;
}
