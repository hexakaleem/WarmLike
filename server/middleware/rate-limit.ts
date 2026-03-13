import type { Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";

/**
 * SECURITY: Subscription-tier-based rate limiting
 * Prevents DDoS attacks, API abuse, and resource exhaustion
 */

import { storage } from "../repositories/storage";

/**
 * DB-backed rate limit store
 * Replaces the default in-memory store to support multiple server instances
 */
class PostgresStore {
    windowMs: number;

    constructor(windowMs: number) {
        this.windowMs = windowMs;
    }

    async increment(key: string) {
        const result = await storage.incrementRateLimit(key, this.windowMs);
        return {
            totalHits: result.count,
            resetTime: result.resetTime
        };
    }

    async decrement(key: string) {
        // Not implemented for basic counting
    }

    async resetKey(key: string) {
        await storage.resetRateLimit(key);
    }
}

/**
 * Rate limiters for different subscription tiers
 */
const rateLimiters = {
    // Free tier: Generous for browsing
    free: rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: 500, // ~33 req/min - plenty for normal use
        message: {
            message: "Rate limit exceeded. Upgrade your subscription for higher limits.",
            upgradeUrl: "/subscription"
        },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => req.session?.isAdmin || false,
        store: new PostgresStore(15 * 60 * 1000),
        validate: false, // Disable double count validation
    }),

    // Owned/Rented tier: Heavy usage allowed
    owned: rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 2000, // ~133 req/min - power users
        message: {
            message: "Rate limit exceeded. Please slow down your requests."
        },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => req.session?.isAdmin || false,
        store: new PostgresStore(15 * 60 * 1000),
        validate: false,
    }),

    // One-time tier: Same as owned
    onetime: rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 2000,
        message: {
            message: "Rate limit exceeded. Please slow down your requests."
        },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => req.session?.isAdmin || false,
        store: new PostgresStore(15 * 60 * 1000),
        validate: false,
    }),

    // Authenticated but no active subscription
    authenticated: rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 750, // ~50 req/min
        message: {
            message: "Rate limit exceeded. Subscribe to a plan for higher limits.",
            upgradeUrl: "/subscription"
        },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => req.session?.isAdmin || false,
        store: new PostgresStore(15 * 60 * 1000),
        validate: false,
    }),

    // Admin: No limits
    admin: rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 10000, // Effectively unlimited
        skip: () => true, // Skip for all (only used for admins)
    })
};

/**
 * Get the appropriate rate limiter based on user's subscription tier
 * This is a simplified version - in production, fetch from subscription service
 */
export async function subscriptionBasedRateLimit(
    req: Request,
    res: Response,
    next: NextFunction
) {
    // Admin bypass
    if (req.session?.isAdmin) {
        return rateLimiters.admin(req, res, next);
    }

    // Not authenticated - use free tier limits
    if (!req.session?.userId) {
        return rateLimiters.free(req, res, next);
    }

    // For now, use authenticated tier
    // TODO: Fetch actual subscription tier from database
    // const subscription = await getSubscriptionContext(req.session.userId);
    // const tier = subscription.tier || 'authenticated';

    const tier = 'authenticated';
    const limiter = rateLimiters[tier as keyof typeof rateLimiters] || rateLimiters.authenticated;

    return limiter(req, res, next);
}

/**
 * Stricter rate limit for sensitive operations (login, password reset, etc.)
 */
export const strictRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 50, // 50 attempts per 15 minutes (relaxed from 5)
    message: {
        message: "Too many attempts. Please try again later."
    },
    handler: (req, res, _next, options) => {
        console.warn(`[RateLimit] Strict limit reached for ${req.ip} on ${req.originalUrl}`);
        res.status(options.statusCode).send(options.message);
    },
    standardHeaders: true,
    legacyHeaders: false,
    // skip: () => true, // Explicitly skip all requests (REMOVED)
    skipSuccessfulRequests: true, // Don't count successful requests
    store: new PostgresStore(15 * 60 * 1000),
    validate: false,
});

/**
 * Rate limit for webhook endpoints (prevent spam)
 */
export const webhookRateLimit = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 200, // 200 webhooks per minute - Stripe can fire many events rapidly
    message: {
        message: "Webhook rate limit exceeded"
    },
    legacyHeaders: false,
    store: new PostgresStore(1 * 60 * 1000),
    validate: false,
});

/**
 * Rate limit for campaign modifications (prevent spam creation/updates)
 * Allow 100 operations per 15 minutes - ample for manual use, protective against scripts
 */
export const campaignRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: {
        message: "Too many campaign operations. Please try again later."
    },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.session?.isAdmin || false,
    store: new PostgresStore(15 * 60 * 1000),
    validate: false,
});
