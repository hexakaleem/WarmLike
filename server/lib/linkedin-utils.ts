/**
 * LinkedIn utility functions - PURE UTILITIES ONLY
 * These functions should have no side effects and no external dependencies beyond standard library
 * Should be imported from @server/lib/linkedin-utils
 */

import { constructBooleanQueryFromParams, type LinkedInSearchParams } from "@shared/linkedin-utils";

/**
 * LinkedIn post structure from Unipile API
 */
export interface LinkedInPost {
  id: string;
  url: string;
  author: {
    name: string;
    location?: string;
    headline?: string;
    industry?: string;
    followersCount?: number;
    isCompany?: boolean;
    badges?: string[];
    // Additional fields from Unipile Sales Navigator / profile data
    premium?: boolean;
    openProfile?: boolean;
    networkDistance?: string; // "DISTANCE_1", "DISTANCE_2", "DISTANCE_3", "OUT_OF_NETWORK"
    publicIdentifier?: string;
    memberUrn?: string;
  };
  text: string;
  language?: string; // Language code from Unipile (e.g., "en", "fr", "de")
}

/**
 * LinkedIn search parameter mappings from URL query params to classic API format
 */
export interface ClassicSearchPayload {
  api: "classic";
  category: "posts";
  keywords?: string;
  date_posted?: "past_day" | "past_week" | "past_month";
  sort_by?: "relevance" | "date";
  /**
   * Author-specific filters for posts search.
   * The 'keywords' field here is for author title filtering (e.g., "CEO" OR "Founder"),
   * NOT for the main boolean query which goes in the top-level 'keywords' field.
   * The 'industry' field filters posts by author industry codes.
   * The 'company' field filters posts by author company IDs.
   */
  author?: {
    keywords?: string;  // Author title keywords (e.g., "CEO" OR "CTO")
    industry?: string[]; // Industry codes (e.g., ["32"] for Technology)
    company?: string[]; // Company IDs (e.g., ["12345"] for specific companies)
  };
}

/**
 * Normalizes a LinkedIn profile URL for deduplication.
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

    return parsedUrl.toString();
  } catch {
    return url;
  }
}

/**
 * Validates if a URL is a valid LinkedIn URL
 */
export function validateLinkedInUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.includes('linkedin.com');
  } catch {
    return false;
  }
}

/**
 * Normalizes a LinkedIn search URL by replacing /search/results/all/ with /search/results/posts/
 * This is the first attempt before falling back to classic API
 *
 * @param url - The LinkedIn search URL
 * @returns The normalized URL with /posts/ instead of /all/
 */
