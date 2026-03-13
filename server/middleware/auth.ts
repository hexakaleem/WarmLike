import type { Request, Response, NextFunction } from "express";

/**
 * SECURITY: Global authentication middleware
 * Replaces 75+ manual authentication checks
 * Ensures all API routes require authentication unless explicitly exempted
 */

export function requireAuth() {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.session?.userId) {
            return res.status(401).json({
                message: "Authentication required",
                redirectUrl: "/login"
            });
        }
        next();
    };
}

/**
 * Check if a path matches any of the public path patterns
 */
function isPublicPath(path: string, publicPaths: string[]): boolean {
    return publicPaths.some(pattern => {
        if (pattern.endsWith('*')) {
            const prefix = pattern.slice(0, -1);
            return path.startsWith(prefix);
        }
        return path === pattern;
    });
}

/**
 * Global authentication middleware that protects all /api/* routes
 * except explicitly public endpoints
 */
export function globalAuthMiddleware(req: Request, res: Response, next: NextFunction) {
    // Skip authentication for public paths
    const publicPaths = [
        '/api/auth/register',
        '/api/auth/login',
        '/api/auth/forgot-password',
        '/api/auth/reset-password',
        '/api/auth/verify-reset-token',
        '/api/payments/stripe/webhook',
        '/api/linkedin/webhook',
        '/api/admin/promote', // Secret-key protected, no login required
    ];

    if (isPublicPath(req.path, publicPaths)) {
        return next();
    }

    // All other /api routes require authentication
    if (req.path.startsWith('/api')) {
        return requireAuth()(req, res, next);
    }

    next();
}

import { storage } from "../repositories/storage";

/**
 * SECURITY: Admin verification middleware
 * Re-validates admin status against the database to ensure revoked access
 * is honored immediately, rather than waiting for session expiration.
 */
export function requireAdmin() {
    return async (req: Request, res: Response, next: NextFunction) => {
        if (!req.session?.userId) {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        // Re-fetch user from DB to verify admin status is still valid
        const user = await storage.getUser(req.session.userId);

        if (!user || !user.isAdmin) {
            // Update session state to reflect reality
            if (req.session) {
                req.session.isAdmin = false;
            }

            return res.status(403).json({
                message: "Administrator access required"
            });
        }

        // Sync session state if it was somehow desynced
        req.session.isAdmin = true;
        next();
    };
}
