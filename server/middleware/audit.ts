import type { Request, Response, NextFunction } from "express";
import type { IStorage } from "../repositories/storage";

/**
 * SECURITY: Comprehensive Audit Logging
 * Tracks all API access for security, compliance, and forensics
 * Required for GDPR, SOC 2, and security incident response
 */

interface AuditLogEntry {
    userId?: string;
    sessionId?: string;
    action: string;
    method?: string;
    path?: string;
    resourceType?: string;
    resourceId?: string;
    ipAddress?: string;
    userAgent?: string;
    requestBody?: any;
    queryParams?: any;
    responseStatus: number;
    granted: boolean;
    denialReason?: string;
    durationMs?: number;
    metadata?: any;
}

/**
 * Extract resource type and ID from request path
 */
function extractResourceInfo(path: string): { type?: string; id?: string } {
    // Pattern: /api/{resourceType}/{id}
    const match = path.match(/^\/api\/([^/]+)(?:\/([^/]+))?/);
    if (!match) return {};

    const segments = match[1];
    const id = match[2];

    // Map plural API paths to resource types
    const resourceTypeMap: Record<string, string> = {
        'campaigns': 'campaign',
        'linkedin-accounts': 'account',
        'linkedin-pages': 'page',
        'filters': 'filter',
        'subscriptions': 'subscription',
        'users': 'user',
    };

    return {
        type: resourceTypeMap[segments] || segments,
        id: id && !['me', 'stats', 'availability'].includes(id) ? id : undefined
    };
}

/**
 * Sanitize request body for audit log (remove sensitive data)
 */
function sanitizeForAudit(body: any): any {
    if (!body || typeof body !== 'object') return body;

    const SENSITIVE_FIELDS = ['password', 'token', 'secret', 'apiKey', 'accessToken'];
    const sanitized = { ...body };

    for (const field of SENSITIVE_FIELDS) {
        if (field in sanitized) {
            sanitized[field] = '[REDACTED]';
        }
    }

    return sanitized;
}

/**
 * Create audit log middleware
 * Logs all API requests with access control decisions
 */
export function auditLog(storage: IStorage) {
    return async (req: Request, res: Response, next: NextFunction) => {
        const startTime = Date.now();
        const userId = req.session?.userId;
        const sessionId = req.sessionID;

        // Extract resource information
        const { type: resourceType, id: resourceId } = extractResourceInfo(req.path);

        // Capture response details
        let responseStatus = 200;
        let granted = true;
        let denialReason: string | undefined;

        // Intercept response to capture status
        const originalSend = res.send.bind(res);
        const originalJson = res.json.bind(res);

        res.send = function (data: any) {
            responseStatus = res.statusCode;
            granted = responseStatus < 400;

            // Try to extract denial reason from error responses
            if (!granted && typeof data === 'string') {
                try {
                    const parsed = JSON.parse(data);
                    denialReason = parsed.message || parsed.error;
                } catch {
                    denialReason = data;
                }
            }

            return originalSend(data);
        };

        res.json = function (data: any) {
            responseStatus = res.statusCode;
            granted = responseStatus < 400;

            if (!granted && data) {
                denialReason = data.message || data.error;
            }

            return originalJson(data);
        };

        // Log after response is sent
        res.on('finish', async () => {
            try {
                const durationMs = Date.now() - startTime;

                const auditEntry: AuditLogEntry = {
                    userId: userId || undefined,
                    sessionId,
                    action: `${req.method} ${req.path}`,
                    method: req.method,
                    path: req.path,
                    resourceType,
                    resourceId,
                    ipAddress: (req.ip || req.socket.remoteAddress),
                    userAgent: req.get('user-agent'),
                    requestBody: ['POST', 'PUT', 'PATCH'].includes(req.method)
                        ? sanitizeForAudit(req.body)
                        : undefined,
                    queryParams: Object.keys(req.query).length > 0 ? req.query : undefined,
                    responseStatus,
                    granted,
                    denialReason,
                    durationMs,
                    metadata: {
                        referer: req.get('referer'),
                        origin: req.get('origin'),
                    }
                };

                // Store audit log asynchronously (don't block response)
                await storage.createAuditLog(auditEntry).catch((error: any) => {
                    console.error('[Audit Log Error]', error);
                });
            } catch (error) {
                console.error('[Audit Middleware Error]', error);
            }
        });

        next();
    };
}

/**
 * Log specific security events
 */
export async function logSecurityEvent(
    storage: IStorage,
    event: {
        userId?: string;
        action: string;
        granted: boolean;
        reason?: string;
        metadata?: any;
    }
) {
    try {
        await storage.createAuditLog({
            ...event,
            responseStatus: event.granted ? 200 : 403,
            denialReason: event.reason,
        });
    } catch (error) {
        console.error('[Security Event Log Error]', error);
    }
}

/**
 * Log permission denied events
 */
export async function logPermissionDenied(
    storage: IStorage,
    userId: string,
    resource: string,
    action: string,
    reason: string
) {
    await logSecurityEvent(storage, {
        userId,
        action: `DENIED: ${action} on ${resource}`,
        granted: false,
        reason,
        metadata: { resource, action }
    });
}

/**
 * Log authentication failures
 */
export async function logAuthFailure(
    storage: IStorage,
    attempt: {
        username?: string;
        email?: string;
        ipAddress?: string;
        reason: string;
    }
) {
    await logSecurityEvent(storage, {
        action: 'AUTH_FAILURE',
        granted: false,
        reason: attempt.reason,
        metadata: attempt
    });
}
