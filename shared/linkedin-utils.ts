export interface LinkedInSearchParams {
    keywords?: string;
    booleanQuery?: string; // Unified Boolean Search Query
    datePosted?: string;
    sortBy?: string;
    language?: string; // Content language code (e.g., "en")
    location?: string[]; // IDs for locations
    industry?: string[]; // IDs for industries
    company?: string[]; // IDs for companies
    jobTitle?: string[]; // IDs for job titles
    origin?: string;
    sid?: string;
    // Smart Builder / Structured Feed fields
    keywordsArray?: string[]; // Array of keyword chips
    keywordsLogic?: 'OR' | 'AND'; // Boolean logic: Match ANY (OR) vs Match ALL (AND)
    negativeKeywords?: string[]; // Keywords to exclude
    authorType?: 'all' | 'people' | 'companies'; // Filter by author type
    minFollowers?: number; // Minimum follower count
    badges?: string[]; // e.g., ['openToWork', 'hiring']
    // Advanced targeting filters (for post-processing)
    titleKeywords?: string[]; // Job titles to include
    excludedTitles?: string[]; // Job titles to exclude
    positionKeywords?: string[]; // Current positions to include
    excludedPositions?: string[]; // Current positions to exclude
    industryKeywords?: string[]; // Custom industry keywords
    // Keyword groups for complex boolean queries
    keywordGroups?: Array<{
        keywords: string[];
        logic: 'AND' | 'OR';
        exclude?: string[];
        excludeLogic?: 'AND' | 'OR';
    }>;
    groupsLogic?: 'AND' | 'OR';
    negativeLogic?: 'AND' | 'OR';
    [key: string]: string | string[] | number | undefined | Array<{ keywords: string[]; logic: 'AND' | 'OR'; exclude?: string[]; excludeLogic?: 'AND' | 'OR' }>;
}

/**
 * Parses a LinkedIn search URL into structured parameters.
 * Handles normal search URLs and "broken" ones where the search URL
 * is prefixed with a profile path.
 */
