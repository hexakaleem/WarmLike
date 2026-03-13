# Subscription Plan Implementation Plan

## Overview

This plan outlines the steps to implement the new subscription structure with daily reaction limits:

- **Personal Plan:** 1 personal account, 4 campaigns, 1000 daily reactions
- **Company Plan:** 1 company page, 1 virtual account, 4 campaigns, 1000 daily reactions  
- **Custom plans:** Admin-managed with custom limits

## Phase 1: Plan Definition Updates

### 1.1 Update Shared Subscription Types
**File:** `shared/subscription.ts`

- [ ] Update `SubscriptionTier` type: `type SubscriptionTier = "free" | "personal" | "company" | "onetime" | "custom";`
- [ ] Update `SubscriptionEntitlements` interface to add `maxDailyReactions: number;`
- [ ] Update `TIER_ENTITLEMENTS` with new plan details:
  - `personal`: maxCampaigns: 4, maxOwnedAccounts: 1, canUsePersonalProfile: true, canUseCompanyPages: false, canRequestRentedAccounts: false, maxDailyReactions: 1000
  - `company`: maxCampaigns: 4, maxOwnedAccounts: 0, canUsePersonalProfile: false, canUseCompanyPages: true, canRequestRentedAccounts: true, maxDailyReactions: 1000
- [ ] Update `aggregateEntitlements()` to calculate total daily reactions

### 1.2 Update Server-side Plan Logic
**File:** `server/services/subscription.service.ts`

- [ ] Update `TIER_ENTITLEMENTS_INTERNAL` with same changes as client
- [ ] Update `PLAN_BASE_PRICES_INTERNAL` and `PLAN_MIN_PRICES_INTERNAL`
- [ ] Verify all existing functions work with new plan types

### 1.3 Update Client-side Plan Display
**File:** `client/src/lib/plans.tsx`

- [ ] Replace "Profile/Page Campaigns" with "Personal Plan"
- [ ] Replace "Safe Page-Only Campaigns" with "Company Plan"
- [ ] Update plan details, pricing, and features
- [ ] Update `planHierarchy` for tier comparison: `{ free: 0, personal: 1, onetime: 1, company: 2, custom: 3 }`

## Phase 2: Daily Reaction Limit Implementation

### 2.1 Add Reaction Tracking to Storage
**File:** `shared/schema.ts`

- [ ] Create daily reaction tracking table or extend existing reactionLogs
- [ ] Add method to `storage.ts` to get daily reaction count for user/account

### 2.2 Implement Limit Check Service
**File:** `server/services/reaction-limit.service.ts`

- [ ] Create new service to:
  - Get daily reaction count for user
  - Check if user has reached daily limit before processing
  - Reset daily counts at midnight
  - Calculate remaining reactions for the day

### 2.3 Update Middleware
**File:** `server/middleware/subscription-middleware.ts`

- [ ] Create `checkDailyReactionLimit()` middleware
- [ ] Integrate with work-processor to prevent exceeding limits

### 2.4 Update Work Processor
**File:** `server/services/work-processor.service.ts`

- [ ] Add limit check before applying reactions in `processPage()`
- [ ] Skip processing if daily limit is reached
- [ ] Log limit reached events

## Phase 3: API and Frontend Updates

### 3.1 Add API Endpoint
**File:** `server/routes/reactions.ts` (new file)

- [ ] Create `/api/reactions/usage` endpoint
- [ ] Return daily reaction count and remaining limit for user
- [ ] Accept date parameter for historical data

### 3.2 Update Subscription Endpoint
**File:** `server/routes/subscription.ts`

- [ ] Include daily reaction limits in `/api/subscription/entitlements` response
- [ ] Update aggregated entitlements with daily limits

### 3.3 Update Frontend Display
**File:** `client/src/pages/dashboard.tsx`

- [ ] Add daily reaction usage display
- [ ] Show progress bar or meter
- [ ] Add warning when approaching limit

### 3.4 Update Subscription Page
**File:** `client/src/pages/subscription.tsx`

- [ ] Display daily reaction limit in plan details
- [ ] Show current usage in subscription stats

### 3.5 Update Upgrade Gate Logic
**File:** `client/src/components/upgrade-gate.tsx`

- [ ] Add daily reaction limit checks to gate logic
- [ ] Show upgrade prompt when approaching limit

## Phase 4: Testing and Migration

### 4.1 Test the Changes
- [ ] Test subscription sign-up and upgrade
- [ ] Test campaign creation with new limits
- [ ] Test daily reaction limit enforcement
- [ ] Test multiple subscription aggregation
- [ ] Test custom plan behavior

### 4.2 Migration (if needed)
- [ ] Create migration script for existing subscribers (if changing existing plans)
- [ ] Update Stripe products and prices
- [ ] Handle webhook updates

## Phase 5: Documentation

- [ ] Update README with new plan details
- [ ] Update API documentation
- [ ] Add guide for custom plan management

## File Structure Changes

```
├── shared/
│   ├── subscription.ts (updated)
│   └── schema.ts (updated)
├── server/
│   ├── services/
│   │   ├── subscription.service.ts (updated)
│   │   ├── work-processor.service.ts (updated)
│   │   └── reaction-limit.service.ts (new)
│   ├── middleware/
│   │   └── subscription-middleware.ts (updated)
│   ├── routes/
│   │   └── reactions.ts (new)
│   └── repositories/
│       └── storage.ts (updated)
└── client/
    ├── src/
    │   ├── lib/
    │   │   └── plans.tsx (updated)
    │   ├── pages/
    │   │   ├── dashboard.tsx (updated)
    │   │   └── subscription.tsx (updated)
    │   └── components/
    │       └── upgrade-gate.tsx (updated)
```

## Timeline

1. **Phase 1:** 2-3 days
2. **Phase 2:** 3-4 days  
3. **Phase 3:** 2-3 days
4. **Phase 4:** 2-3 days
5. **Phase 5:** 1 day

## Dependencies

- PostgreSQL database changes
- Stripe product updates (if prices change)
- Frontend UI updates
- Backend API updates

## Risks and Mitigation

- **Data Migration Risk:** Test migration script thoroughly in staging
- **Rate Limiting Impact:** Monitor system performance with new limits
- **Existing Subscribers:** Communicate changes clearly
