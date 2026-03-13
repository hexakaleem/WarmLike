# WarmLike - LinkedIn Auto-Reaction SaaS Platform

## Overview

WarmLike is a B2B SaaS platform that automates LinkedIn post reactions for users' company pages and personal profiles. Users create campaigns that monitor LinkedIn feeds and automatically react to matching posts using their own LinkedIn accounts or admin-managed virtual accounts.

**Core Features:**
- Automated reaction campaigns with customizable post filters (keywords, language, author attributes, engagement metrics)
- Multi-account support: owned LinkedIn accounts, company pages, and admin-managed virtual rented accounts
- Subscription tiers with enforced limits on campaigns, accounts, and daily reactions
- 3-tier MLM affiliate program (15%/10%/5% commissions)
- Admin moderation workflow for virtual account campaigns
- Real-time analytics, webhook integrations, and email notifications
- 14-day free trial for first-time subscribers

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend

- **Framework**: React 18 with TypeScript, bundled via Vite
- **Routing**: Wouter (lightweight client-side router)
- **State Management**: TanStack Query (React Query v5) for all server state; no global client-side state store
- **UI Library**: shadcn/ui components built on Radix UI primitives with Tailwind CSS v4
- **Forms**: React Hook Form + Zod validation
- **Animations**: Framer Motion
- **Charts**: Recharts
- **Key Pages** (~18 total): Dashboard, Profile Campaigns, Page Campaigns, Personal Accounts, Virtual Accounts, Feeds, Filters/Targets, Subscription, Statistics, Settings, Admin, Affiliate, Referral, Smart Connect, Auto Reply, Integrations, Pages Management

The frontend lives in `client/src/` and uses path aliases: `@/` maps to `client/src/`, `@shared/` maps to `shared/`.

### Backend

- **Runtime**: Node.js with TypeScript (ES modules, `"type": "module"`)
- **Framework**: Express.js 4.x
- **Key Files**:
  - `server/index.ts` — App bootstrap, session setup, middleware registration
  - `server/routes.ts` — Primary API routes (~4,400 lines)
  - `server/routes/feeds.ts` and `server/routes/filters.ts` — Modular sub-routers
  - `server/routes/admin.ts` — Admin-only routes
  - `server/repositories/storage.ts` — Database access layer (~1,400 lines)
  - `server/services/campaign-scheduler.service.ts` — Background campaign executor
  - `server/services/linkedin.service.ts` — Unipile API interaction
  - `server/services/work-processor.service.ts` — Per-campaign post processing
  - `server/services/reaction-limit.service.ts` — Daily reaction limit enforcement
  - `server/services/subscription.service.ts` — Server-only subscription/entitlements logic
  - `server/services/email.ts` — Resend email integration
  - `server/middleware/` — Auth, rate limiting, ownership, sanitization, audit logging, subscription enforcement

**Background Scheduler**: Runs every 15/30/60 minutes per campaign frequency. Uses a slot/unit system — each LinkedIn account has 4 execution units per hour. Campaigns consume units based on frequency (M15 = 4 units, M30 = 2 units, M60 = 1 unit).

**LinkedIn URL Handling**: Feed URLs are normalized; LinkedIn Search URLs are parsed into structured `LinkedInSearchParams` and reconstructed into Unipile's classic API format.

**Campaign Account Enforcement**: Campaigns must have an explicitly assigned `linkedinAccountId` or `virtualAccountId`. No pool borrowing — campaigns without an account are skipped.

### Data Storage

- **Database**: PostgreSQL via Neon serverless (`@neondatabase/serverless`)
- **ORM**: Drizzle ORM with `drizzle-zod` for schema-derived Zod validators
- **Schema Location**: `shared/schema.ts` (shared between frontend and backend)
- **Migrations**: `drizzle-kit push` (schema push, not migration files)

**Key Tables**:
| Table | Purpose |
|-------|---------|
| `users` | User accounts with auth, trial, grace period tracking |
| `sessions` | Express session store (PostgreSQL-backed) |
| `campaigns` | Automation campaigns with status state machine |
| `feeds` | LinkedIn search feed configurations (one campaign → many feeds) |
| `filterTemplates` / `filters` | Post targeting filter rules |
| `ownedLinkedinAccounts` | User-connected LinkedIn accounts via Unipile |
| `linkedinPages` | Company pages for reacting as organization |
| `pageAdminLinks` | Verification links between accounts and pages |
| `virtualAccountsPool` | Admin-managed LinkedIn accounts for rented campaigns |
| `rentedAccountRequests` | Requests for virtual accounts (optional campaign link) |
| `accountRequests` | Legacy account request tracking |
| `campaignChangeRequests` | Moderation queue for virtual campaign edits |
| `reactionLogs` | Per-reaction activity log |
| `subscriptions` | Stripe subscription records |
| `plans` | Custom admin-managed plans |
| `affiliates`, `referrals`, `affiliateCommissions`, `affiliatePayouts` | MLM affiliate system |
| `passwordResetTokens` | Password reset flow |
| `auditLogs` | Security audit trail |
| `webhooks`, `processedEvents` | Webhook delivery and deduplication |
| `rateLimits` | DB-backed rate limit counters |

**Account Deduplication**: Multi-tier system using `personUrn`, normalized profile URL, and `unipileAccountId` to prevent duplicate connections.

**Virtual Account Reserve Period**: Virtual accounts stay assigned to users for 14 days after all campaigns are deleted/inactive before returning to the pool.

### Authentication and Authorization

