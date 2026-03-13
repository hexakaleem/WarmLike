# WarmLike - Complete Project Documentation

**LinkedIn Auto-Reaction SaaS Platform**

*Last Updated: February 1, 2026*

---

## Table of Contents

1. [Executive Overview](#executive-overview)
2. [Tech Stack & Dependencies](#tech-stack--dependencies)
3. [Architecture](#architecture)
4. [Key Features & Workflows](#key-features--workflows)
5. [Subscription System](#subscription-system)
6. [Campaign System](#campaign-system)
7. [LinkedIn Pages & Admin Management](#linkedin-pages--admin-management)
8. [Virtual Rented Accounts System](#virtual-rented-accounts-system)
9. [Affiliate MLM Program](#affiliate-mlm-program)
10. [Email System](#email-system)
11. [Environment Variables](#environment-variables)
12. [Development Guide](#development-guide)

---

## Executive Overview

### What is WarmLike?

WarmLike is a B2B SaaS platform that automates LinkedIn post reactions for users' company pages. Users create campaigns that monitor LinkedIn feeds and automatically react to matching posts using their own LinkedIn accounts or rented accounts from an admin-managed pool.

### Core Value Proposition

- **Automated Engagement**: React to LinkedIn posts automatically based on customizable filters
- **Multi-Account Support**: Use owned accounts or request virtual rented accounts
- **Company Page Reactions**: React as company pages, not just personal profiles
- **Advanced Filtering**: Filter by keywords, language, author attributes, engagement metrics
- **Flexible Billing**: Subscription-based with 14-day free trial, or one-time lifetime purchase
- **Affiliate Program**: 3-tier MLM structure (15%/10%/5%) for recurring revenue

### Target Users

- B2B companies wanting to increase LinkedIn engagement
- Marketing agencies managing multiple LinkedIn presences
- Professionals building thought leadership
- Companies targeting specific industry conversations

---

## Tech Stack & Dependencies

### Backend (Node.js)

```json
{
  "runtime": "Node.js with TypeScript",
  "framework": "Express.js 4.21",
  "language": "TypeScript (ES modules)",
  "database": "PostgreSQL (Neon serverless)",
  "orm": "Drizzle ORM 0.39",
  "validation": "Zod 3.24",
  "authentication": "express-session + connect-pg-simple",
  "payments": "Stripe 19.2",
  "email": "Resend 4.0",
  "linkedin-api": "Unipile (REST API)",
  "password-hashing": "bcrypt 6.0"
}
```

### Frontend (React)

```json
{
  "framework": "React 18.3",
  "build-tool": "Vite",
  "language": "TypeScript",
  "routing": "Wouter 3.3",
  "state-management": "TanStack Query 5.60 (React Query)",
  "ui-library": "shadcn/ui + Radix UI",
  "styling": "Tailwind CSS 4.1",
  "forms": "React Hook Form 7.55 + @hookform/resolvers",
  "animations": "Framer Motion 11.13",
  "icons": "Lucide React 0.453 + React Icons 5.4",
  "charts": "Recharts 2.15",
  "theme": "next-themes 0.4"
}
```

### Development Tools

```json
{
  "package-manager": "npm",
  "typescript-runner": "tsx (for server dev)",
  "bundler": "Vite (frontend), esbuild (backend)",
  "database-migrations": "Drizzle Kit",
  "linter": "TypeScript compiler"
}
```

---

## Architecture

### Project Structure

```
WarmLike/
├── server/                    # Backend (Express + TypeScript)
│   ├── index.ts              # Server entry point (133 lines)
│   ├── routes.ts             # API routes (4,379 lines)
│   ├── storage.ts            # Database layer (1,425 lines)
│   ├── scheduler.ts          # Campaign executor (1,050 lines)
│   ├── subscription-middleware.ts  # Paywall (287 lines)
│   ├── email.ts              # Email service (440 lines)
│   ├── db.ts                 # Drizzle instance
│   └── vite.ts               # Dev server integration
│
├── client/                    # Frontend (React + Vite)
│   ├── public/               # Static assets
│   └── src/
│       ├── App.tsx           # Main app + routing (160 lines)
│       ├── main.tsx          # React entry point
│       ├── pages/            # Page components (18 pages)
│       │   ├── landing.tsx
│       │   ├── login.tsx
│       │   ├── dashboard.tsx
│       │   ├── campaigns.tsx
│       │   ├── accounts.tsx
│       │   ├── pages.tsx
│       │   ├── filters.tsx
│       │   ├── subscription.tsx
│       │   ├── statistics.tsx
│       │   ├── affiliate.tsx
│       │   ├── admin.tsx
│       │   └── ... (settings, privacy, terms, etc.)
│       ├── components/        # Reusable components
│       │   ├── ui/           # shadcn/ui components
│       │   ├── app-sidebar.tsx
│       │   ├── theme-toggle.tsx
│       │   └── linkedin-reaction-icons.tsx
│       ├── hooks/            # Custom React hooks
│       └── lib/              # Utilities
│           └── queryClient.ts
│
├── shared/                    # Shared TypeScript code
│   ├── schema.ts             # Database schema + types (437 lines)
│   └── subscription.ts       # Subscription logic (245 lines)
│
├── attached_assets/           # Documentation & assets
├── package.json              # Dependencies (121 lines)
├── tsconfig.json             # TypeScript config
├── vite.config.ts            # Vite config
├── tailwind.config.ts        # Tailwind config
├── drizzle.config.ts         # Drizzle Kit config
└── DOCUMENTATION.md          # This file
```

### Data Flow Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        User Browser                          │
│  (React App with TanStack Query for state management)       │
└──────────────────┬──────────────────────────────────────────┘
                   │ HTTP/HTTPS
                   │ (Fetch API)
                   ▼
┌─────────────────────────────────────────────────────────────┐
│              Express.js Server (Node.js)                     │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Session Middleware (express-session + PostgreSQL)    │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ API Routes (server/routes.ts)                        │  │
│  │  • Authentication routes                             │  │
│  │  • Campaign CRUD                                     │  │
│  │  • Subscription management                           │  │
│  │  • Stripe webhook handling                           │  │
│  │  • Admin moderation                                  │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │ Storage Layer (server/storage.ts)                    │  │
│  │  • IStorage interface                                │  │
│  │  • Drizzle ORM queries                              │  │
│  └──────────────────────────────────────────────────────┘  │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ Drizzle ORM
                     ▼
┌─────────────────────────────────────────────────────────────┐
│              PostgreSQL Database (Neon)                      │
│  • 18 tables (users, campaigns, subscriptions, etc.)        │
│  • Session storage                                           │
│  • Full referential integrity                                │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│              Background Scheduler                            │
│  • Runs every 60 seconds                                     │
│  • Processes active campaigns                                │
│  • Executes reactions via Unipile                           │
│  • Logs results                                              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     │ REST API
                     ▼
┌─────────────────────────────────────────────────────────────┐
│              Unipile API (LinkedIn Integration)              │
│  • OAuth flow for account connection                         │
│  • Post fetching from feeds                                  │
│  • Reaction execution                                        │
│  • Account verification                                      │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│              External Services                               │
│  • Stripe (payment processing + webhooks)                    │
│  • Resend (transactional emails)                            │
│  • Google reCAPTCHA v3 (bot protection)                     │
└─────────────────────────────────────────────────────────────┘
```

---

## Key Features & Workflows

### 1. User Registration & Authentication

**Flow:**
1. User visits `/login` page
2. Fills registration form with username, email, password
3. Optional: Arrives via `/ref/:code` affiliate link (code stored in localStorage)
4. reCAPTCHA v3 verification (if configured)
5. Password hashed with bcrypt (10 rounds)
6. User record created with `subscriptionTier: "free"`, `subscriptionStatus: "inactive"`
7. If referral code exists: Create referral chain up to 3 levels
8. Session created, user redirected to `/dashboard`

**Session Management:**
- Session stored in PostgreSQL `sessions` table
- HTTP-only, secure cookie (7-day expiration)
- Session data includes: `userId`, `isAdmin`, optional `connectingAsAdmin`

**Password Reset:**
1. User requests reset at `/reset-password`
2. Token generated, stored in `passwordResetTokens` table (1-hour expiration)
3. Email sent with reset link
4. User submits new password via token link
5. Password updated, token marked as used

### 2. Subscription Purchase

**14-Day Free Trial (Owned Plan Only):**
- Available once per user (`trialRedeemed` flag)
- Only for "owned" plan
- Not available if user has any subscription history (even cancelled)
- Converts to paid subscription after trial ends

**Purchase Flow:**
1. User clicks Subscribe on `/subscription` page
2. Selects plan: "owned" ($49/mo), "rented" ($99/mo), or "onetime" ($499 lifetime)
3. Optional: Select quantity (multiple slots)
4. Frontend calls `/api/payments/stripe/create-checkout-session`
5. Backend creates Stripe checkout session with metadata:
   ```typescript
   {
     client_reference_id: userId,
     metadata: {
       userId,
       plan,
       quantity,
       referredByAffiliateId // for commission processing
     },
     subscription_data: {
       trial_period_days: isTrialEligible ? 14 : 0
     }
   }
   ```
6. User redirected to Stripe Checkout
7. On success, Stripe sends `checkout.session.completed` webhook
8. Webhook handler:
   - Creates subscription record in database
   - Updates user: `subscriptionStatus: "active"`
   - Processes affiliate commissions (3 levels)
   - Marks trial as redeemed if applicable

**Recurring Payments:**
- `invoice.payment_succeeded` webhook processes monthly affiliate commissions
- `invoice.payment_failed` sets subscription to `past_due`, triggers kill switch

**Cancellation:**
- `customer.subscription.deleted` webhook triggers kill switch
- Kill switch disconnects all LinkedIn accounts via Unipile API

### 3. LinkedIn Account Connection

**Owned Account Connection:**
1. User navigates to `/accounts` page
2. Clicks "Connect LinkedIn Account"
3. Frontend calls `/api/unipile/auth-url`
4. Backend generates Unipile hosted auth URL:
   ```typescript
   const response = await fetch(`${UNIPILE_DSN}/api/v1/hosted/accounts/link`, {
     method: 'POST',
     headers: { 'X-API-KEY': UNIPILE_API_KEY },
     body: JSON.stringify({
       providers: ['LINKEDIN'],
       success_redirect_url: `${APP_URL}/accounts`,
       failure_redirect_url: `${APP_URL}/accounts`,
       expiresOn: Date.now() + 3600000 // 1 hour
     })
   });
   ```
5. User redirected to Unipile OAuth flow
6. User authenticates with LinkedIn
7. Unipile sends webhook to `/api/unipile/webhook` with account details
8. Webhook handler:
   - Extracts `personUrn`, `profileUrl`, `unipileAccountId`
   - Normalizes profile URL for deduplication
   - Checks for duplicate accounts (by personUrn or normalized URL)
   - If duplicate: Deletes Unipile account, returns error
   - If unique: Creates `linkedinAccounts` record with `accountType: "owned"`

**Deduplication Strategy:**
```typescript
// Three-tier check:
// 1. Check personUrn (primary identifier)
const existingByUrn = await storage.getOwnedLinkedinAccountByPersonUrn(personUrn);

// 2. Check normalized profile URL
const existingByUrl = await storage.getOwnedLinkedinAccountByProfileUrl(normalizedUrl);

// 3. Check Unipile account ID
const existingByUnipile = await storage.getOwnedLinkedinAccountByUnipileId(unipileAccountId);

if (existingByUrn || existingByUrl || existingByUnipile) {
  // Delete from Unipile and reject
  await deleteUnipileAccount(unipileAccountId, "Duplicate Detection");
  throw new Error("Account already connected");
}
```

### 4. Campaign Creation & Execution

**Creation Flow:**
1. User fills campaign form on `/campaigns` page:
   - Name
   - Feed URL (LinkedIn feed to monitor)
   - Reaction type (like, celebrate, love, support, insightful, curious)
   - Frequency (15, 30, or 60 minutes)
   - Account to use (owned or request virtual rented)
   - Optional: Filter template
   - Optional: React as company page
2. Frontend validates and posts to `/api/campaigns`
3. Backend checks campaign limit based on subscription
4. Creates campaign record with status:
   - "active" for owned account campaigns
   - "pending_approval" for virtual rented campaigns

**Scheduler Execution (server/scheduler.ts):**
```typescript
// Runs every 60 seconds
setInterval(async () => {
  const campaigns = await storage.getActiveCampaigns();
  
  for (const campaign of campaigns) {
    // Check if campaign is due based on frequency
    const minutesSinceLastRun = (Date.now() - campaign.lastRunAt) / 60000;
    if (minutesSinceLastRun < campaign.frequency) continue;
    
    // Fetch posts from LinkedIn via Unipile
    const posts = await fetchPostsFromFeed(campaign.feedUrl, accountId);
    
    // Apply filter template
    const matchingPosts = posts.filter(post => shouldProcessPost(post, filterTemplate));
    
    // Execute reactions with rate limiting
    for (const post of matchingPosts) {
      // Check rate limit (4 units/hour per account)
      const capacity = await storage.checkOwnedAccountCapacity(accountId, 1);
      if (!capacity.available) break;
      
      // Add humanized delay (5-60 seconds)
      await sleep(Math.random() * 55000 + 5000);
      
      // Execute reaction via Unipile
      const result = await executeReaction(post, campaign.reactionType, actorUrn);
      
      // Log result
      await storage.createReactionLog({
        campaignId: campaign.id,
        linkedinPostId: post.id,
        linkedinPostUrl: post.url,
        reactionType: campaign.reactionType,
        success: result.success,
        errorMessage: result.error
      });
    }
    
    // Update lastRunAt
    await storage.updateCampaign(campaign.id, { 
      lastRunAt: new Date(),
      nextRunAt: new Date(Date.now() + campaign.frequency * 60000)
    });
  }
}, 60000);
```

**Filter Template Processing:**
```typescript
function shouldProcessPost(post: LinkedInPost, template: FilterTemplate): boolean {
  // Language filter (post-processing only, API doesn't support it)
  if (template.language && post.language !== template.language) {
    return false;
  }
  
  // Keyword filter (required - must have at least one)
  if (template.keywords?.length > 0) {
    const hasKeyword = template.keywords.some(kw => 
      post.text.toLowerCase().includes(kw.toLowerCase())
    );
    if (!hasKeyword) return false;
  }
  
  // Negative keyword filter (must NOT have any)
  if (template.negativeKeywords?.length > 0) {
    const hasNegative = template.negativeKeywords.some(kw => 
      post.text.toLowerCase().includes(kw.toLowerCase())
    );
    if (hasNegative) return false;
  }
  
  // Author location filter
  if (template.authorLocations?.length > 0) {
    const hasLocation = template.authorLocations.some(loc => 
      post.author.location?.toLowerCase().includes(loc.toLowerCase())
    );
    if (!hasLocation) return false;
  }
  
  // Author title filter
  if (template.authorTitleKeywords?.length > 0) {
    const hasTitle = template.authorTitleKeywords.some(title => 
      post.author.headline?.toLowerCase().includes(title.toLowerCase())
    );
    if (!hasTitle) return false;
  }
  
  return true;
}
```

**Rate Limiting:**
- 4 reaction units per hour per LinkedIn account
- Each reaction consumes 1 unit
- Capacity calculated from reactionLogs within last hour
- Humanized delays (5-60 seconds) between reactions to appear natural

### LinkedIn Feed Retrieval API Methods

The scheduler uses Unipile's search API (`POST /api/v1/linkedin/search`) with URL parameters to fetch posts:

**1. Main Feed / Content Search**

For main feed URLs like `https://www.linkedin.com/feed/`, converts to content search URL:

```typescript
// Main feed gets converted to content search URL
const response = await fetch(`${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`, {
  method: 'POST',
  headers: { 'X-API-KEY': UNIPILE_API_KEY },
  body: JSON.stringify({
    url: 'https://www.linkedin.com/search/results/content/'
  })
});
```

**2. Search/Sales Navigator URLs (URL-based Search)**

For search URLs and Sales Navigator URLs with filters:

```typescript
// Search from copied URL
const response = await fetch(`${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`, {
  method: 'POST',
  headers: { 'X-API-KEY': UNIPILE_API_KEY },
  body: JSON.stringify({
    url: 'https://www.linkedin.com/sales/search/people?query=(filters:List(...))'
  })
});
```

**3. Classic API Fallback**

When URL-based search fails:

```typescript
const response = await fetch(`${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`, {
  method: 'POST',
  headers: { 'X-API-KEY': UNIPILE_API_KEY },
  body: JSON.stringify({
    api: 'classic',
    category: 'posts',
    keywords: 'search terms',
    date_posted: 'past_week'
  })
});
```

---

## Subscription System

### Subscription Tiers

```typescript
export type SubscriptionTier = "free" | "owned" | "rented" | "onetime" | "custom";

const TIER_PRICING = {
  owned: "$49/month",    // 4 campaigns, 4 owned accounts
  rented: "$99/month",   // 4 campaigns, 4 virtual rented requests
  onetime: "$499",       // 4 campaigns, 4 owned accounts (lifetime)
  custom: "Variable"     // Unlimited (manually set by admin)
};
```

### Entitlements System

**Single Subscription (Legacy):**
```typescript
interface SubscriptionEntitlements {
  maxCampaigns: number;
  maxOwnedAccounts: number;
  canConnectOwnAccounts: boolean;
  canRequestRentedAccounts: boolean;
  canUsePersonalProfile: boolean;
  canUseCompanyPages: boolean;
  hasAiCampaignBuilder: boolean;
  hasAdvancedFilters: boolean;
  hasRealTimeAnalytics: boolean;
  hasCustomFrequency: boolean;
  requiresModeration: boolean;
  isActive: boolean;
}
```

**Multi-Subscription Aggregation (Current):**
```typescript
interface AggregatedEntitlements {
  // Aggregated limits
  maxCampaigns: number;       // Sum of all slots * 4
  maxOwnedAccounts: number;   // (ownedSlots + onetimeSlots) * 4
  maxRentedAccounts: number;  // rentedSlots * 4
  
  // Capabilities (any subscription grants access)
  canConnectOwnAccounts: boolean;
  canRequestRentedAccounts: boolean;
  canUsePersonalProfile: boolean;
  canUseCompanyPages: boolean;
  hasAiCampaignBuilder: boolean;
  hasAdvancedFilters: boolean;
  hasRealTimeAnalytics: boolean;
  hasCustomFrequency: boolean;
  requiresModeration: boolean;
  isActive: boolean;
  
  // Breakdown by plan
  ownedSlots: number;     // Count of owned plan subscriptions
  rentedSlots: number;    // Count of rented plan subscriptions
  onetimeSlots: number;   // Count of onetime plan purchases
  hasCustomPlan: boolean; // Has admin-granted custom plan
}
```

**Calculation:**
```typescript
// Example: User has 2x owned + 1x rented subscriptions
const subscriptions = [
  { plan: "owned", quantity: 1, status: "active" },
  { plan: "owned", quantity: 1, status: "active" },
  { plan: "rented", quantity: 1, status: "active" }
];

// Result:
{
  ownedSlots: 2,
  rentedSlots: 1,
  onetimeSlots: 0,
  maxCampaigns: 12,        // (2 + 1) * 4
  maxOwnedAccounts: 8,     // 2 * 4
  maxRentedAccounts: 4,    // 1 * 4
  isActive: true
}
```

### Subscription Middleware

**Usage Limits:**
```typescript
// Check campaign limit before creation
export function checkCampaignLimit() {
  return async (req, res, next) => {
    const context = await getSubscriptionContext(userId);
    
    if (!context.isActive) {
      return res.status(402).json({ upgradeRequired: true });
    }
    
    if (context.campaignCount >= context.aggregatedEntitlements.maxCampaigns) {
      return res.status(403).json({ 
        message: "Campaign limit reached",
        limit: context.aggregatedEntitlements.maxCampaigns
      });
    }
    
    next();
  };
}

// Check account connection limit
export function checkAccountConnectionLimit() {
  return async (req, res, next) => {
    const context = await getSubscriptionContext(userId);
    
    if (context.ownedAccountCount >= context.aggregatedEntitlements.maxOwnedAccounts) {
      return res.status(403).json({ 
        message: "Account limit reached",
        limit: context.aggregatedEntitlements.maxOwnedAccounts
      });
    }
    
    next();
  };
}
```

### Kill Switch (Payment Failure)

**Triggered by:**
- `invoice.payment_failed` webhook
- `customer.subscription.deleted` webhook
- Admin action

**Actions:**
1. Set all user subscriptions to inactive
2. Get all LinkedIn accounts for user
3. For each account with `unipileAccountId`:
   ```typescript
   await fetch(`${UNIPILE_DSN}/api/v1/accounts/${unipileAccountId}`, {
     method: 'DELETE',
     headers: { 'X-API-KEY': UNIPILE_API_KEY }
   });
   ```
4. Update accounts: `status: "disconnected"`, `unipileAccountId: null`
5. Pause all campaigns: `status: "paused"`

---

## Campaign System

### Campaign Types

**1. Owned Account Campaigns**
- User connects their own LinkedIn account via Unipile
- No moderation required
- React as personal profile or company page (if admin)
- Full control over account

**2. Virtual Rented Campaigns**
- User requests virtual account from admin pool
- Requires admin approval
- Admin assigns account from `virtualAccountsPool`
- User cannot see account credentials
- Admin can revoke access at any time

### Campaign States

**Database Status (stored in DB):**
```typescript
type CampaignStatus = 
  | "active"           // Running normally - scheduler processes this
  | "paused"           // Paused (user action, account disconnected, or page setup needed)
  | "under_moderation" // Content flagged for review
  | "rejected"         // Admin rejected (virtual rented campaigns)
  | "pending_approval" // Awaiting admin approval (virtual rented campaigns)

type CampaignApprovalStatus = 
  | null               // No approval needed (owned account campaigns)
  | "pending"          // Awaiting admin review
  | "approved"         // Admin approved
  | "rejected"         // Admin rejected
```

**UI-Derived States (computed for display, not stored):**
```typescript
// These states are computed from campaign + account + page data
type UIDisplayStatus = 
  | "pending_account"  // Account disconnected/error - needs reconnection
  | "page_setup"       // Page admin not verified - needs setup
  | CampaignStatus     // All DB statuses
```

**Centralized Status Utilities (`client/src/lib/campaign-status.ts`):**
```typescript
import { 
  getEffectiveCampaignStatus,
  getCampaignProgress,
  getStatusBadgeVariant,
  getStatusLabel 
} from "@/lib/campaign-status";

// Calculate effective status considering account & page states
const effectiveStatus = getEffectiveCampaignStatus(campaign, account, page);

// Get progress info for display
const progress = getCampaignProgress(campaign, account, page);
// Returns: { status, label, steps, currentStep, variant, nextAction }

// Get consistent badge styling
const variant = getStatusBadgeVariant(effectiveStatus);
const label = getStatusLabel(effectiveStatus);
```

### Status Triggers & Cascading Updates

**Account Disconnection → Campaign Pause:**
When a LinkedIn account is disconnected (via Unipile webhook), all associated campaigns are automatically paused:
```typescript
// server/routes.ts - Unipile webhook handler
if (event === 'ACCOUNT_DISCONNECTED') {
  await storage.updateOwnedLinkedinAccount(accountId, { status: 'disconnected' });
  // Cascade: pause all campaigns using this account
  const campaigns = await storage.getCampaignsByOwnedLinkedinAccountId(accountId);
  for (const campaign of campaigns) {
    if (campaign.status === 'active') {
      await storage.updateCampaign(campaign.id, { status: 'paused' });
    }
  }
}
```

**Page Verification → Auto-Activate Campaigns:**
When a company page admin is verified, virtual-rented campaigns with approval are auto-activated:
```typescript
// server/routes.ts - Page verification route
if (verificationSuccessful) {
  await storage.verifyPageAdmin(pageAdminLinkId);
  // Auto-activate virtual_rented campaigns that are approved but paused
  const campaignsForPage = await storage.getCampaignsByPageId(pageId);
  for (const campaign of campaignsForPage) {
    if (campaign.accountSource === 'virtual_rented' &&
        campaign.approvalStatus === 'approved' &&
        campaign.status === 'paused') {
      await storage.updateCampaign(campaign.id, { status: 'active' });
    }
  }
}
```

**Admin Campaign Approval:**
When admin approves a virtual-rented campaign, it only activates if page is verified:
```typescript
// server/routes.ts - Admin approval route
const targetStatus = pageIsVerified ? 'active' : 'paused';
await storage.approveCampaign(campaignId, virtualAccountId, targetStatus);
```

### Campaign Activation Validation

**Pre-activation Checks (server/routes.ts):**
```typescript
// Before setting status to "active":
1. Check subscription is active
2. Check campaign limit not exceeded
3. If reactActorType === 'organization':
   - Verify reactAsPageId exists
   - Verify page exists in database
   - Verify account has admin access to page (pageAdminLinks)
   - Verify admin access is verified (adminVerified === true)
4. Check account capacity for frequency
```

### Scheduler Defense-in-Depth

**Runtime Validations (server/scheduler.ts):**
```typescript
// Before processing each campaign:
1. Re-verify subscription is still active (pause if not)
2. Verify assigned account exists and is active (skip if not)
3. For virtual accounts: verify status === 'assigned'
4. If reacting as organization: verify page is verified
5. Re-check campaign status before each reaction (stop if paused mid-execution)
```

### Campaign Execution Logic

**Frequency Check:**
```typescript
const shouldRun = (campaign: Campaign): boolean => {
  if (!campaign.lastRunAt) return true;
  
  const minutesSince = (Date.now() - campaign.lastRunAt.getTime()) / 60000;
  return minutesSince >= campaign.frequency;
};
```

**Reaction Execution:**
```typescript
async function executeReaction(
  postUrn: string,
  reactionType: string,
  actorUrn: string,
  accountId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(`${UNIPILE_DSN}/api/v1/linkedin/posts/${postUrn}/reactions`, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        account_id: accountId,
        reaction_type: reactionType.toUpperCase(),
        actor: actorUrn // Can be person or organization URN
      })
    });
    
    if (!response.ok) {
      const error = await response.json();
      return { success: false, error: error.message };
    }
    
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
```

### Campaign Change Requests

**When Required:**
- Campaign uses virtual rented account
- User wants to change: feedUrl, filterTemplate, linkedinAccount, status

**Flow:**
1. User submits change on `/campaigns` page
2. Frontend calls `PATCH /api/campaigns/:id`
3. Backend detects virtual rented campaign
4. Creates `campaignChangeRequests` record instead of direct update
5. Admin reviews in `/app-console-ops`
6. Admin approves or rejects
7. If approved: Changes applied to campaign
8. User notified (TODO: email notification)

---

## LinkedIn Pages & Admin Management

### Page Admin Workflow

**Why Needed:**
To react as a company page on LinkedIn, the LinkedIn account must be a Content Admin or Super Admin of that page.

**Setup Flow:**

**1. Add Company Page**
```typescript
// User enters company page URL
POST /api/linkedin-pages/lookup
{
  pageUrl: "https://www.linkedin.com/company/example-corp",
  accountId: "user-owned-account-id"
}

// Backend uses Unipile to lookup page details
const response = await fetch(`${UNIPILE_DSN}/api/v1/linkedin/search`, {
  method: 'POST',
  headers: { 'X-API-KEY': UNIPILE_API_KEY },
  body: JSON.stringify({
    account_id: accountId,
    query: companyName,
    category: 'companies'
  })
});

// Extract pageUrn (e.g., "urn:li:organization:12345")
// Create linkedinPages record
```

**2. Follow Page**
```typescript
POST /api/linkedin-pages/:id/force-follow
{
  accountId: "user-owned-account-id"
}

// Backend calls Unipile to follow page
await fetch(`${UNIPILE_DSN}/api/v1/linkedin/pages/${pageUrn}/follow`, {
  method: 'POST',
  headers: { 'X-API-KEY': UNIPILE_API_KEY },
  body: JSON.stringify({ account_id: accountId })
});
```

**3. User Grants Admin Access**
- User manually logs into LinkedIn
- Goes to company page settings
- Adds the LinkedIn profile as Content Admin or Super Admin

**4. Verify Admin Status**
```typescript
POST /api/linkedin-pages/:id/verify-admin
{
  accountId: "user-owned-account-id"
}

// Backend calls Unipile to check admin status
const response = await fetch(`${UNIPILE_DSN}/api/v1/linkedin/pages/${pageUrn}/admins`, {
  headers: { 'X-API-KEY': UNIPILE_API_KEY, 'X-ACCOUNT-ID': accountId }
});

// Check if account's personUrn is in admin list
const admins = await response.json();
const isAdmin = admins.some(admin => admin.personUrn === account.personUrn);

if (isAdmin) {
  // Update page: isVerified = true, primaryAdminAccountId = accountId
  // Create pageAdminLinks record
}
```

**5. React as Page**
```typescript
// When creating campaign
{
  reactActorType: "organization",
  reactAsActorUrn: "urn:li:organization:12345", // pageUrn
  reactAsPageId: "verified-page-id"
}

// Scheduler uses organization URN for reactions
await executeReaction(postUrn, reactionType, pageUrn, accountId);
```

### Virtual Admin Accounts

**Use Case:** User doesn't have admin access to company page, but wants to react as page.

**Flow:**
1. Admin adds virtual account to pool with admin access to target page
2. User requests virtual account for their page
3. Admin assigns virtual account to user's page
4. System creates `pageAdminLinks` record with `isVirtual: true`
5. Virtual account used for page reactions
6. Admin can revoke access at any time

**Limitations:**
- User cannot see virtual account details
- Admin controls all assignments
- Virtual accounts cannot be used for personal profile reactions

---

## Virtual Rented Accounts System

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│              Virtual Accounts Pool (Admin Only)              │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Virtual Account 1                                   │  │
│  │  - Status: available                                 │  │
│  │  - Unipile ID: acc_xxxxx                            │  │
│  │  - Display Name: John Smith                         │  │
│  │  - Assigned To: null                                 │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Virtual Account 2                                   │  │
│  │  - Status: assigned                                  │  │
│  │  - Unipile ID: acc_yyyyy                            │  │
│  │  - Assigned To: Campaign XYZ (User ABC)             │  │
│  │  - Assigned At: 2025-12-15                          │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Virtual Account 3                                   │  │
│  │  - Status: maintenance                               │  │
│  │  - Notes: Needs re-authentication                   │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                  User Creates Campaign                       │
│  - accountSource: "virtual_rented"                          │
│  - approvalStatus: "pending"                                │
│  - status: "pending_approval"                               │
└─────────────────────────────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────┐
│             Admin Reviews Campaign Request                   │
│  - Checks feed URL appropriateness                          │
│  - Reviews filter template                                  │
│  - Selects available virtual account                        │
│  - Approves or rejects                                      │
└─────────────────────────────────────────────────────────────┘
                          ▼ (if approved)
┌─────────────────────────────────────────────────────────────┐
│                  Campaign Activated                          │
│  - approvalStatus: "approved"                               │
│  - status: "active"                                         │
│  - virtualAccountId: assigned account ID                    │
│  - Virtual account status: "assigned"                       │
└─────────────────────────────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────┐
│               Scheduler Executes Campaign                    │
│  - Uses virtual account's unipileAccountId                  │
│  - User never sees account details                          │
│  - Admin can revoke access anytime                          │
└─────────────────────────────────────────────────────────────┘
```

### Admin Operations

**Add Virtual Account:**
```typescript
POST /api/admin/virtual-accounts
{
  unipileAccountId: "acc_xxxxx", // From Unipile
  displayName: "John Smith",
  profileUrl: "https://linkedin.com/in/john-smith",
  personUrn: "urn:li:person:xxxxx",
  notes: "Account for tech industry campaigns"
}
```

**Assign to Campaign:**
```typescript
POST /api/admin/approve-campaign/:campaignId
{
  virtualAccountId: "virtual-account-id",
  approvalNotes: "Approved - appropriate feed and filters"
}

// Updates:
// - campaign.approvalStatus = "approved"
// - campaign.status = "active"
// - campaign.virtualAccountId = virtualAccountId
// - virtualAccount.status = "assigned"
// - virtualAccount.assignedCampaignId = campaignId
// - virtualAccount.assignedUserId = campaign.userId
// - virtualAccount.assignedAt = now()
```

**Unassign / Revoke:**
```typescript
POST /api/admin/virtual-accounts/:id/unassign

// Updates:
// - virtualAccount.status = "available"
// - virtualAccount.assignedCampaignId = null
// - virtualAccount.assignedUserId = null
// - campaign.status = "paused"
// - campaign.virtualAccountId = null
```

**Maintenance Mode:**
```typescript
PATCH /api/admin/virtual-accounts/:id
{
  status: "maintenance",
  notes: "Account needs re-authentication"
}

// If assigned:
// - Pause associated campaign
// - Notify user (TODO)
```

### User Experience

**User Perspective:**
1. Creates campaign, selects "Request Virtual Account"
2. Sees status: "Pending Admin Approval"
3. Receives notification when approved (TODO)
4. Campaign starts running automatically
5. Can see reactions in statistics, but not account details
6. If account revoked: Campaign paused, notification sent (TODO)

**User Limitations:**
- Cannot see virtual account credentials
- Cannot modify campaign without admin approval
- Cannot transfer virtual account to another campaign
- Admin can revoke access at any time

---

## Affiliate MLM Program

### Commission Structure

```typescript
const MLM_COMMISSION_RATES = {
  1: 0.15, // 15% for direct referrals
  2: 0.10, // 10% for 2nd level
  3: 0.05  // 5% for 3rd level
};

const COMMISSION_TYPES = {
  TRIAL_CONVERSION: "One-time commission when trial converts to paid",
  RECURRING_MONTHLY: "Monthly commission on recurring subscriptions",
  LIFETIME_PURCHASE: "One-time commission on lifetime purchases"
};
```

### Referral Flow

**1. Affiliate Joins Program**
```typescript
POST /api/affiliate
// Creates affiliate record with unique 8-character code
{
  userId: "user-id",
  affiliateCode: "ABC12345", // Random generated
  paypalEmail: "affiliate@example.com"
}
```

**2. Share Referral Link**
```
https://warmlike.com/ref/ABC12345
```

**3. Visitor Arrives**
```typescript
// Referral page (/ref/:code)
GET /api/affiliate/validate/:code
// If valid, store in localStorage: referralCode = "ABC12345"
// Redirect to landing page
```

**4. Visitor Registers**
```typescript
POST /api/auth/register
{
  username: "newuser",
  email: "new@example.com",
  password: "secure123",
  referralCode: "ABC12345" // From localStorage
}

// Backend:
// 1. Create user with referredByAffiliateId = affiliate.id
// 2. Build referral chain up to 3 levels:

// Level 1: Direct referral
createReferral({
  affiliateId: level1Affiliate.id,
  referredUserId: newUser.id,
  level: 1
});

// Level 2: Referrer's referrer
if (level1Affiliate.referredByAffiliateId) {
  createReferral({
    affiliateId: level2Affiliate.id,
    referredUserId: newUser.id,
    level: 2
  });
}

// Level 3: Referrer's referrer's referrer
if (level2Affiliate.referredByAffiliateId) {
  createReferral({
    affiliateId: level3Affiliate.id,
    referredUserId: newUser.id,
    level: 3
  });
}
```

**5. User Subscribes**
```typescript
// Stripe checkout.session.completed webhook
async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const userId = session.metadata.userId;
  const transactionAmount = session.amount_total; // cents
  const transactionId = session.payment_intent;
  
  // Get all referral levels for this user
  const referrals = await storage.getReferralsByReferredUser(userId);
  
  // Process commissions for each level
  for (const referral of referrals) {
    const rate = MLM_COMMISSION_RATES[referral.level];
    const commissionAmount = Math.round(transactionAmount * rate);
    
    // Create commission record
    await storage.createAffiliateCommission({
      affiliateId: referral.affiliateId,
      referralId: referral.id,
      transactionId,
      transactionAmount,
      commissionAmount,
      commissionRate: `${rate * 100}% (Level ${referral.level})`,
      level: referral.level,
      status: "pending"
    });
    
    // Update affiliate earnings
    await storage.updateAffiliate(referral.affiliateId, {
      pendingEarnings: sql`pending_earnings + ${commissionAmount}`,
      totalEarnings: sql`total_earnings + ${commissionAmount}`
    });
    
    // Mark referral as converted
    await storage.updateReferral(referral.id, { converted: true });
  }
}
```

**6. Recurring Payments**
```typescript
// Stripe invoice.payment_succeeded webhook
async function handleInvoiceSucceeded(invoice: Stripe.Invoice) {
  const customerId = invoice.customer;
  const transactionAmount = invoice.amount_paid;
  const transactionId = invoice.payment_intent;
  
  // Get user by Stripe customer ID
  const user = await storage.getUserByStripeCustomerId(customerId);
  
  // Process commissions (same logic as checkout.completed)
  // Only for monthly recurring subscriptions, not trials
}
```

### Payout Process

**Request Payout:**
```typescript
POST /api/affiliate/request-payout
{
  amount: 10000 // $100.00 minimum
}

// Validation:
if (affiliate.pendingEarnings < 10000) {
  throw new Error("Minimum payout is $100");
}

// Create payout request
await storage.createAffiliatePayout({
  affiliateId: affiliate.id,
  amount: affiliate.pendingEarnings,
  paypalEmail: affiliate.paypalEmail,
  status: "pending"
});
```

**Admin Processes Payout:**
```typescript
POST /api/admin/process-payout
{
  payoutId: "payout-id",
  paypalTransactionId: "PAYPAL-TXN-123",
  adminNote: "Paid via PayPal on 2025-12-30"
}

// Updates:
// - payout.status = "processed"
// - payout.processedAt = now()
// - payout.paypalTransactionId = "PAYPAL-TXN-123"
// - affiliate.pendingEarnings = 0
// - affiliate.paidEarnings += payout.amount
```

### Dashboard Stats

**Affiliate Dashboard (/affiliate):**
```typescript
GET /api/affiliate
{
  affiliate: {
    id: "aff-id",
    affiliateCode: "ABC12345",
    paypalEmail: "affiliate@example.com",
    totalEarnings: 45000,    // $450.00
    pendingEarnings: 12500,  // $125.00
    paidEarnings: 32500,     // $325.00
    totalReferrals: 15
  },
  referrals: [
    {
      id: "ref-1",
      referredUserEmail: "user1@example.com",
      level: 1,
      converted: true,
      createdAt: "2025-11-15T10:00:00Z"
    },
    {
      id: "ref-2",
      referredUserEmail: "user2@example.com",
      level: 2,
      converted: false,
      createdAt: "2025-12-01T14:30:00Z"
    }
  ],
  commissions: [
    {
      id: "comm-1",
      transactionAmount: 4900,    // $49.00
      commissionAmount: 735,      // $7.35 (15%)
      commissionRate: "15% (Level 1)",
      level: 1,
      status: "pending",
      createdAt: "2025-12-20T09:00:00Z"
    }
  ],
  payouts: [
    {
      id: "payout-1",
      amount: 32500,              // $325.00
      status: "processed",
      requestedAt: "2025-12-15T10:00:00Z",
      processedAt: "2025-12-16T15:30:00Z"
    }
  ]
}
```

---

## Email System

### Email Provider: Resend

**Configuration:**
```typescript
// server/email.ts
import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendEmail(options: SendEmailOptions) {
  const { data, error } = await resend.emails.send({
    from: 'WarmLike <no-reply@warmlike.com>',
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text,
    replyTo: 'support@warmlike.com'
  });
  
  if (error) {
    console.error('[Email] Send error:', error);
    return { success: false, error: error.message };
  }
  
  return { success: true, messageId: data.id };
}
```

### Email Templates

**1. Password Reset**
```typescript
async function sendPasswordResetEmail(email: string, token: string) {
  const resetUrl = `https://warmlike.com/reset-password?token=${token}`;
  
  await sendEmail({
    to: email,
    subject: 'Reset Your WarmLike Password',
    html: `
      <h1>Reset Your Password</h1>
      <p>Click the link below to reset your password:</p>
      <a href="${resetUrl}">${resetUrl}</a>
      <p>This link expires in 1 hour.</p>
    `
  });
}
```

**2. Welcome Email (TODO)**
```typescript
async function sendWelcomeEmail(email: string, firstName: string) {
  await sendEmail({
    to: email,
    subject: 'Welcome to WarmLike!',
    html: `
      <h1>Welcome ${firstName}!</h1>
      <p>Thanks for signing up for WarmLike.</p>
      <p>Get started by connecting your LinkedIn account.</p>
    `
  });
}
```

**3. Subscription Confirmation (TODO)**
**4. Campaign Approval Notification (TODO)**
**5. Payment Receipt (TODO)**

---

## Environment Variables

### Required Variables

```bash
# Database
DATABASE_URL="postgresql://user:pass@host:5432/warmlike"

# Session
SESSION_SECRET="random-64-char-string"

# Stripe
STRIPE_SECRET_KEY="sk_live_xxxxx"
STRIPE_WEBHOOK_SECRET="whsec_xxxxx"
STRIPE_PRICE_OWNED="price_xxxxx"    # $49/mo owned plan
STRIPE_PRICE_RENTED="price_xxxxx"   # $99/mo rented plan
STRIPE_PRICE_ONETIME="price_xxxxx"  # $499 lifetime plan

# Unipile (LinkedIn Integration)
UNIPILE_API_KEY="unipile_api_key"
UNIPILE_DSN="https://api.unipile.com" # or custom domain

# Email
RESEND_API_KEY="re_xxxxx"

# Production Only
NODE_ENV="production"
```

### Optional Variables

```bash
# Google OAuth
GOOGLE_CLIENT_ID="xxxxx.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="xxxxx"

# reCAPTCHA
RECAPTCHA_SECRET_KEY="6Lxxxxx"
VITE_RECAPTCHA_SITE_KEY="6Lxxxxx" # Frontend env var

# Development
REPLIT_DEV_DOMAIN="your-repl.replit.dev"
```

---

## Development Guide

### Prerequisites

```bash
node >= 18.x
npm >= 9.x
PostgreSQL >= 14.x
```

### Setup

```bash
# 1. Clone repository
git clone <repo-url>
cd WarmLike

# 2. Install dependencies
npm install

# 3. Create .env file
cp .env.example .env
# Edit .env with your credentials

# 4. Setup database
npm run db:push # Push Drizzle schema to PostgreSQL

# 5. Start development server
npm run dev
```

### Scripts

```json
{
  "dev": "tsx --env-file=.env server/index.ts",
  "build": "vite build && esbuild server/index.ts --platform=node --packages=external --bundle --format=esm --outdir=dist",
  "start": "NODE_ENV=production node dist/index.js",
  "check": "tsc",
  "db:push": "drizzle-kit push"
}
```

### Development Workflow

1. **Backend Changes**: Edit files in `server/`, server auto-restarts
2. **Frontend Changes**: Edit files in `client/src/`, Vite HMR updates browser
3. **Schema Changes**: 
   - Edit `shared/schema.ts`
   - Run `npm run db:push` to apply changes
   - Restart server
4. **Type Checking**: Run `npm run check` before committing

### Database Migrations

```bash
# Generate migration SQL
npx drizzle-kit generate:pg

# Push schema directly (development)
npm run db:push

# Apply migrations (production)
npx drizzle-kit migrate
```

### Production Build

```bash
# Build both frontend and backend
npm run build

# Output:
# - dist/index.js (bundled backend)
# - dist/public/ (static frontend assets)

# Run production server
npm start
```

### Architecture Decisions

**Why Express + Vite?**
- Express handles API routes and session management
- Vite provides fast HMR for frontend development
- In production, Express serves static Vite build

**Why Drizzle ORM?**
- Type-safe queries with TypeScript
- SQL-like syntax (easy to understand)
- No magic, explicit queries
- Excellent TypeScript integration

**Why TanStack Query?**
- Automatic caching and revalidation
- Optimistic updates
- Parallel queries
- Error handling

**Why Session-based Auth?**
- Simpler than JWT for full-stack apps
- Server-side session invalidation
- No token refresh complexity
- Secure by default (HTTP-only cookies)

---

## API Quick Reference

### Authentication
- `POST /api/auth/register` - Create account
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Get current user
- `POST /api/auth/forgot-password` - Request reset
- `POST /api/auth/reset-password` - Reset password

### Campaigns
- `GET /api/campaigns` - List campaigns
- `POST /api/campaigns` - Create campaign
- `PATCH /api/campaigns/:id` - Update campaign
- `DELETE /api/campaigns/:id` - Delete campaign
- `POST /api/campaigns/:id/run-now` - Manual trigger

### LinkedIn Accounts
- `GET /api/linkedin-accounts` - List accounts
- `POST /api/linkedin-accounts` - Add account (testing)
- `DELETE /api/linkedin-accounts/:id` - Disconnect
- `POST /api/unipile/auth-url` - Get connection URL

### LinkedIn Pages
- `GET /api/linkedin-pages` - List pages
- `POST /api/linkedin-pages/lookup` - Lookup page
- `POST /api/linkedin-pages/:id/force-follow` - Follow page
- `POST /api/linkedin-pages/:id/verify-admin` - Verify admin

### Subscriptions
- `GET /api/subscription/entitlements` - Get limits
- `POST /api/payments/stripe/create-checkout-session` - Subscribe
- `POST /api/payments/stripe/create-portal-session` - Manage billing

### Affiliates
- `GET /api/affiliate` - Get affiliate data
- `POST /api/affiliate` - Join program
- `POST /api/affiliate/request-payout` - Request payout
- `GET /api/affiliate/validate/:code` - Validate code

### Admin
- `GET /api/admin/stats` - Platform stats
- `GET /api/admin/pending-campaign-approvals` - Pending campaigns
- `POST /api/admin/approve-campaign/:id` - Approve campaign
- `GET /api/admin/virtual-accounts` - Virtual account pool
- `POST /api/admin/virtual-accounts/:id/assign` - Assign account
- `GET /api/admin/affiliate-payouts` - Payout requests
- `POST /api/admin/process-payout` - Process payout

---

## Key Implementation Files

### Backend (server/)
- `index.ts` - Server entry, middleware setup (133 lines)
- `routes.ts` - API endpoints (4,379 lines)
- `storage.ts` - Database layer (1,425 lines)
- `scheduler.ts` - Campaign executor (1,050 lines)
- `subscription-middleware.ts` - Paywall (287 lines)
- `email.ts` - Email service (440 lines)

### Frontend (client/src/)
- `App.tsx` - Main app + routing (160 lines)
- `pages/dashboard.tsx` - User dashboard
- `pages/campaigns.tsx` - Campaign management
- `pages/accounts.tsx` - Account connections
- `pages/pages.tsx` - LinkedIn pages
- `pages/subscription.tsx` - Billing management
- `pages/affiliate.tsx` - Affiliate dashboard
- `pages/admin.tsx` - Admin console

### Shared (shared/)
- `schema.ts` - Database schema (437 lines)
- `subscription.ts` - Subscription logic (245 lines)

---

*This documentation is comprehensive and up-to-date as of December 30, 2025. For the most current information, refer to the actual source code.*