export function normalizeSearchUrlForPosts(url: string): string {
  // Replace /search/results/all/ with /search/results/posts/
  return url.replace(/\/search\/results\/all\//i, "/search/results/posts/");
}

/**
 * Checks if a URL is a LinkedIn search URL
 */
export function isLinkedInSearchUrl(url: string): boolean {
  return url.includes("/search/results/");
}

/**
 * Checks if a URL is a LinkedIn main feed URL
 * The main feed URL is typically just /feed/ or the home page (www.linkedin.com)
 *
 * Note: Only matches the main feed at www.linkedin.com, not subdomains like
 * sales.linkedin.com or help.linkedin.com
 */
export function isLinkedInMainFeedUrl(url: string): boolean {
  const normalizedUrl = url.toLowerCase().replace(/\/+$/, "");
  // Parse the URL to check the hostname specifically
  try {
    const parsed = new URL(
      normalizedUrl.startsWith("http")
        ? normalizedUrl
        : `https://${normalizedUrl}`,
    );
    const hostname = parsed.hostname.toLowerCase();

    // Only match www.linkedin.com or linkedin.com (main domain)
    if (hostname !== "www.linkedin.com" && hostname !== "linkedin.com") {
      return false;
    }

    const pathname = parsed.pathname.toLowerCase().replace(/\/+$/, "");
    // Match /feed, /feed/, empty path, or root
    return pathname === "/feed" || pathname === "" || pathname === "/";
  } catch {
    // If URL parsing fails, use simple string matching as fallback
    return normalizedUrl.endsWith("/feed") || normalizedUrl.includes("/feed/");
  }
}

/**
 * Checks if a URL is a LinkedIn Sales Navigator search URL
 * These URLs contain /sales/search/ and often have complex filter parameters
 */
export function isSalesNavigatorUrl(url: string): boolean {
  return url.includes("/sales/search/");
}

/**
 * Builds a classic search payload directly from structured searchParams
 */
/**
 * Extracts search parameters from a LinkedIn search URL and builds a classic API payload
 *
 * LinkedIn URL params mapping:
 * - keywords → keywords (URL decoded)
 * - datePosted → date_posted (past-24h → past_day, past-week → past_week, past-month → past_month)
 * - sortBy → sort_by (relevance, date_posted)
 * - contentType → content_type (videos, images, articles, documents)
 *
 * Also extracts keywords from URL path for Sales Navigator and other LinkedIn URL formats
 *
 * @param url - The LinkedIn search URL
 * @returns The classic search API payload
 */
export function buildClassicSearchPayload(url: string): ClassicSearchPayload {
  const payload: ClassicSearchPayload = {
    api: "classic",
    category: "posts",
    date_posted: "past_day", // Default for automated engagement
    sort_by: "date",         // Default for automated engagement
  };

  try {
    const parsedUrl = new URL(url);
    const params = parsedUrl.searchParams;

    // Extract keywords from query parameters (multiple possible param names)
    let keywords = params.get("keywords") || params.get("keyword") || params.get("q");

    // Also check for keywords in Sales Navigator style URLs
    const queryParam = params.get("query");
    if (!keywords && queryParam) {
      const decodedQuery = decodeURIComponent(queryParam);
      const keywordMatch = decodedQuery.match(/type:KEYWORDS?,values:List\(\((?:[^)]*text:([^,)]+))/i);
      if (keywordMatch && keywordMatch[1]) {
        keywords = keywordMatch[1];
      }
    }

    if (keywords) {
      payload.keywords = decodeURIComponent(keywords.replace(/\+/g, " "));
    }

    // Extract Facets (Industry, Company) for author filters
    const facetIndustry = params.get("facetIndustry");
    const facetCompany = params.get("facetCurrentCompany");

    if (facetIndustry || facetCompany) {
      payload.author = {};
      
      if (facetIndustry) {
        try {
          const parsed = JSON.parse(facetIndustry);
          if (Array.isArray(parsed)) payload.author.industry = parsed;
        } catch (e) { }
      }

      if (facetCompany) {
        try {
          const parsed = JSON.parse(facetCompany);
          if (Array.isArray(parsed)) payload.author.company = parsed;
        } catch (e) { }
      }
    }

    // Map datePosted to date_posted
    const datePosted = params.get("datePosted");
    if (datePosted) {
      const dateMapping: Record<string, ClassicSearchPayload["date_posted"]> = {
        "past-24h": "past_day",
        "past-week": "past_week",
        "past-month": "past_month",
      };
      payload.date_posted = dateMapping[datePosted] || "past_day";
    }

    // Map sortBy to sort_by
    const sortBy = params.get("sortBy");
    if (sortBy) {
      const sortMapping: Record<string, ClassicSearchPayload["sort_by"]> = {
        relevance: "relevance",
        date_posted: "date",
        date: "date",
        DD: "date", // LinkedIn uses 'DD' for date descending
      };
      payload.sort_by = sortMapping[sortBy] || "relevance";
    }
  } catch (error) {
    console.error(
      "[LinkedIn Utils] Error parsing search URL for classic payload:",
      error,
    );
  }

  return payload;
}

/**
 * Checks if searchParams has advanced filters that require classic API
 * These filters are better handled by the classic API than URL-based search
 */
export function hasAdvancedFilters(params: LinkedInSearchParams): boolean {
  const hasLocation = Array.isArray(params.location) && params.location.length > 0;
  const hasIndustry = Array.isArray(params.industry) && params.industry.length > 0;
  const hasCompany = Array.isArray(params.company) && params.company.length > 0;
  const hasJobTitle = Array.isArray(params.jobTitle) && params.jobTitle.length > 0;
  const hasBadges = Array.isArray(params.badges) && params.badges.length > 0;
  
  // Also check for author-specific filters
  const hasAuthorTitleKeywords = Array.isArray(params.titleKeywords) && params.titleKeywords.length > 0;
  const hasAuthorIndustry = Array.isArray(params.industryKeywords) && params.industryKeywords.length > 0;
  const hasNegativeKeywords = Array.isArray(params.negativeKeywords) && params.negativeKeywords.length > 0;

  return hasLocation || hasIndustry || hasCompany || hasJobTitle || 
         hasBadges || hasAuthorTitleKeywords || hasAuthorIndustry || 
         hasNegativeKeywords;
}

export function buildClassicPayloadFromSearchParams(
  params: LinkedInSearchParams,
): ClassicSearchPayload {
  const payload: ClassicSearchPayload = {
    api: "classic",
    category: "posts",
    date_posted: "past_day", // Default for automated engagement
    sort_by: "date",  // Default for automated engagement
  };

  // Use stored boolean query directly if available
  if (params.booleanQuery && params.booleanQuery.trim()) {
    payload.keywords = params.booleanQuery.trim();
  }


  // Handle datePosted mapping
  if (params.datePosted) {
    const dateMapping: Record<string, ClassicSearchPayload["date_posted"]> = {
      "past-24h": "past_day",
      "past-week": "past_week",
      "past-month": "past_month",
      past_day: "past_day",
      past_week: "past_week",
      past_month: "past_month",
    };
    payload.date_posted = dateMapping[params.datePosted] || "past_day";
  }

  // Handle sortBy mapping
  if (params.sortBy) {
    const sortMapping: Record<string, ClassicSearchPayload["sort_by"]> = {
      relevance: "relevance",
      date_posted: "date",
      date: "date",
      DD: "date",
    };
    payload.sort_by = sortMapping[params.sortBy] || "relevance";
  }

  // Handle author-specific filters (title keywords, industry, and company)
  const hasAuthorTitleKeywords = Array.isArray(params.titleKeywords) && params.titleKeywords.length > 0;
  const hasAuthorIndustry = Array.isArray(params.industryKeywords) && params.industryKeywords.length > 0;
  const hasAuthorCompany = Array.isArray(params.company) && params.company.length > 0;

  if (hasAuthorTitleKeywords || hasAuthorIndustry || hasAuthorCompany) {
    payload.author = {};

    // Author title keywords (for filtering by author job titles)
    if (hasAuthorTitleKeywords) {
      const escapedTitles = params.titleKeywords!.map(t => t.includes(' ') ? `"${t}"` : t);
      payload.author.keywords = escapedTitles.join(' OR ');
    }

    // Author industry (for filtering by author industry codes)
    if (hasAuthorIndustry) {
      payload.author.industry = params.industryKeywords!;
    }

    // Author company (for filtering by author company IDs)
    if (hasAuthorCompany) {
      payload.author.company = params.company!;
    }
  }

  return payload;
}