- **Sessions**: `express-session` with `connect-pg-simple` PostgreSQL store; HTTP-only cookies; secure in production
- **Password Hashing**: bcrypt
- **OAuth**: Google OAuth (passport-google-oauth20)
- **Bot Protection**: reCAPTCHA v3
- **Global Auth Middleware** (`server/middleware/auth.ts`): Protects all `/api/*` routes; explicit public path whitelist
- **Ownership Middleware** (`server/middleware/ownership.ts`): Ensures users only access their own resources
- **Admin Access**: `isAdmin` flag on user record; admin routes use separate `EnvConfig.adminSecretKey` for promotion
- **Rate Limiting** (`server/middleware/rate-limit.ts`): Subscription-tier-based, DB-backed (PostgreSQL store for multi-instance support)
- **Input Sanitization** (`server/middleware/sanitize.ts`): HTML escaping via `validator` library; sensitive field stripping from responses
- **Audit Logging** (`server/middleware/audit.ts`): Comprehensive request/response audit trail stored in `auditLogs` table

### Subscription System

**Tiers**: `free | personal | company | onetime | custom`

| Tier | Price | Campaigns | Accounts | Daily Reactions |
|------|-------|-----------|----------|-----------------|
| free | $0 | Unlimited (no execution) | 0 | 0 |
| personal | $49/mo | 4 | 1 owned (personal profile) | 1000 |
| company | $99/mo | 4 | 1 owned + 1 virtual (company pages) | 1000 |
| onetime | $499 lifetime | 4 | 1 owned | 1000 |
| custom | Admin-set | Unlimited | Unlimited | Unlimited |

- Subscription logic is split: `shared/subscription.ts` (shared types/calculations) and `server/services/subscription.service.ts` (server-only pricing/entitlements details, never exposed to client)
- `server/middleware/subscription-middleware.ts` enforces limits on campaign creation, account connections, and rented account requests
- Multiple subscriptions are additive (aggregated entitlements)
- Admin users get unlimited entitlements (`-1` = unlimited, avoids JSON serialization issues with `Infinity`)
- `ReactionLimitService` tracks and enforces daily reaction limits using `reactionLogs` table

### Campaign Moderation Workflow

Virtual rented campaigns go through a multi-step approval flow:
1. User creates campaign → status: `pending_approval`
2. Admin approves → status: `pending_account` (virtual account assigned)
3. User sets up company page → status: `page_setup`
4. Admin verifies page link → status: `active`

Campaign edits for virtual campaigns create `campaignChangeRequests` for admin review.

### Environment Configuration

`server/env.ts` provides live/dev environment separation based on `REPLIT_DEPLOYMENT=1`. Stripe, PayPal, and admin keys have separate live/dev variants (e.g., `LIVE_STRIPE_SECRET_KEY` vs `DEV_STRIPE_SECRET_KEY`).

## External Dependencies

### LinkedIn Integration — Unipile API
- Used for: fetching LinkedIn feed posts, applying reactions, connecting LinkedIn accounts
- Account connection via OAuth URL from Unipile; webhooks for connection status
- DSN retrieved per account from storage (`getUnipileDsn`)
- LinkedIn search URLs are parsed and converted to Unipile's `classic` API format

### Payments — Stripe
- Subscriptions: monthly recurring and one-time lifetime payments
- Webhook handler: `POST /api/payments/stripe/webhook` (raw body, unprotected from auth middleware)
- Separate price IDs per environment (live vs dev)
- Defensive initialization: Stripe client only created if secret key exists

### Payments (Secondary) — PayPal
- `@paypal/paypal-server-sdk` included as alternative payment method
- Configured via `LIVE_PAYPAL_CLIENT_ID` / `DEV_PAYPAL_CLIENT_ID`

### Email — Resend
- Transactional emails: account approval/rejection, password reset, email verification
- Supports direct `RESEND_API_KEY` env var or Replit Connector API as fallback
- From address: `contact@warmlike.com`

### Language Detection — LibreTranslate
- Self-hosted instance at `LIBRETRANSLATE_HOST` (default: `http://65.108.253.194:5000`)
- Used to detect post language for campaign filters
- 2-second timeout; failures are non-blocking

### Analytics — Google Tag Manager
- GTM container `GTM-K96HHFR7` embedded in `client/index.html`

### Database — Neon Serverless PostgreSQL
- `@neondatabase/serverless` with WebSocket support (`ws` package)
- Connection via `DATABASE_URL` or individual `PG*` env vars
- Session table: `sessions` (must be pre-created; `createTableIfMissing: false`)

### Required Environment Variables
```
DATABASE_URL              # PostgreSQL connection string
SESSION_SECRET            # Express session secret (required, no fallback)
RESEND_API_KEY            # Email sending
DEV_STRIPE_SECRET_KEY     # Stripe (dev)
LIVE_STRIPE_SECRET_KEY    # Stripe (production)
DEV_VITE_STRIPE_PUBLIC_KEY
LIVE_VITE_STRIPE_PUBLIC_KEY
DEV_STRIPE_PRICE_OWNED / RENTED / ONETIME
LIVE_STRIPE_PRICE_OWNED / RENTED / ONETIME
DEV_STRIPE_WEBHOOK_SECRET / LIVE_STRIPE_WEBHOOK_SECRET
ADMIN_SECRET_KEY          # For /api/admin/promote endpoint (min 16 chars in production)
LIBRETRANSLATE_HOST       # Language detection service
LIBRETRANSLATE_API_KEY
REPLIT_DEPLOYMENT         # Set to '1' in production to activate live credentials
```