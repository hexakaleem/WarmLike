import type { Request, Response, NextFunction } from "express";
import validator from "validator";

/**
 * SECURITY: Input/Output Sanitization
 * Prevents XSS attacks, injection attacks, and data leakage
 */

/**
 * Sensitive fields that should never be exposed in API responses
 */
const SENSITIVE_FIELDS = [
    'password',
    'passwordHash',
    'sessionSecret',
    'stripeSecretKey',
    'stripeApiKey',
    'apiKey',
    'webhookSecret',
    'accessToken',
    'refreshToken',
    'sessionId',
    'resetToken',
];

/**
 * Recursively sanitize a string value
 */
function sanitizeString(value: string): string {
    if (!value) return value;
    // Escape HTML to prevent XSS but preserve forward slashes for URLs
    // validator.escape() escapes: < > & " ' / 
    // We unescape / back to / since it's frequently used in URLs and usually safe in JSON/JS contexts
    return validator.escape(value.trim()).replace(/&#x2F;/g, "/");
}

/**
 * Recursively sanitize an object
 */
function sanitizeObject(obj: any): any {
    if (typeof obj === 'string') {
        return sanitizeString(obj);
    }

    if (Array.isArray(obj)) {
        return obj.map(item => sanitizeObject(item));
    }

    if (obj && typeof obj === 'object' && obj.constructor === Object) {
        const sanitized: any = {};
        for (const [key, value] of Object.entries(obj)) {
            sanitized[key] = sanitizeObject(value);
        }
        return sanitized;
    }

    // Numbers, booleans, null, undefined, etc.
    return obj;
}

/**
 * Middleware to sanitize request inputs
 * Applies to body and query parameters
 */
export function sanitizeInput() {
    return (req: Request, res: Response, next: NextFunction) => {
        try {
            // Sanitize request body
            if (req.body && typeof req.body === 'object') {
                req.body = sanitizeObject(req.body);
            }

            // Sanitize query parameters
            if (req.query && typeof req.query === 'object') {
                req.query = sanitizeObject(req.query);
            }

            next();
        } catch (error) {
            console.error('[Sanitization Error]', error);
            // Don't block the request, but log the error
            next();
        }
    };
}

/**
 * Recursively remove sensitive fields from an object
 */
function removeSensitiveFields(obj: any, depth = 0): any {
    // Prevent infinite recursion
    if (depth > 10) return obj;

    if (Array.isArray(obj)) {
        return obj.map(item => removeSensitiveFields(item, depth + 1));
    }

    if (obj && typeof obj === 'object' && obj.constructor === Object) {
        const sanitized: any = {};
        for (const [key, value] of Object.entries(obj)) {
            // Skip sensitive fields
            if (SENSITIVE_FIELDS.some(field =>
                key.toLowerCase().includes(field.toLowerCase())
            )) {
                continue;
            }
            sanitized[key] = removeSensitiveFields(value, depth + 1);
        }
        return sanitized;
    }

    return obj;
}

/**
 * Middleware to sanitize response data
 * Removes sensitive fields from JSON responses
 */
export function sanitizeResponse() {
    return (req: Request, res: Response, next: NextFunction) => {
        // Intercept res.json
        const originalJson = res.json.bind(res);

        res.json = function (data: any) {
            // Only sanitize if data exists
            if (data) {
                data = removeSensitiveFields(data);
            }

            return originalJson(data);
        };

        next();
    };
}

/**
 * Validate and sanitize email addresses
 */
export function sanitizeEmail(email: string): string | null {
    if (!email || typeof email !== 'string') return null;

    const trimmed = email.trim().toLowerCase();

    if (!validator.isEmail(trimmed)) {
        return null;
    }

    return validator.normalizeEmail(trimmed) || trimmed;
}

/**
 * Validate and sanitize URLs
 */
export function sanitizeUrl(url: string): string | null {
    if (!url || typeof url !== 'string') return null;

    const trimmed = url.trim();

    if (!validator.isURL(trimmed, {
        protocols: ['http', 'https'],
        require_protocol: true
    })) {
        return null;
    }

    return trimmed;
}

/**
 * Strip all HTML tags from a string
 */
export function stripHtml(text: string): string {
    if (!text || typeof text !== 'string') return '';
    return validator.stripLow(text.replace(/<[^>]*>/g, ''));
}