export function parseLinkedInSearchUrl(url: string): LinkedInSearchParams {
    try {
        // Handle the case where the search URL is embedded or prefixed
        let cleanUrl = url.replace(/&amp;/g, '&').replace(/&#x2F;/g, '/');

        // Look for the actual search query part starting with ?
        const queryStartIndex = cleanUrl.indexOf('?');
        if (queryStartIndex === -1) return {};

        const queryString = cleanUrl.substring(queryStartIndex);
        const params = new URLSearchParams(queryString);

        const result: LinkedInSearchParams = {};

        // Mapping LinkedIn URL keys to our internal keys
        const facetMap: Record<string, keyof LinkedInSearchParams> = {
            'facetLocation': 'location',
            'facetIndustry': 'industry',
            'facetCurrentCompany': 'company',
            'facetTitle': 'jobTitle'
        };

        params.forEach((value, key) => {
            // Handle facets which are often JSON arrays of IDs
            if (facetMap[key]) {
                try {
                    // Unescape and parse as JSON if it looks like an array [%22...%22]
                    let cleanValue = value;
                    if (cleanValue.startsWith('[') && cleanValue.endsWith(']')) {
                        const parsed = JSON.parse(cleanValue);
                        if (Array.isArray(parsed)) {
                            result[facetMap[key]!] = parsed as string[];
                            return;
                        }
                    }
                } catch (e) {
                    // Fallback to raw value if JSON parse fails
                }
            }

            // Handle regular parameters
            let cleanValue = value;
            if (cleanValue.startsWith('"') && cleanValue.endsWith('"')) {
                cleanValue = cleanValue.substring(1, cleanValue.length - 1);
            }

            const targetKey = (facetMap[key] as string) || key;
            result[targetKey] = cleanValue;

            // Specialized handling: if we see 'keywords', also populate 'booleanQuery' for the unified UI
            if (key === 'keywords' && cleanValue) {
                result.booleanQuery = cleanValue;
            }
        });

        return result;
    } catch (error) {
        console.error('Error parsing LinkedIn search URL:', error);
        return {};
    }
}

/**
 * Reconstructs a LinkedIn search URL from parameters.
 * This is less glitchy than raw strings.
 */
export function buildLinkedInSearchUrl(params: LinkedInSearchParams): string {
    const baseUrl = "https://www.linkedin.com/search/results/content/";
    const urlParams = new URLSearchParams();

    // 1. Build the primary keywords/Boolean query
    let keywords = "";

    if (params.booleanQuery) {
        keywords = params.booleanQuery;
    } else if (Array.isArray(params.keywordsArray) && params.keywordsArray.length > 0) {
        const escapedKeywords = params.keywordsArray.map(kw => kw.includes(' ') ? `"${kw}"` : kw);
        if (params.keywordsLogic === 'AND') {
            keywords = escapedKeywords.join(' ');
        } else {
            keywords = escapedKeywords.length > 1 ? `(${escapedKeywords.join(' OR ')})` : escapedKeywords[0];
        }
    } else if (params.keywords) {
        keywords = params.keywords;
    }

    // 2. Add negative keywords if present (Using NOT as per official LinkedIn support)
    if (Array.isArray(params.negativeKeywords) && params.negativeKeywords.length > 0) {
        const negativeStr = params.negativeKeywords
            .map(kw => `NOT ${kw.includes(' ') ? `"${kw}"` : kw}`)
            .join(' ');
        keywords = keywords ? `${keywords} ${negativeStr}` : negativeStr;
    }

    if (keywords) {
        urlParams.append('keywords', keywords);
    }

    // Mapping back internal keys to LinkedIn facet keys
    const reverseFacetMap: Record<string, string> = {
        'location': 'facetLocation',
        'industry': 'facetIndustry',
        'company': 'facetCurrentCompany',
        'jobTitle': 'facetTitle'
    };

    // Filter out internal/constructed params that shouldn't go directly to URL as-is
    const internalKeys = ['keywords', 'booleanQuery', 'keywordsArray', 'keywordsLogic', 'negativeKeywords'];

    // 3. Set defaults for datePosted and sortBy for automated engagement if not provided
    const searchParams: LinkedInSearchParams = {
        datePosted: "past-24h",
        sortBy: "date",
        ...params
    };

    Object.entries(searchParams).forEach(([key, value]) => {
        if (value === undefined || value === null || internalKeys.includes(key)) return;

        const linkedinKey = reverseFacetMap[key] || key;

        if (Array.isArray(value)) {
            // Use JSON.stringify for arrays (LinkedIn expects ["id1", "id2"])
            urlParams.append(linkedinKey, JSON.stringify(value));
        } else {
            const stringValue = String(value);
            // LinkedIn expects quotes for some parameters like datePosted
            if (key === 'datePosted' || key === 'sortBy') {
                urlParams.append(linkedinKey, `"${stringValue}"`);
            } else {
                urlParams.append(linkedinKey, stringValue);
            }
        }
    });

    const queryString = urlParams.toString();
    return queryString ? `${baseUrl}?${queryString}` : baseUrl;
}

/**
 * Constructs a boolean query from structured search parameters.
 * This function IGNORES any pre-existing booleanQuery field and ALWAYS
 * regenerates the query from the structured parameters to ensure security
 * and consistency. The server is the sole source of truth for query generation.
 *
 * @param params - LinkedIn search parameters with structured fields
 * @returns The constructed boolean query string
 */
export function constructBooleanQueryFromParams(params: LinkedInSearchParams): string {
    // ALWAYS ignore any frontend-provided booleanQuery to ensure security
    // The query will be entirely constructed from structured parameters

    // Handle keyword groups (complex boolean structure)
    if (Array.isArray(params.keywordGroups) && params.keywordGroups.length > 0) {
        const groupsLogic = params.groupsLogic || 'OR';
        const negativeLogic = params.negativeLogic || 'AND';
        const negativeKeywords = params.negativeKeywords || [];

        const groupStrings: string[] = [];

        for (const group of params.keywordGroups) {
            const kws = (group.keywords || []).filter(k => k && k.trim());
            const excludes = (group.exclude || []).filter(k => k && k.trim());

            if (kws.length === 0 && excludes.length === 0) continue;

            const escaped = kws.map(k => (k.includes(' ') ? `"${k}"` : k));
            let groupPart = '';

            if (escaped.length === 0) {
                groupPart = '';
            } else if (escaped.length === 1) {
                groupPart = escaped[0];
            } else {
                groupPart = `(${escaped.join(` ${group.logic || 'OR'} `)})`;
            }

            // Append group-level excludes
            if (excludes.length > 0) {
                const exLogic = group.excludeLogic || 'AND';
                if (exLogic === 'OR') {
                    const inner = excludes.map(kw => (kw.includes(' ') ? `"${kw}"` : kw)).join(' OR ');
                    const neg = `NOT (${inner})`;
                    groupPart = groupPart ? `${groupPart} ${neg}` : neg;
                } else {
                    const neg = excludes.map(kw => `NOT ${kw.includes(' ') ? `"${kw}"` : kw}`).join(' ');
                    groupPart = groupPart ? `${groupPart} ${neg}` : neg;
                }
            }

            if (groupPart) groupStrings.push(groupPart);
        }

        let query = groupStrings.join(` ${groupsLogic} `);

        // Add global negative keywords
        if (negativeKeywords.length > 0) {
            if (negativeLogic === 'OR') {
                const inner = negativeKeywords.map(kw => (kw.includes(' ') ? `"${kw}"` : kw)).join(' OR ');
                const negatives = `NOT (${inner})`;
                query = query ? `${query} ${negatives}` : negatives;
            } else {
                const negatives = negativeKeywords.map(kw => `NOT ${kw.includes(' ') ? `"${kw}"` : kw}`).join(' ');
                query = query ? `${query} ${negatives}` : negatives;
            }
        }

        return query;
    }

    // Handle simple keyword array structure
    const keywordsArray = params.keywordsArray || [];
    const keywordsLogic = params.keywordsLogic || 'OR';
    const negativeKeywords = params.negativeKeywords || [];

    if (keywordsArray.length === 0 && negativeKeywords.length === 0) {
        return params.keywords || ''; // Fallback to legacy keywords field
    }

    let query = '';

    // Build positive keywords part
    if (keywordsArray.length > 0) {
        const escapedKeywords = keywordsArray.map(k => (k.includes(' ') ? `"${k}"` : k));
        if (escapedKeywords.length === 1) {
            query = escapedKeywords[0];
        } else {
            query = `(${escapedKeywords.join(` ${keywordsLogic} `)})`;
        }
    }

    // Add negative keywords
    if (negativeKeywords.length > 0) {
        const negatives = negativeKeywords.map(kw => `NOT ${kw.includes(' ') ? `"${kw}"` : kw}`).join(' ');
        query = query ? `${query} ${negatives}` : negatives;
    }

    return query;
}

