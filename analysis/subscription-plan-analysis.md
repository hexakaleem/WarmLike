# Subscription and Campaign Limitation Analysis

## Current Implementation Analysis

Based on my analysis of the codebase, here's how the current system works:

### 1. Current Subscription Plans

The system currently has 5 subscription tiers defined in both server and client:

**Server-side (subscription.service.ts:13-84):**
- `free`: 0 campaigns, 0 accounts (default)
- `owned`: 4 campaigns, 1 owned account ($49/month)
- `rented`: 4 campaigns, 1 account (can be owned or rented) ($99/month)  
- `onetime`: 4 campaigns, 1 owned account ($499 one-time)
- `custom`: unlimited campaigns/accounts (admin-managed)

**Client-side (plans.tsx:4-122):**
- "Profile/Page Campaigns" (owned): $49/month
- "Safe Page-Only Campaigns" (rented): $99/month
- "Lifetime Profile/Page Campaigns" (onetime): $499 one-time
- "Custom Plan": Admin-managed

### 2. Campaign Slot Limitation Logic

**Key Files:**
- `server/middleware/subscription-middleware.ts`
- `shared/subscription.ts`

**Current Logic:**
- Each subscription = 1 account slot + 4 campaign slots
- Multiple subscriptions are additive: 2 subscriptions = 2 accounts + 8 campaigns
- Campaign limit check happens in `checkCampaignLimit()` middleware when activating a campaign
- Aggregate entitlements calculated in `aggregateEntitlements()` function
- Unlimited for custom plans and admin users (-1 = unlimited)

### 3. Daily Reaction Limits

**Current Status:** NO DAILY REACTION LIMITS IMPLEMENTED

- No existing daily reaction tracking in the codebase
- Reactions are logged in `reactionLogs` table but not aggregated by day
- No limits are checked before applying reactions in work-processor.service.ts
- No daily quota management in storage or services

## Changes Needed for New Plan Structure

The new plan structure requires:
- **Personal Plan:** 1 personal account, 4 campaigns, 1000 daily reactions
- **Company Plan:** 1 company page, 1 virtual account, 4 campaigns, 1000 daily reactions
- **Custom plans:** Admin-managed with custom limits

### 1. Subscription Plan Updates

**Changes to shared/subscription.ts:**
- Replace `owned` plan with `personal` plan
- Replace `rented` plan with `company` plan
- Keep `onetime` and `custom` plans (or consider updating)
- Add `maxDailyReactions` field to SubscriptionEntitlements interface
- Update TIER_ENTITLEMENTS with new plan details

**Changes to client/src/lib/plans.tsx:**
- Update plan definitions to match new structure
- Update pricing and features for each plan
- Update planHierarchy for tier comparison

**Changes to server/services/subscription.service.ts:**
- Update TIER_ENTITLEMENTS_INTERNAL
- Update PLAN_BASE_PRICES_INTERNAL and PLAN_MIN_PRICES_INTERNAL

### 2. Daily Reaction Limit Implementation

**Required Additions:**

**1. Storage Layer (shared/schema.ts):**
- Add daily reaction tracking to storage (could be a new table or extension to existing)
- Add method to get daily reaction count for user/account

**2. Business Logic (server/services/):**
- Create daily reaction limit check service
- Add middleware or check before processing reactions
- Add to work-processor.service.ts to check limits before applying reactions

**3. API Routes (server/routes/):**
- Add endpoint to get daily reaction usage for frontend display

**4. Frontend (client/src/):**
- Display daily reaction limit and usage in dashboard/subscription page
- Add warnings when approaching limit
- Update upgrade gate logic to include reaction limit checks

### 3. Aggregated Entitlements Calculation

**Changes to aggregateEntitlements() in shared/subscription.ts:**
- Calculate `maxDailyReactions` based on active subscriptions
- For Personal Plan: 1000 reactions/day per subscription
- For Company Plan: 1000 reactions/day per subscription  
- For Custom Plans: Admin-managed limit
- For multiple subscriptions: Sum the daily reaction limits

### 4. Middleware Updates

**Changes to subscription-middleware.ts:**
- Add `checkDailyReactionLimit()` middleware
- Integrate with work-processor to prevent exceeding limits
- Add to campaign activation flow

## Architecture Proposal

### High-Level Changes

```mermaid
graph TD
    A[Current System] --> B[Update Plan Definitions]
    B --> C[Add Daily Reaction Tracking]
    C --> D[Implement Limit Checks]
    D --> E[Update Frontend Display]
    E --> F[New Plan Structure]
    
    subgraph Storage
        G[reactionLogs]
        H[New dailyReactionUsage table]
    end
    
    subgraph Services
        I[work-processor.service.ts]
        J[subscription.service.ts]
        K[New reaction-limit.service.ts]
    end
    
    subgraph API
        L[New /api/reactions/usage endpoint]
        M[Updated /api/subscription/entitlements endpoint]
    end
    
    subgraph Frontend
        N[Dashboard - Usage Display]
        O[Subscription Page - Plan Details]
        P[Campaign Activation - Limit Checks]
    end
    
    G --> K
    K --> I
    K --> L
    J --> M
    L --> N
    M --> O
    K --> P
```

### New Plan Structure Mapping

| Feature | Personal Plan | Company Plan | Custom Plan |
|---------|----------------|---------------|-------------|
| Max Personal Accounts | 1 | 0 | Custom |
| Max Virtual Accounts | 0 | 1 | Custom |
| Max Campaigns | 4 | 4 | Custom |
| Daily Reactions | 1000 | 1000 | Custom |
| Can Use Personal Profile | ✔️ | ❌ | ✔️ |
| Can Use Company Pages | ❌ | ✔️ | ✔️ |
| Can Request Rented Accounts | ❌ | ✔️ | ✔️ |
| Requires Moderation | ❌ | ✔️ | Custom |

## Implementation Steps

1. Update subscription plan definitions in shared files
2. Add daily reaction tracking to storage
3. Implement limit check service and middleware
4. Update work processor to check limits before reactions
5. Add API endpoint for usage data
6. Update frontend to display limits and usage
7. Test the changes thoroughly
8. Migrate existing subscribers (if needed)

## Files to Modify

**Required Changes:**
- `shared/subscription.ts` - Plan definitions and entitlements
- `shared/schema.ts` - Database schema updates
- `server/services/subscription.service.ts` - Server-side plan logic
- `server/middleware/subscription-middleware.ts` - Limit check middleware
- `server/services/work-processor.service.ts` - Reaction processing
- `server/repositories/storage.ts` - Storage layer updates
- `client/src/lib/plans.tsx` - Client-side plan definitions
- `client/src/pages/subscription.tsx` - Subscription page display
- `client/src/pages/dashboard.tsx` - Usage display

**New Files to Create:**
- `server/services/reaction-limit.service.ts` - Daily reaction limit management
- `server/routes/reactions.ts` - API endpoints for reaction data
