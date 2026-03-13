/**
 * Boolean Query Parser for LinkedIn Search
 * 
 * Supports LinkedIn's Boolean syntax:
 * - AND, OR, NOT (must be uppercase)
 * - "quoted phrases" for exact matches
 * - (parentheses) for grouping
 * 
 * Operator precedence: Quotes > Parentheses > NOT > AND > OR
 */

export interface ValidationResult {
    valid: boolean;
    error?: string;
}

/**
 * Validate Boolean query syntax
 */
export function validateBooleanQuery(query: string): ValidationResult {
    if (!query || query.trim() === '') {
        return { valid: true }; // Empty is valid (optional field)
    }

    const trimmed = query.trim();

    // Check for balanced quotes
    const quoteCount = (trimmed.match(/"/g) || []).length;
    if (quoteCount % 2 !== 0) {
        return { valid: false, error: 'Unmatched quotation marks' };
    }

    // Check for balanced parentheses
    let parenDepth = 0;
    for (const char of trimmed) {
        if (char === '(') parenDepth++;
        if (char === ')') parenDepth--;
        if (parenDepth < 0) {
            return { valid: false, error: 'Unmatched closing parenthesis' };
        }
    }
    if (parenDepth > 0) {
        return { valid: false, error: 'Unmatched opening parenthesis' };
    }

    // Check for empty parentheses
    if (/\(\s*\)/.test(trimmed)) {
        return { valid: false, error: 'Empty parentheses not allowed' };
    }

    // Check for lowercase AND, OR, NOT
    const lowercaseOps = /\b(and|or|not)\b/.test(trimmed);
    if (lowercaseOps) {
        return { valid: false, error: 'Boolean operators AND, OR, NOT must be uppercase' };
    }

    // Check for unsupported characters
    const unsupported = /[\[\]{}<>*]/.test(trimmed);
    if (unsupported) {
        const found = trimmed.match(/[\[\]{}<>*]/)?.[0];
        return { valid: false, error: `Unsupported character: ${found}` };
    }

    return { valid: true };
}

/**
 * Parse Boolean query to extract all keywords for display/analysis
 * Returns array of terms (removes operators and parentheses)
 */
export function extractTermsFromBoolean(query: string): string[] {
    if (!query) return [];

    // Remove quoted phrases first (preserve them as single terms)
    const quotedTerms: string[] = [];
    let cleaned = query.replace(/"([^"]+)"/g, (match, term) => {
        quotedTerms.push(term);
        return `__QUOTED_${quotedTerms.length - 1}__`;
    });

    // Remove operators and parentheses
    cleaned = cleaned.replace(/\b(AND|OR|NOT)\b/g, ' ');
    cleaned = cleaned.replace(/[()]/g, ' ');

    // Split by whitespace
    const terms = cleaned.split(/\s+/).filter(t => t.trim());

    // Restore quoted terms
    const result = terms.map(term => {
        const match = term.match(/__QUOTED_(\d+)__/);
        if (match) {
            return quotedTerms[parseInt(match[1])];
        }
        return term;
    });

    return result.filter(t => t.length > 0);
}

/**
 * Get helpful examples for Boolean query syntax
 */
export function getBooleanExamples(): Array<{ query: string; description: string }> {
    return [
        {
            query: '"product manager" AND SaaS',
            description: 'Exact phrase + keyword'
        },
        {
            query: '(AI OR "machine learning") AND startup',
            description: 'Multiple terms with grouping'
        },
        {
            query: 'developer NOT (recruiter OR hiring)',
            description: 'Exclude multiple terms'
        },
        {
            query: '((B2B AND SaaS) OR enterprise) NOT sales',
            description: 'Complex nested grouping'
        }
    ];
}
