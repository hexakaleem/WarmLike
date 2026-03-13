import type { Request, Response, NextFunction } from "express";
import { storage } from "../repositories/storage";

const USE_DB_AUDIT = process.env.ENABLE_AUDIT_DB === 'true';

function sanitizeForAudit(body: any): any {
  if (!body || typeof body !== 'object') return body;

  const SENSITIVE_FIELDS = ['password', 'token', 'secret', 'apiKey', 'accessToken', 'card', 'ssn'];
  const sanitized: any = Array.isArray(body) ? [...body] : { ...body };

  for (const field of SENSITIVE_FIELDS) {
    if (field in sanitized) sanitized[field] = '[REDACTED]';
  }

  return sanitized;
}

function truncate(obj: any, maxLen = 1000) {
  try {
    const s = JSON.stringify(obj);
    if (s.length > maxLen) return s.slice(0, maxLen) + '…';
    return s;
  } catch {
    return String(obj);
  }
}

export async function errorLogger(err: any, req: Request, res: Response, _next: NextFunction) {
  try {
    const status = err?.status || err?.statusCode || 500;
    const message = err?.message || 'Internal Server Error';

    // Respond to client (if not already sent)
    if (!res.headersSent) {
      res.status(status).json({ message });
    }

    // Build audit/error entry
    const payload = {
      userId: req.session?.userId || undefined,
      sessionId: req.sessionID || undefined,
      action: `${req.method} ${req.path}`,
      method: req.method,
      path: req.path,
      ipAddress: (req.ip || req.socket.remoteAddress) as string | undefined,
      userAgent: req.get('user-agent') || undefined,
      requestBody: ['POST', 'PUT', 'PATCH'].includes(req.method) ? sanitizeForAudit(req.body) : undefined,
      queryParams: Object.keys(req.query || {}).length > 0 ? req.query : undefined,
      responseStatus: status,
      granted: status < 400,
      durationMs: undefined,
      metadata: {
        stack: err?.stack || undefined,
        errorName: err?.name || undefined,
      },
    };

    // Always output full structured error to console (sanitized) — no truncation
    try {
      console.error('[Error Logger] %s', JSON.stringify(payload, null, 2));
      if (err && err.stack) console.error('[Error Logger] stack:\n%s', err.stack);
    } catch (logErr) {
      console.error('[Error Logger] Failed to stringify payload, fallback to object log', payload, err);
    }

    // Optionally persist to DB if explicitly enabled
    if (USE_DB_AUDIT) {
      storage.createAuditLog(payload as any).catch((e: any) => {
        console.error('[Error Logger] failed to persist audit log', e);
      });
    }
  } catch (middlewareErr) {
    console.error('[Error Logger] middleware failed', middlewareErr);
  }
}
