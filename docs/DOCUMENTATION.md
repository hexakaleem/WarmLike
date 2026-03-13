# WarmLike - LinkedIn Auto-Reaction SaaS Platform

## Complete Project Documentation

*Last Updated: December 30, 2025*

---

## Table of Contents

1. [Executive Overview](#1-executive-overview)
2. [Architecture](#2-architecture)
3. [Database Schema](#3-database-schema)
4. [Backend API Reference](#4-backend-api-reference)
5. [Storage Layer](#5-storage-layer)
6. [Frontend Pages & Components](#6-frontend-pages--components)
7. [Authentication & Authorization](#7-authentication--authorization)
8. [Payments & Billing (Stripe)](#8-payments--billing-stripe)
9. [Affiliate & MLM System](#9-affiliate--mlm-system)
10. [LinkedIn Integration (Unipile)](#10-linkedin-integration-unipile)
11. [LinkedIn Pages & Admin Management](#11-linkedin-pages--admin-management)
12. [Virtual Rented Accounts System](#12-virtual-rented-accounts-system)
13. [Scheduler & Background Jobs](#13-scheduler--background-jobs)
14. [Campaign Moderation System](#14-campaign-moderation-system)
15. [Email System](#15-email-system)
16. [Environment Variables](#16-environment-variables)
17. [Development & Deployment](#17-development--deployment)

---

## 1. Executive Overview

### Platform Purpose
WarmLike is a B2B SaaS application that automates LinkedIn post reactions for users' LinkedIn company pages. It allows users to create campaigns to react to posts from custom LinkedIn feeds using their own or rented accounts.

### Key Features
- **Campaign Management**: Create automated reaction campaigns with customizable settings
- **Multi-Account Support**: Connect owned LinkedIn accounts or request virtual rented accounts
- **LinkedIn Pages Management**: React as company pages or personal profiles
- **Advanced Filtering**: Filter posts by keywords, language, author attributes, and engagement metrics
- **Subscription Tiers**: Flexible plans (Owned, Rented, One-time, Custom)
- **14-Day Free Trial**: Available for first-time subscribers
- **3-Tier MLM Affiliate Program**: 15%/10%/5% commission structure
- **Admin Moderation System**: Approve/reject campaigns and rented account requests
- **Virtual Account Pool**: Admin-managed LinkedIn accounts for virtual rented campaigns
- **Real-time Analytics**: Track reaction success rates and campaign performance
- **Webhook Integration**: Custom webhook notifications for campaign events

### Tech Stack
- **Backend**: Node.js + Express.js + TypeScript
- **Frontend**: React 18 + Vite + TypeScript
- **UI Components**: shadcn/ui + Radix UI + Tailwind CSS
- **State Management**: TanStack Query (React Query v5)
- **Routing**: Wouter (frontend), Express Router (backend)
- **Database**: PostgreSQL (Neon serverless) + Drizzle ORM
- **Authentication**: Session-based (express-session + connect-pg-simple)
- **Payments**: Stripe (subscriptions + one-time payments)
- **LinkedIn API**: Unipile integration
- **Email**: Resend
- **Forms**: React Hook Form + Zod validation
- **Animations**: Framer Motion
- **Icons**: Lucide React + React Icons

---

## 2. Architecture

### Directory Structure

```
/
├── server/                 # Backend Express application
│   ├── index.ts           # Server entry point, middleware setup
│   ├── routes.ts          # All API route handlers (4379 lines)
│   ├── storage.ts         # Database abstraction layer (IStorage interface)
│   ├── scheduler.ts       # Campaign execution scheduler
│   ├── email.ts           # Email service (Resend integration)
│   ├── subscription-middleware.ts  # Subscription paywall middleware
│   ├── db.ts              # Drizzle database instance
│   └── vite.ts            # Vite dev server integration
│
├── client/                 # Frontend React application
│   └── src/
│       ├── App.tsx        # Main app component, routing
│       ├── pages/         # Page components (18 pages)
│       ├── components/    # Reusable UI components
│       ├── hooks/         # Custom React hooks
│       └── lib/           # Utilities (queryClient, etc.)
│
├── shared/                 # Shared code between frontend/backend
│   ├── schema.ts          # Drizzle ORM schema + Zod validation (437 lines)
│   └── subscription.ts    # Subscription tier definitions + entitlements
│
├── drizzle.config.ts      # Drizzle Kit configuration
├── package.json           # Dependencies + scripts
├── tsconfig.json          # TypeScript configuration
├── vite.config.ts         # Vite configuration
└── tailwind.config.ts     # Tailwind CSS configuration
```

### Data Flow

```
[Browser] 
    ↓ HTTP Request
[Express Server (server/index.ts)]
    ↓ Session middleware (express-session)
    ↓ Route handler (server/routes.ts)
    ↓ Storage interface (server/storage.ts)
    ↓ Drizzle ORM
[PostgreSQL Database (Neon)]
```

### Frontend-Backend Communication

```typescript
// Frontend uses TanStack Query with custom queryClient
// Queries: GET requests via default fetcher
const { data } = useQuery({ queryKey: ["/api/campaigns"] });

// Mutations: POST/PATCH/DELETE via useMutation
const mutation = useMutation({
  mutationFn: (data) => fetch("/api/campaigns", { 
    method: "POST", 
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json" }
  }),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
  }
});
```

### Background Scheduler

```
[Scheduler (server/scheduler.ts)]
    ↓ Every 60 seconds
    ↓ Get active campaigns
    ↓ Check frequency (15/30/60 min)
    ↓ Fetch posts via Unipile
    ↓ Apply filters
    ↓ Execute reactions
    ↓ Log results
[Reaction Logs Database]
```

---

## 3. Database Schema

### Location: `shared/schema.ts` (437 lines)

### Core Tables

#### Users (`users`)
Stores user account information, authentication, subscription status, and affiliate references.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| username | text | Unique username (nullable) |
| password | text | bcrypt hashed password (nullable for OAuth) |
| email | text | Unique email address |
| firstName | text | User's first name (nullable) |
| lastName | text | User's last name (nullable) |
| profileImageUrl | text | Avatar URL (nullable) |
| authProvider | text | Auth method: "local", "google", "github", "replit" |
| isAdmin | boolean | Admin role flag (default: false) |
| subscriptionTier | text | Current plan: "free"/"owned"/"rented"/"onetime"/"custom" |
| subscriptionStatus | text | Status: "active"/"inactive" (default: "inactive") |
| stripeCustomerId | text | Stripe customer ID (nullable) |
| paypalSubscriptionId | text | PayPal subscription ID (nullable, legacy) |
| webhookUrl | text | Custom webhook endpoint (nullable) |
| referredByAffiliateId | varchar | MLM referral chain tracking (nullable) |
| trialRedeemed | boolean | True if user has used 14-day trial (default: false) |
| createdAt | timestamp | Account creation date |
| updatedAt | timestamp | Last modified date |

#### Subscriptions (`subscriptions`)
Supports multiple concurrent subscriptions per user with quantity-based slots.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| plan | text | Plan type: "owned"/"rented"/"onetime" |
| gateway | text | Payment gateway: "stripe" (only Stripe supported) |
| gatewaySubscriptionId | text | External subscription ID (Stripe sub_xxx) |
| status | text | "active"/"cancelled"/"expired"/"past_due"/"trialing" |
| quantity | integer | Number of slots (default: 1) |
| isTrialSubscription | boolean | Whether started as trial (default: false) |
| currentPeriodStart | timestamp | Billing period start |
| currentPeriodEnd | timestamp | Billing period end |
| cancelAtPeriodEnd | boolean | Scheduled cancellation (default: false) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

**Entitlement Calculation**: 
- Each "owned" or "onetime" slot = 4 campaigns + 4 owned accounts
- Each "rented" slot = 4 campaigns + 4 rented account requests
- Aggregated across all active subscriptions

#### Campaigns (`campaigns`)
Automated reaction campaigns with filter templates and scheduling.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| name | text | Campaign name |
| feedUrl | text | LinkedIn feed URL to monitor |
| linkedinAccountId | varchar | FK to linkedinAccounts.id (nullable, set null on delete) |
| reactActorType | text | "profile" or "organization" (default: "profile") |
| reactAsActorUrn | text | URN of entity performing reactions (nullable) |
| reactAsPageId | varchar | FK to linkedinPages.id when reacting as organization |
| linkedinPageId | varchar | DEPRECATED: Legacy page reference |
| pageUrn | text | DEPRECATED: Cached page URN |
| reactionType | text | "like"/"celebrate"/"love"/"support"/"insightful"/"curious" |
| frequency | integer | Execution interval in minutes: 15/30/60 |
| filterTemplateId | varchar | FK to filterTemplates.id (nullable, set null) |
| status | text | "active"/"paused"/"under_moderation"/"rejected"/"pending_approval" |
| accountSource | text | "owned"/"user_rented"/"virtual_rented" (default: "owned") |
| approvalStatus | text | null/"pending"/"approved"/"rejected" (for virtual rented) |
| approvalSubmittedAt | timestamp | When submitted for approval (nullable) |
| approvedAt | timestamp | When approved (nullable) |
| approvedBy | varchar | FK to users.id - admin who approved (nullable) |
| approvalNotes | text | Admin notes on approval/rejection (nullable) |
| virtualAccountId | varchar | FK to virtualAccountsPool.id (nullable, set null) |
| lastRunAt | timestamp | Last execution timestamp (nullable) |
| nextRunAt | timestamp | Scheduled next execution (nullable) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

#### LinkedIn Accounts (`linkedinAccounts`)
Connected LinkedIn accounts (owned by user or rented from pool).

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| accountType | text | "owned" or "rented" |
| unipileAccountId | text | Unipile API account ID (nullable) |
| displayName | text | LinkedIn display name |
| headline | text | LinkedIn headline (for rented accounts) |
| profileUrl | text | Original LinkedIn profile URL |
| profileUrlNormalized | text | Normalized URL for deduplication |
| personUrn | text | LinkedIn person URN (e.g., urn:li:person:...) |
| status | text | "active"/"disconnected"/"pending"/"error" (default: "active") |
| isAssigned | boolean | For rented accounts: assignment status (default: false) |
| requestId | varchar | FK to accountRequests (nullable) |
| targetCompanyPageUrl | text | For rented: user's company page URL (nullable) |
| targetPageUrn | text | For rented: extracted organization URN (nullable) |
| setupStatus | text | "none"/"pending_page"/"pending_follow"/"pending_admin"/"completed" |
| createdAt | timestamp | Creation date |

**Deduplication**: Uses personUrn (primary), profileUrlNormalized, and unipileAccountId to prevent duplicate account connections.

#### LinkedIn Pages (`linkedinPages`)
Company pages that can be used for reactions.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| pageUrn | text | LinkedIn page URN (urn:li:organization:...) |
| pageName | text | Company page name |
| pageUrl | text | LinkedIn company page URL |
| companyId | text | Extracted company ID from pageUrn (nullable) |
| adminAccountIds | text[] | DEPRECATED: Legacy admin list (default: []) |
| isVerified | boolean | True if at least one admin verified (default: false) |
| primaryAdminAccountId | varchar | FK to linkedinAccounts.id (nullable, set null) |
| virtualAccountId | varchar | FK to virtualAccountsPool.id (nullable, set null) |
| virtualAdminStatus | text | null/"pending_follow"/"pending_admin"/"verified"/"error" |
| virtualFollowAttemptedAt | timestamp | When follow was attempted (nullable) |
| virtualFollowError | text | Error message if follow failed (nullable) |
| adminVerifiedAt | timestamp | When admin role verified (nullable) |
| verificationError | text | Error message if verification failed (nullable) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

#### Page Admin Links (`pageAdminLinks`)
Tracks which accounts (owned or virtual) have admin access to which pages.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| pageId | varchar | FK to linkedinPages.id (cascade delete) |
| linkedinAccountId | varchar | FK to linkedinAccounts.id (nullable, cascade delete) |
| virtualAccountId | varchar | FK to virtualAccountsPool.id (nullable, cascade delete) |
| role | text | "content_admin"/"super_admin" (default: "content_admin") |
| isVirtual | boolean | True if using virtual account (default: false) |
| followStatus | text | "not_following"/"following"/"pending"/"error" |
| followAttemptedAt | timestamp | When follow was attempted (nullable) |
| followError | text | Error message if follow failed (nullable) |
| adminVerified | boolean | True if admin role confirmed (default: false) |
| adminVerifiedAt | timestamp | When verified (nullable) |
| verificationError | text | Error message if verification failed (nullable) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

**Note**: Either linkedinAccountId OR virtualAccountId should be set, not both.

#### Filter Templates (`filterTemplates`)
Reusable content filtering rules for campaigns.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| name | text | Template name |
| language | text | Language code (e.g., "en", "fr") (nullable) |
| keywords | text[] | Required keywords (default: []) |
| negativeKeywords | text[] | Excluded keywords (default: []) |
| authorLocations | text[] | Author location filters (default: []) |
| authorTitleKeywords | text[] | Author job title filters (default: []) |
| authorPositionKeywords | text[] | Author seniority filters (default: []) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

**Note**: Language filtering is applied in post-processing as LinkedIn's classic API doesn't support language filters directly.

#### Virtual Accounts Pool (`virtualAccountsPool`)
Admin-managed LinkedIn accounts for virtual rented campaigns.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| unipileAccountId | text | Unipile account ID for API calls |
| displayName | text | LinkedIn display name |
| profileUrl | text | LinkedIn profile URL (nullable) |
| personUrn | text | LinkedIn person URN (nullable) |
| status | text | "available"/"assigned"/"maintenance"/"error" (default: "available") |
| assignedCampaignId | varchar | Currently assigned campaign ID (nullable, no FK) |
| assignedUserId | varchar | FK to users.id (nullable, set null on delete) |
| assignedAt | timestamp | When assigned (nullable) |
| notes | text | Admin notes about account (nullable) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

#### Reaction Logs (`reactionLogs`)
Audit trail of all reaction attempts.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| campaignId | varchar | FK to campaigns.id (cascade delete) |
| linkedinPostId | text | LinkedIn post ID |
| linkedinPostUrl | text | LinkedIn post URL (nullable) |
| reactionType | text | Reaction type applied |
| success | boolean | True if reaction succeeded |
| errorMessage | text | Error details if failed (nullable) |
| reactedAt | timestamp | Execution timestamp (default: now) |

#### Account Requests (`accountRequests`)
User requests for rented accounts (legacy system, being replaced by virtual accounts).

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| companyPageUrl | text | Company page URL |
| campaignName | text | Optional campaign name (nullable) |
| proposedFeedUrl | text | Target feed URL for moderation (nullable) |
| notes | text | User notes (nullable) |
| status | text | "pending"/"approved"/"rejected" (default: "pending") |
| adminResponse | text | Admin response message (nullable) |
| allocatedAccountId | varchar | FK to linkedinAccounts.id (nullable) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

#### Rented Account Requests (`rentedAccountRequests`)
Simplified rented account request system.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| campaignId | varchar | FK to campaigns.id (nullable, set null on delete) |
| status | text | "pending"/"approved"/"rejected" (default: "pending") |
| notes | text | Request notes (nullable) |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

#### Campaign Change Requests (`campaignChangeRequests`)
Pending changes to existing campaigns requiring admin approval.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| campaignId | varchar | FK to campaigns.id (cascade delete) |
| pendingFeedUrl | text | Proposed new feed URL (nullable) |
| pendingReactAsActorUrn | text | Proposed new actor URN (nullable) |
| pendingFilterTemplateId | varchar | FK to filterTemplates.id (nullable, set null) |
| pendingLinkedinAccountId | varchar | FK to linkedinAccounts.id (nullable, set null) |
| pendingStatus | text | Proposed status change (nullable) |
| status | text | "pending"/"approved"/"rejected" (default: "pending") |
| createdAt | timestamp | Creation date |
| updatedAt | timestamp | Last modified date |

### Affiliate Tables

#### Affiliates (`affiliates`)
Affiliate program enrollment and earnings tracking.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (unique, cascade delete) |
| affiliateCode | varchar(20) | Unique referral code |
| paypalEmail | text | PayPal payout email (nullable) |
| totalEarnings | integer | Lifetime earnings in cents (default: 0) |
| pendingEarnings | integer | Unpaid earnings in cents (default: 0) |
| paidEarnings | integer | Paid out earnings in cents (default: 0) |
| totalReferrals | integer | Count of referrals (default: 0) |
| createdAt | timestamp | Join date |

#### Referrals (`referrals`)
Tracks the referral chain for MLM commission calculation.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| affiliateId | varchar | FK to affiliates.id (cascade delete) |
| referredUserId | varchar | FK to users.id (unique, cascade delete) |
| level | integer | MLM level: 1/2/3 |
| converted | boolean | True if referred user subscribed (default: false) |
| createdAt | timestamp | Referral date |

#### Affiliate Commissions (`affiliateCommissions`)
Individual commission records from referral transactions.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| affiliateId | varchar | FK to affiliates.id (cascade delete) |
| referralId | varchar | FK to referrals.id (cascade delete) |
| transactionId | varchar | Stripe payment intent ID |
| transactionAmount | integer | Original payment amount in cents |
| commissionAmount | integer | Commission earned in cents |
| commissionRate | text | Rate description (e.g., "15% (Level 1)") |
| level | integer | MLM level: 1/2/3 |
| status | text | "pending"/"approved"/"paid" (default: "pending") |
| createdAt | timestamp | Commission date |

#### Affiliate Payouts (`affiliatePayouts`)
Payout requests and processing records.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| affiliateId | varchar | FK to affiliates.id (cascade delete) |
| amount | integer | Payout amount in cents |
| paypalEmail | text | Destination PayPal email |
| status | text | "pending"/"processed"/"cancelled" (default: "pending") |
| paypalTransactionId | text | PayPal transaction ID (nullable) |
| adminNote | text | Admin processing notes (nullable) |
| requestedAt | timestamp | When requested (default: now) |
| processedAt | timestamp | When processed (nullable) |
| createdAt | timestamp | Creation date |

### Authentication Tables

#### Password Reset Tokens (`passwordResetTokens`)
One-time tokens for password reset flow.

| Column | Type | Description |
|--------|------|-------------|
| id | varchar (UUID) | Primary key |
| userId | varchar | FK to users.id (cascade delete) |
| token | text | Unique reset token |
| expiresAt | timestamp | Token expiration time |
| usedAt | timestamp | When token was used (nullable) |
| createdAt | timestamp | Creation date |

#### Sessions (`sessions`)
Express session storage for authentication.

| Column | Type | Description |
|--------|------|-------------|
| sid | varchar | Primary key (session ID) |
| sess | jsonb | Session data (user ID, isAdmin, etc.) |
| expire | timestamp | Session expiration time |

**Index**: `IDX_session_expire` on expire column for efficient cleanup.

---

## 4. Backend API Reference

### Location: `server/routes.ts` (4379 lines)

### Authentication Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | Public | Create new user account (with reCAPTCHA) |
| POST | `/api/auth/login` | Public | Authenticate user, create session |
| POST | `/api/auth/logout` | Required | End user session |
| GET | `/api/auth/me` | Required | Get current authenticated user |
| POST | `/api/auth/forgot-password` | Public | Send password reset email |
| POST | `/api/auth/reset-password` | Public | Complete password reset with token |
| GET | `/api/auth/verify-reset-token` | Public | Validate reset token |

**Register Request**:
```typescript
{
  username: string;
  email: string;
  password: string;
  captchaToken?: string; // Google reCAPTCHA v3 token
  referralCode?: string; // Affiliate referral code
}
```

**Login Request**:
```typescript
{
  username: string;
  password: string;
  captchaToken?: string;
}
```

### Subscription Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/subscription` | Required | Get user's primary subscription (deprecated) |
| GET | `/api/subscription/entitlements` | Required | Get aggregated entitlements from all subscriptions |

**Entitlements Response**:
```typescript
{
  tier: "free" | "owned" | "rented" | "onetime" | "custom";
  isActive: boolean;
  campaignCount: number;
  ownedAccountCount: number;
  rentedAccountCount: number;
  entitlements: SubscriptionEntitlements; // Legacy single-tier
  aggregatedEntitlements: AggregatedEntitlements; // Multi-subscription aggregate
  subscriptions: SubscriptionItem[]; // All active subscriptions
}
```

### Payment Endpoints (Stripe Only)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/payments/stripe/create-checkout-session` | Required | Create Stripe checkout for subscription |
| POST | `/api/payments/stripe/create-portal-session` | Required | Create customer portal session |
| GET | `/api/payments/stripe/billing-history` | Required | Get invoice history |
| POST | `/api/payments/stripe/webhook` | Public | Stripe webhook handler |

**Create Checkout Request**:
```typescript
{
  plan: "owned" | "rented" | "onetime";
  quantity?: number; // Number of slots (default: 1)
}
```

**Webhook Events Handled**:
- `checkout.session.completed` - Create subscription, activate user, process affiliate commissions
- `customer.subscription.updated` - Update subscription status, handle trial→active
- `customer.subscription.deleted` - Cancel subscription, trigger kill switch
- `invoice.payment_succeeded` - Process affiliate commissions for recurring payments
- `invoice.payment_failed` - Set subscription to past_due, disconnect accounts

### Campaign Endpoints

| Method | Endpoint | Auth | Middleware | Description |
|--------|----------|------|------------|-------------|
| GET | `/api/campaigns` | Required | - | List user's campaigns with reaction counts |
| POST | `/api/campaigns` | Required | `checkCampaignLimit()` | Create new campaign |
| GET | `/api/campaigns/:id` | Required | - | Get campaign details |
| PATCH | `/api/campaigns/:id` | Required | `requireSubscription()` | Update campaign (may create change request) |
| DELETE | `/api/campaigns/:id` | Required | - | Delete campaign |
| POST | `/api/campaigns/:id/run-now` | Required | `requireSubscription()` | Manually trigger campaign execution |

**Create Campaign Request**:
```typescript
{
  name: string;
  feedUrl: string; // LinkedIn feed URL
  linkedinAccountId?: string; // Owned account ID
  reactActorType: "profile" | "organization";
  reactAsActorUrn?: string; // URN for reactions
  reactAsPageId?: string; // Page ID when reacting as organization
  reactionType: "like" | "celebrate" | "love" | "support" | "insightful" | "curious";
  frequency: 15 | 30 | 60; // Minutes
  filterTemplateId?: string;
  accountSource?: "owned" | "user_rented" | "virtual_rented";
}
```

**Note**: Virtual rented campaigns require admin approval before activation.

### LinkedIn Account Endpoints

| Method | Endpoint | Auth | Middleware | Description |
|--------|----------|------|------------|-------------|
| GET | `/api/linkedin-accounts` | Required | - | List connected accounts |
| POST | `/api/linkedin-accounts` | Required | `checkAccountConnectionLimit()` | Create manual account (for testing) |
| PATCH | `/api/linkedin-accounts/:id` | Required | - | Update account |
| DELETE | `/api/linkedin-accounts/:id` | Required | - | Disconnect account (deletes from Unipile) |
| POST | `/api/linkedin-accounts/:id/setup-page` | Required | - | Setup rented account page (follow page) |
| POST | `/api/linkedin-accounts/:id/verify-admin` | Required | - | Verify admin role on page |
| GET | `/api/linkedin-accounts/:id/setup-status` | Required | - | Get setup status details |
| GET | `/api/linkedin-accounts/connection-error/:unipileAccountId` | Required | - | Get temporary connection error |

### LinkedIn Pages Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/linkedin-pages` | Required | List user's LinkedIn pages |
| POST | `/api/linkedin-pages/lookup` | Required | Lookup page by URL (via Unipile) |
| POST | `/api/linkedin-pages` | Required | Add page to database |
| PATCH | `/api/linkedin-pages/:id` | Required | Update page details |
| DELETE | `/api/linkedin-pages/:id` | Required | Remove page |
| POST | `/api/linkedin-pages/:id/force-follow` | Required | Force follow page via Unipile |
| POST | `/api/linkedin-pages/:id/verify-admin` | Required | Verify admin status for page |
| GET | `/api/linkedin-pages/verified` | Required | List verified pages for campaigns |
| GET | `/api/linkedin-pages/:id/admin-links` | Required | Get page admin links |
| POST | `/api/linkedin-pages/:id/admin-links` | Required | Add admin link (owned or virtual account) |
| DELETE | `/api/linkedin-pages/:id/admin-links/:linkId` | Required | Remove admin link |
| POST | `/api/linkedin-pages/:id/virtual-follow` | Required | Follow page with virtual account |

**Lookup Page Request**:
```typescript
{
  pageUrl: string; // LinkedIn company page URL
  accountId?: string; // Account to use for lookup
}
```

### Filter Template Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/filter-templates` | Required | List user's filter templates |
| POST | `/api/filter-templates` | Required | Create filter template |
| PATCH | `/api/filter-templates/:id` | Required | Update filter template |
| DELETE | `/api/filter-templates/:id` | Required | Delete filter template (checks usage) |
| GET | `/api/filter-templates/:id/usage` | Required | Get campaigns using this template |

**Create Filter Request**:
```typescript
{
  name: string;
  language?: string; // Language code (e.g., "en", "fr")
  keywords?: string[]; // Required keywords
  negativeKeywords?: string[]; // Excluded keywords
  authorLocations?: string[]; // Geographic filters
  authorTitleKeywords?: string[]; // Job title filters
  authorPositionKeywords?: string[]; // Seniority level filters
}
```

### Unipile Integration Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/unipile/auth-url` | Required | Generate Unipile auth URL for account connection |
| GET | `/api/unipile/connection-status` | Required | Check Unipile connection status |
| POST | `/api/unipile/webhook` | Public | Unipile webhook handler (account events) |
| POST | `/api/unipile/verify-account` | Admin | Verify account exists in Unipile |

**Auth URL Request**:
```typescript
{
  returnUrl: string; // Callback URL after connection
}
```

**Webhook Events Handled**:
- Account connected: Create linkedinAccount record
- Account disconnected: Update status to "disconnected"
- Account error: Update status and store error message
- Duplicate detection: Prevent duplicate account connections

### Reaction Log Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/reaction-logs` | Required | Get user's reaction history (paginated) |
| GET | `/api/reaction-logs/stats` | Required | Get reaction statistics (total, success, failure rates) |

**Stats Response**:
```typescript
{
  total: number;
  successful: number;
  failed: number;
  successRate: number;
  chartData: Array<{ date: string; count: number }>; // Last 30 days
}
```

### Webhook Configuration Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/webhook-url` | Required | Get user's custom webhook URL |
| PUT | `/api/webhook-url` | Required | Set custom webhook URL |

**Custom webhooks receive**:
```typescript
{
  event: "reaction_success" | "reaction_failure" | "campaign_completed";
  campaignId: string;
  campaignName: string;
  timestamp: string;
  data: {
    postUrl?: string;
    reactionType?: string;
    errorMessage?: string;
  };
}
```

### Affiliate Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/affiliate` | Required | Get affiliate data with stats, referrals, commissions |
| POST | `/api/affiliate` | Required | Create/join affiliate program |
| PATCH | `/api/affiliate/code` | Required | Update custom referral code |
| PATCH | `/api/affiliate/paypal` | Required | Update PayPal payout email |
| POST | `/api/affiliate/track-referral` | Public | Track referral code on signup |
| POST | `/api/affiliate/request-payout` | Required | Request payout ($100 minimum) |
| GET | `/api/affiliate/validate/:code` | Public | Validate referral code exists |

**Affiliate Response**:
```typescript
{
  affiliate: {
    id: string;
    affiliateCode: string;
    paypalEmail: string;
    totalEarnings: number; // cents
    pendingEarnings: number;
    paidEarnings: number;
    totalReferrals: number;
  };
  referrals: Array<{
    id: string;
    referredUserEmail: string;
    level: 1 | 2 | 3;
    converted: boolean;
    createdAt: string;
  }>;
  commissions: Array<{
    id: string;
    transactionAmount: number;
    commissionAmount: number;
    commissionRate: string;
    level: number;
    status: string;
    createdAt: string;
  }>;
  payouts: Array<{
    id: string;
    amount: number;
    status: string;
    requestedAt: string;
    processedAt?: string;
  }>;
}
```

### Admin Endpoints

All admin endpoints require `isAdmin: true` in session.

#### Admin Statistics

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/stats` | Get platform statistics (users, campaigns, subscriptions) |
| GET | `/api/admin/affiliate-stats` | Get affiliate program statistics |

#### Admin User Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/users` | List all users |
| PATCH | `/api/admin/users/:id` | Update user (admin status, subscription) |

#### Admin Campaign Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/campaigns` | List all campaigns |
| GET | `/api/admin/pending-campaign-approvals` | List campaigns awaiting approval |
| POST | `/api/admin/approve-campaign/:id` | Approve virtual rented campaign |
| POST | `/api/admin/reject-campaign/:id` | Reject virtual rented campaign |

#### Admin Virtual Account Pool

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/virtual-accounts` | List virtual account pool |
| POST | `/api/admin/virtual-accounts` | Add account to pool |
| PATCH | `/api/admin/virtual-accounts/:id` | Update virtual account |
| DELETE | `/api/admin/virtual-accounts/:id` | Remove from pool |
| POST | `/api/admin/virtual-accounts/:id/assign` | Assign to campaign |
| POST | `/api/admin/virtual-accounts/:id/unassign` | Unassign from campaign |

#### Admin Rented Account Management (Legacy)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/rented-accounts` | List rented accounts |
| POST | `/api/admin/rented-accounts` | Add rented account |
| GET | `/api/admin/pending-rented-requests` | DEPRECATED — Use `/api/admin/rented-account-requests` |
| POST | `/api/admin/approve-rented-request` | DEPRECATED — Use `/api/admin/rented-account-requests/:id/approve` |
| POST | `/api/admin/reject-rented-request` | DEPRECATED — Use `/api/admin/rented-account-requests/:id/reject` |

#### Admin Change Requests

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/pending-campaign-change-requests` | List pending campaign changes |
| POST | `/api/admin/approve-change-request` | Approve campaign change |
| POST | `/api/admin/reject-change-request` | Reject campaign change |

#### Admin Affiliate Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/affiliates` | List all affiliates |
| GET | `/api/admin/affiliate-payouts` | List payout requests |
| POST | `/api/admin/process-payout` | Process payout (mark as paid) |
| POST | `/api/admin/reject-payout` | Reject payout request |

**Process Payout Request**:
```typescript
{
  payoutId: string;
  paypalTransactionId: string;
  adminNote?: string;
}
```

---

## 5. Storage Layer

### Location: `server/storage.ts`

### Interface: `IStorage`

The storage layer provides a database abstraction using Drizzle ORM.

### Key Methods

```typescript
interface IStorage {
  // Users
  createUser(data: InsertUser): Promise<User>;
  getUser(id: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  getUserByStripeCustomerId(customerId: string): Promise<User | null>;
  updateUser(id: string, data: Partial<User>): Promise<User>;
  
  // Campaigns
  getCampaignsByUser(userId: string): Promise<Campaign[]>;
  createCampaign(data: InsertCampaign): Promise<Campaign>;
  updateCampaign(id: string, data: Partial<Campaign>): Promise<Campaign>;
  deleteCampaign(id: string): Promise<void>;
  
  // LinkedIn Accounts
  getAllLinkedinAccountsByUser(userId: string): Promise<LinkedinAccount[]>;
  getOwnedLinkedinAccountByPersonUrn(urn: string): Promise<LinkedinAccount | null>;
  createOwnedLinkedinAccount(data: InsertLinkedinAccount): Promise<LinkedinAccount>;
  updateOwnedLinkedinAccount(id: string, data: Partial<LinkedinAccount>): Promise<LinkedinAccount>;
  deleteOwnedLinkedinAccount(id: string): Promise<void>;
  
  // Subscriptions
  getSubscriptionByUser(userId: string): Promise<Subscription | null>;
  getSubscriptionByGatewayId(gatewayId: string): Promise<Subscription | null>;
  createSubscription(data: InsertSubscription): Promise<Subscription>;
  updateSubscription(id: string, data: Partial<Subscription>): Promise<Subscription>;
  
  // Affiliates
  getAffiliate(id: string): Promise<Affiliate | null>;
  getAffiliateByCode(code: string): Promise<Affiliate | null>;
  getAffiliateByUserId(userId: string): Promise<Affiliate | null>;
  createAffiliate(data: InsertAffiliate): Promise<Affiliate>;
  updateAffiliatePendingEarnings(id: string, amount: number): Promise<void>;
  
  // Referrals & Commissions
  createReferral(data: InsertReferral): Promise<Referral>;
  getReferralByAffiliateAndUser(affiliateId: string, userId: string): Promise<Referral | null>;
  createAffiliateCommission(data: InsertAffiliateCommission): Promise<AffiliateCommission>;
  
  // Reaction Logs
  createReactionLog(data: InsertReactionLog): Promise<ReactionLog>;
  getReactionLogsByUser(userId: string, limit?: number): Promise<ReactionLog[]>;
}
```

---

## 6. Frontend Pages & Components

### Location: `client/src/pages/`

### Page Components

| Page | Path | Description |
|------|------|-------------|
| `landing.tsx` | `/` | Public landing page with pricing |
| `login.tsx` | `/login` | Authentication page |
| `reset-password.tsx` | `/reset-password` | Password reset flow |
| `dashboard.tsx` | `/dashboard` | User dashboard overview |
| `campaigns.tsx` | `/campaigns` | Campaign management |
| `filters.tsx` | `/filters` | Filter template management |
| `accounts.tsx` | `/accounts` | LinkedIn account connections |
| `subscription.tsx` | `/subscription` | Billing & subscription management |
| `statistics.tsx` | `/statistics` | Analytics & reaction logs |
| `settings.tsx` | `/settings` | User settings & profile |
| `affiliate.tsx` | `/affiliate` | Affiliate dashboard |
| `admin.tsx` | `/app-console-ops` | Admin dashboard |
| `privacy.tsx` | `/privacy` | Privacy policy |
| `terms.tsx` | `/terms` | Terms of service |
| `referral.tsx` | `/ref/:code` | Referral landing handler |

### Key Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `AppSidebar` | `components/app-sidebar.tsx` | Main navigation sidebar |
| `ThemeToggle` | `components/theme-toggle.tsx` | Dark/light mode switch |
| `ThemeProvider` | `components/theme-provider.tsx` | Theme context provider |
| `ui/*` | `components/ui/` | shadcn/ui component library |

### Custom Hooks

| Hook | Location | Purpose |
|------|----------|---------|
| `useToast` | `hooks/use-toast.ts` | Toast notifications |
| `useSubscription` | `hooks/use-subscription.ts` | Subscription state & entitlements |

### Query Client Configuration

```typescript
// client/src/lib/queryClient.ts
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "returnNull" }),
      staleTime: 5 * 60 * 1000,
    },
  },
});

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown
): Promise<Response>;
```

---

## 7. Authentication & Authorization

### Session Management

- **Library**: express-session + connect-pg-simple
- **Storage**: PostgreSQL `sessions` table
- **Cookie**: HTTP-only, secure, 7-day expiration
- **CSRF**: Token-based protection

### Password Security

```typescript
// Registration
const hashedPassword = await bcrypt.hash(password, 10);

// Login verification
const isValid = await bcrypt.compare(password, user.password);
```

### Role Checking

```typescript
// Admin check middleware
if (!user.isAdmin) {
  return res.status(403).json({ message: "Admin access required" });
}
```

### Password Reset Flow

1. User requests reset via `/api/auth/forgot-password`
2. Server generates token, stores in `passwordResetTokens`
3. Email sent with reset link containing token
4. User submits new password via `/api/auth/reset-password`
5. Token validated, password updated, token deleted

### Protected Routes Pattern

```typescript
// Frontend: AuthenticatedLayout wrapper
<Route path="/dashboard">
  <AuthenticatedLayout>
    <Dashboard />
  </AuthenticatedLayout>
</Route>

// Backend: Session check
if (!req.session.userId) {
  return res.status(401).json({ message: "Not authenticated" });
}
```

---

## 8. Payments & Billing (Stripe)

### Subscription Tiers

| Tier | Price | Features |
|------|-------|----------|
| Free | $0 | No campaigns, no accounts |
| Owned | $49/mo | 4 campaigns, 4 owned accounts, 14-day trial |
| Rented | $99/mo | 4 campaigns, rented account access |
| Onetime | $499 | Lifetime owned access |
| Custom | Variable | Unlimited everything |

### Checkout Flow

```
1. User clicks Subscribe → POST /api/payments/stripe/create-checkout-session
2. Server creates Stripe Checkout Session with metadata
3. User redirected to Stripe Checkout
4. On success → Stripe sends checkout.session.completed webhook
5. Webhook handler creates subscription record, updates user
```

### Customer Portal

```
1. User clicks Manage Subscription → POST /api/payments/stripe/create-portal-session
2. Server creates Billing Portal session
3. User redirected to Stripe Portal
4. User can upgrade, cancel, update payment method
5. Changes trigger customer.subscription.updated webhook
```

### Webhook Events Handled

| Event | Action |
|-------|--------|
| `checkout.session.completed` | Create subscription, activate user |
| `customer.subscription.updated` | Update status, handle trial→active |
| `customer.subscription.deleted` | Cancel subscription, kill switch |
| `invoice.payment_succeeded` | Process affiliate commission |
| `invoice.payment_failed` | Set past_due, disconnect accounts |

### Kill Switch

On payment failure or cancellation:
1. User status set to inactive
2. All LinkedIn accounts disconnected via Unipile API
3. Accounts marked as disconnected in database
4. Rented accounts returned to pool

---

## 9. Affiliate & MLM System

### Commission Structure (3-Level MLM)

| Level | Rate | Description |
|-------|------|-------------|
| 1 | 15% | Direct referrals |
| 2 | 10% | Referrals of referrals |
| 3 | 5% | Third-level referrals |

### Referral Flow

```
1. Affiliate shares link: https://warmlike.com/ref/CODE
2. Visitor lands on /ref/:code page
3. Code validated and stored in localStorage
4. On registration, code attached to user (referredByAffiliateId)
5. On first payment, commission chain processed up to 3 levels
6. Commissions added to affiliate pendingEarnings
```

### Commission Processing

```typescript
async function processAffiliateCommission(
  userId: string,
  transactionId: string,
  transactionAmount: number,
  isLifetime: boolean
) {
  // Walk up the referral chain (max 3 levels)
  for (let level = 1; level <= 3 && currentAffiliateId; level++) {
    const rate = MLM_COMMISSION_RATES[level]; // 0.15, 0.10, 0.05
    const commission = Math.round(transactionAmount * rate);
    // Create commission record, update affiliate earnings
  }
}
```

### Payout Process

1. Affiliate accumulates $100+ in pending earnings
2. Affiliate requests payout via dashboard
3. Admin reviews in admin panel
4. Admin processes via PayPal manually
5. Admin marks payout as processed with notes

---

## 10. LinkedIn Integration (Unipile)

### Account Connection

```
1. User initiates connection → POST /api/unipile/auth-url
2. Server generates Unipile hosted auth URL
3. User redirected to Unipile OAuth flow
4. On success, Unipile sends webhook to /api/unipile/webhook
5. Webhook creates/updates linkedinAccount record
```

### Account Deduplication

Three-tier prevention of duplicate accounts:

1. **personUrn**: LinkedIn person URN (primary key)
2. **profileUrlNormalized**: Normalized profile URL
3. **unipileAccountId**: Unipile account identifier

### URL Normalization

```typescript
function normalizeLinkedInUrl(url: string): string {
  // Convert to HTTPS, www.linkedin.com domain
  // Remove trailing slashes
  // Preserve path case
  // Handle search URLs specially
}
```

### Campaign Execution

```
1. Scheduler triggers campaign processing
2. Fetch posts from feedUrl via Unipile
3. Apply filter template rules
4. For each matching post:
   - Check rate limits (4 units/hour per account)
   - Add humanized delay (5-60 seconds)
   - Execute reaction via Unipile API
   - Log result to reactionLogs
```

### LinkedIn Feed Retrieval Methods

The scheduler uses Unipile's search API (`POST /api/v1/linkedin/search`) with URL parameters to fetch posts:

#### 1. Main Feed / Content Search

For URLs like `https://www.linkedin.com/feed/` or the base LinkedIn domain, the system converts them to a content search URL:

```typescript
// Main feed gets converted to content search URL
POST /api/v1/linkedin/search?account_id=YOUR_ACCOUNT_ID
{
  "url": "https://www.linkedin.com/search/results/content/"
}
```

#### 2. Search URLs (URL-based Search)

For standard LinkedIn search URLs (`/search/results/posts/` or `/search/results/content/`), the system uses Unipile's search endpoint with the URL:

```typescript
POST /api/v1/linkedin/search?account_id=YOUR_ACCOUNT_ID
{
  "url": "https://www.linkedin.com/search/results/content/?keywords=technology"
}
```

#### 3. Sales Navigator URLs (URL-based Search)

For Sales Navigator search URLs with complex filters, the system passes the URL directly to Unipile:

```typescript
POST /api/v1/linkedin/search?account_id=YOUR_ACCOUNT_ID
{
  "url": "https://www.linkedin.com/sales/search/people?query=(filters:List((type:FUNCTION,values:List(...))))"
}
```

#### 4. Classic API Fallback

When URL-based search fails, the system falls back to the classic API with structured parameters:

```typescript
POST /api/v1/linkedin/search?account_id=YOUR_ACCOUNT_ID
{
  "api": "classic",
  "category": "posts",
  "keywords": "search terms",
  "date_posted": "past_week",
  "sort_by": "relevance"
}
```

### Rented Account Setup (Page Admin Flow)

1. **Admin Approval**: Admin approves request → `setupStatus="pending_page"`
2. **Page Setup**: User submits company page URL → System extracts URN, follows page
3. **Admin Verification**: User adds profile as Content Admin → System verifies role

---

## 11. Scheduler & Background Jobs

### Location: `server/scheduler.ts`

### Initialization

```typescript
// Called from server/index.ts after server starts
startScheduler();
```

### Execution Loop

```typescript
// Runs every 60 seconds
setInterval(async () => {
  const campaigns = await storage.getActiveCampaigns();
  for (const campaign of campaigns) {
    await processCampaign(campaign);
  }
}, 60000);
```

### Campaign Processing

1. Check if campaign is due based on frequency (15/30/60 min)
2. Validate account connection status
3. Fetch posts from LinkedIn feed
4. Apply content filters
5. Execute reactions with rate limiting
6. Log results and update lastRunAt

### Rate Limiting

- **Per Account**: 4 reaction units per hour maximum
- **Humanized Delays**: 5-60 second random delays between reactions
- **Fail-Fast**: Stop on critical errors

---

## 12. Environment Variables

### Required Variables

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string |
| `SESSION_SECRET` | Express session encryption key |
| `STRIPE_SECRET_KEY` | Stripe API secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_OWNED` | Stripe price ID for owned plan |
| `STRIPE_PRICE_RENTED` | Stripe price ID for rented plan |
| `STRIPE_PRICE_ONETIME` | Stripe price ID for lifetime plan |
| `UNIPILE_API_KEY` | Unipile API key |
| `UNIPILE_DSN` | Unipile API domain |
| `RESEND_API_KEY` | Resend email API key |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |

### Optional Variables

| Variable | Purpose |
|----------|---------|
| `REPLIT_DEV_DOMAIN` | Development domain for callbacks |
| `VITE_RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key |

---

## File Quick Reference

### Backend Files

| File | Purpose |
|------|---------|
| `server/index.ts` | Server entry, middleware, startup |
| `server/routes.ts` | All API route handlers |
| `server/storage.ts` | Database abstraction layer |
| `server/scheduler.ts` | Campaign execution scheduler |
| `server/email.ts` | Email service integration |
| `server/subscription-middleware.ts` | Paywall middleware |
| `server/vite.ts` | Vite dev server integration |

### Frontend Files

| File | Purpose |
|------|---------|
| `client/src/App.tsx` | Main app, routing, providers |
| `client/src/lib/queryClient.ts` | API client configuration |
| `client/src/pages/*.tsx` | Page components |
| `client/src/components/ui/*.tsx` | shadcn/ui components |
| `client/src/hooks/*.ts` | Custom React hooks |

### Shared Files

| File | Purpose |
|------|---------|
| `shared/schema.ts` | Database schema + types |
| `shared/subscription.ts` | Subscription tier definitions |

---

*Last Updated: December 2024*
