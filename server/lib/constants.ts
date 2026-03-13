/**
 * Shared constants for the application
 * These are pure constants with no external dependencies
 * Should be imported from @server/lib/constants
 */

/**
 * Delay constants for rate limiting between API calls
 */
export const DELAYS = {
  BETWEEN_PAGES: 5000,  // 5 seconds between pages
  BETWEEN_REACTIONS: 2000,  // 2 seconds between reactions
  BETWEEN_SEARCHES: 3000,  // 3 seconds between searches
};

/**
 * Default values for campaign processing
 */
export const DEFAULT_PAGES_PER_RUN = 2;
export const DEFAULT_POSTS_PER_PAGE = 50;
