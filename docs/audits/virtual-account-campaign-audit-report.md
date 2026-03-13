# Virtual Account Campaign Management System - Comprehensive Audit Report

**Date:** 2026-02-12  
**Audit Scope:** End-to-end analysis of virtual account campaign management, moderation workflow, and data integrity  
**Critical Focus:** Feed and filter edit save failures, moderation workflow triggers

---

## Executive Summary

This audit identified **7 critical bugs** and **3 moderate issues** preventing successful campaign execution for virtual account campaigns. The most severe issue is that **feed updates completely bypass the moderation workflow**, allowing changes to go live immediately without admin approval for virtual_rented campaigns.

### Severity Classification
- 🔴 **CRITICAL (P0):** 3 bugs - System integrity compromised, data corruption
- 🟠 **HIGH (P1):** 2 bugs - Feature not working as intended
- 🟡 **MEDIUM (P2):** 2 bugs - Inconsistent behavior, missing features
- 🟢 **LOW (P3):** 3 issues - Code quality, logging improvements

---

## Bug #1: Feed Updates Bypass Moderation Workflow (CRITICAL)

### Severity: 🔴 CRITICAL (P0)

### Location
- [`server/routes.ts:1359-1386`](server/routes.ts:1359) - Feed PATCH route

### Description
The feed update endpoint (`PATCH /api/feeds/:id`) updates feeds directly without any moderation workflow, even when campaigns using the feed are virtual_rented accounts that require admin approval for changes.

### Root Cause Analysis
```typescript
// server/routes.ts:1359-1386
app.patch("/api/feeds/:id", async (req, res) => {
  // ... authentication check ...
  
  const feedUpdates = {
    ...(req.body.name !== undefined && { name: req.body.name }),
    ...(req.body.url !== undefined && { url: req.body.url }),
    ...(searchParams !== undefined && { searchParams }),
  };
  const updated = await storage.updateFeed(req.params.id, feedUpdates);
  res.json(updated);  // NO MODERATION CHECK!
});
```

**Missing Logic:**
1. No check for campaigns using this feed
2. No differentiation between owned vs virtual_rented campaigns
3. No creation of `campaignChangeRequests` for pending changes
4. No propagation of `searchParams` changes to affected campaigns

### Impact
- Virtual account campaign operators can modify feed parameters without admin approval
- Changes go live immediately, bypassing the 48-hour grace period
- Violates the core moderation requirement for virtual accounts

### Evidence from Code Comparison
The filter template update route correctly implements moderation:

```typescript
// server/routes.ts:3129-3215 - Filter Template PATCH (CORRECT IMPLEMENTATION)
app.patch("/api/filter-templates/:id", async (req, res) => {
  // Check if any active campaigns use this filter template
  const usageCount = await storage.getFilterTemplateUsageCount(req.params.id);
  
  if (usageCount > 0) {
    const affectedCampaigns = await storage.getFilterTemplateUsageDetails(req.params.id, 10);
    const rentedCampaignsAffected = affectedCampaigns.filter(c => c.accountSource === 'virtual_rented');
    
    // Create change requests only for rented campaigns
    for (const campaign of rentedCampaignsAffected) {
      await storage.createCampaignChangeRequest({
        campaignId: campaign.id,
        pendingFilterTemplateId: req.params.id,
        status: "pending",
      });
    }
  }
});
```

The feed update route has **ZERO** of this logic.

---

## Bug #2: Missing Feed Usage Tracking Functions (HIGH)

### Severity: 🟠 HIGH (P1)

### Location
- [`server/storage.ts:1483-1503`](server/storage.ts:1483) - Filter template usage functions exist
- Missing: `getFeedUsageCount()` and `getFeedUsageDetails()` functions

### Description
The storage layer has usage tracking functions for filter templates but not for feeds, making it impossible to implement moderation for feed changes.

### Root Cause Analysis
Filter template usage functions exist:
```typescript
// server/storage.ts:1483-1503
async getFilterTemplateUsageCount(templateId: string): Promise<number> {
  const result = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(campaigns)
    .where(eq(campaigns.filterTemplateId, templateId));
  return result[0]?.count || 0;
}

async getFilterTemplateUsageDetails(templateId: string, limit: number = 5): Promise<Array<...>> {
  // Returns campaign details using this filter
}
```

**Missing equivalent functions for feeds:**
- `getFeedUsageCount(feedId: string): Promise<number>`
- `getFeedUsageDetails(feedId: string, limit?: number): Promise<Array<{id, name, status, accountSource}>>`

### Impact
- Cannot determine which campaigns are affected by feed changes
- Cannot implement moderation workflow for feed updates
- Blocks fix for Bug #1

---

## Bug #3: Data Corruption - Both Account IDs Set (CRITICAL)

### Severity: 🔴 CRITICAL (P0)

### Location
- [`server/storage.ts:600-603`](server/storage.ts:600) - Warning logged but update proceeds
- [`server/scheduler.ts:1645-1650`](server/scheduler.ts:1645) - Detection in scheduler
- [`server/work-processor.ts:50-76`](server/work-processor.ts:50) - Execution continues despite corruption

### Description
Campaigns can have both `linkedinAccountId` and `virtualAccountId` set simultaneously, violating the database constraint that a campaign should have exactly one account type.

### Evidence from Running System
```
[DEBUG] Campaign: "test3" | status: active | isProcessing: false | nextRunAt: 2026-02-12T00:22:44.843Z | frequency: 15 [INVALID - BOTH SET!]
[ERROR]   -> linkedinAccountId: 8451ef9f-3997-4afc-9d49-7523371c7bbe, virtualAccountId: be2f52f9-f303-47d9-958e-54c4f5e058be
```

### Root Cause Analysis
The constraint check in `updateCampaign` only throws an error when **updating** account fields:

```typescript
// server/storage.ts:592-603
const isUpdatingLinkedinAccount = updates.linkedinAccountId !== undefined;
const isUpdatingVirtualAccount = updates.virtualAccountId !== undefined;

if (isUpdatingLinkedinAccount || isUpdatingVirtualAccount) {
  if (mergedLinkedinAccountId && mergedVirtualAccountId) {
    throw new Error("Campaign cannot have both linkedinAccountId and virtualAccountId");
  }
} else if (mergedLinkedinAccountId && mergedVirtualAccountId) {
  // Data corruption exists - allow non-account updates but warn
  console.warn(`Campaign ${id} has both account IDs set - data corruption detected`);
  // ⚠️ UPDATE PROCEEDS ANYWAY!
}
```

**Problems:**
1. Warning is logged but update proceeds
2. No automatic cleanup of corrupted data
3. No database-level constraint to prevent this state
4. Work processor continues execution using `linkedinAccountId` as fallback

### Impact
- Campaigns may execute with unintended account
- Unpredictable behavior in account selection
- Data integrity compromised

---

## Bug #4: searchParams Not Propagated from Feed Updates (HIGH)

### Severity: 🟠 HIGH (P1)

### Location
- [`server/routes.ts:1359-1386`](server/routes.ts:1359) - Feed update route
- [`server/routes.ts:1781-1783`](server/routes.ts:1781) - Campaign creation syncs searchParams

### Description
When a feed's `searchParams` are updated, campaigns using that feed do not receive the updated search parameters. The `searchParams` are only synced during campaign creation or when `feedId` changes.

### Root Cause Analysis
Campaign creation correctly syncs `searchParams`:
```typescript
// server/routes.ts:1781-1783
if (req.body.feedId) {
  const feed = await storage.getFeed(req.body.feedId);
  if (feed?.searchParams) {
    campaignData.searchParams = feed.searchParams;
  }
}
```

But feed updates do NOT propagate:
```typescript
// server/routes.ts:1376-1382
const feedUpdates = {
  ...(req.body.name !== undefined && { name: req.body.name }),
  ...(req.body.url !== undefined && { url: req.body.url }),
  ...(searchParams !== undefined && { searchParams }),
  // ❌ NO PROPAGATION TO CAMPAIGNS!
};
const updated = await storage.updateFeed(req.params.id, feedUpdates);
```

### Impact
- Campaigns continue using outdated search parameters
- Feed edits appear to "not save" from user perspective
- Inconsistent state between feed and campaign

---

## Bug #5: Protected Fields Logic Bypass in Routes (MEDIUM)

### Severity: 🟡 MEDIUM (P2)

### Location
- [`server/storage.ts:610-645`](server/storage.ts:610) - Protected fields logic
- [`server/routes.ts:2008-2096`](server/routes.ts:2008) - Campaign update route

### Description
There are two separate implementations of the protected fields/moderation logic:
1. In `storage.ts:updateCampaign()` - checks protected fields
2. In `routes.ts` campaign PATCH route - creates change requests

This creates potential for inconsistency and bypass.

### Root Cause Analysis
Storage layer protected fields:
```typescript
// server/storage.ts:610-645
const PROTECTED_FIELDS = ['feedId', 'filterTemplateId', 'linkedinAccountId', 'virtualAccountId', 
                          'reactActorType', 'reactAsActorUrn', 'reactionType', 'frequency'];
const isProtected = (campaign.status === 'active' || campaign.approvalStatus === 'approved');

if (isProtected) {
  // Creates change request for protected field changes
}
```

Route layer also handles this:
```typescript
// server/routes.ts:2008-2096
if (isAnyRented && campaign.status !== 'pending_approval') {
  // Creates change request for rented campaigns
}
```

**Problems:**
1. Duplicate logic in two places
2. Different conditions (storage checks `status === 'active'`, routes check `accountSource === 'virtual_rented'`)
3. Storage logic doesn't check `accountSource`, potentially creating change requests for owned campaigns

### Impact
- Potential for duplicate change requests
- Inconsistent moderation behavior
- Confusing codebase maintenance

---

## Bug #6: searchParams Not in Protected Fields List (MEDIUM)

### Severity: 🟡 MEDIUM (P2)

### Location
- [`server/storage.ts:611`](server/storage.ts:611) - PROTECTED_FIELDS array

### Description
The `searchParams` field is not included in the `PROTECTED_FIELDS` array, meaning changes to search parameters don't trigger moderation through the storage layer.

### Root Cause Analysis
```typescript
// server/storage.ts:611
const PROTECTED_FIELDS = ['feedId', 'filterTemplateId', 'linkedinAccountId', 'virtualAccountId', 
                          'reactActorType', 'reactAsActorUrn', 'reactionType', 'frequency'];
// ❌ 'searchParams' is MISSING!
```

However, the `campaignChangeRequests` table schema includes `pendingSearchParams`:
```typescript
// shared/schema.ts:424
pendingSearchParams: jsonb("pending_search_params"),
```

And the approval logic handles it:
```typescript
// server/storage.ts:2059
if (changeRequest.pendingSearchParams !== null) updates.searchParams = changeRequest.pendingSearchParams;
```

### Impact
- `searchParams` changes bypass storage-layer moderation
- Incomplete protection of campaign content

---

## Bug #7: Feed Delete Clears Campaign feedId Without Moderation (CRITICAL)

### Severity: 🔴 CRITICAL (P0)

### Location
- [`server/storage.ts:671-676`](server/storage.ts:671) - deleteFeed function

### Description
When a feed is deleted, all campaigns using that feed have their `feedId` set to `null` without any moderation or notification, even for virtual_rented campaigns.

### Root Cause Analysis
```typescript
// server/storage.ts:671-676
async deleteFeed(id: string): Promise<boolean> {
  // Clear feedId on campaigns using this feed
  await db.update(campaigns).set({ feedId: null }).where(eq(campaigns.feedId, id));
  // ❌ NO MODERATION CHECK!
  // ❌ NO NOTIFICATION!
  
  const result = await db.delete(feeds).where(eq(feeds.id, id)).returning();
  return result.length > 0;
}
```

### Impact
- Active campaigns suddenly lose their feed configuration
- Virtual account campaigns modified without admin approval
- Potential for campaign execution failures

---

## Additional Issues (LOW Priority)

### Issue #1: Unknown Actor URN Format
**Location:** [`server/scheduler.ts`](server/scheduler.ts) - Multiple occurrences  
**Evidence:** `[Scheduler] Unknown actor URN format: urn:li:fsd_company:107697030`  
**Impact:** Logging noise, potential missed reactions for company posts

### Issue #2: Inconsistent Logging
**Location:** Various files  
**Impact:** Difficult to trace moderation workflow execution

### Issue #3: Missing Indexes
**Location:** Database schema  
**Impact:** Performance degradation with scale for feed/campaign lookups

---

## Recommended Fix Priority

### Phase 1: Critical Fixes (Immediate)

1. **Add Feed Usage Functions** (Bug #2)
   ```typescript
   // Add to server/storage.ts
   async getFeedUsageCount(feedId: string): Promise<number> {
     const result = await db
       .select({ count: sql<number>`count(*)::int` })
       .from(campaigns)
       .where(eq(campaigns.feedId, feedId));
     return result[0]?.count || 0;
   }

   async getFeedUsageDetails(feedId: string, limit: number = 5): Promise<Array<{id: string; name: string; status: string; accountSource: string}>> {
     const result = await db
       .select({
         id: campaigns.id,
         name: campaigns.name,
         status: campaigns.status,
         accountSource: campaigns.accountSource
       })
       .from(campaigns)
       .where(eq(campaigns.feedId, feedId))
       .limit(limit);
     return result;
   }
   ```

2. **Implement Feed Update Moderation** (Bug #1)
   - Mirror the filter template update logic
   - Create change requests for virtual_rented campaigns
   - Propagate searchParams changes through moderation

3. **Fix Data Corruption Prevention** (Bug #3)
   - Add database constraint: `CHECK (linkedinAccountId IS NULL OR virtualAccountId IS NULL)`
   - Create migration to clean existing corrupted data
   - Update work processor to halt execution on corrupted campaigns

### Phase 2: High Priority Fixes

4. **Add searchParams Propagation** (Bug #4)
   - When feed is updated, identify affected campaigns
   - For virtual_rented: create change request with `pendingSearchParams`
   - For owned: apply immediately or notify

5. **Fix Feed Delete Moderation** (Bug #7)
   - Check for virtual_rented campaigns before deletion
   - Require admin approval or prevent deletion

### Phase 3: Medium Priority Fixes

6. **Consolidate Protected Fields Logic** (Bug #5)
   - Move all moderation logic to storage layer
   - Remove duplicate logic from routes
   - Add `searchParams` to protected fields (Bug #6)

---

## Architecture Recommendations

### 1. Centralized Moderation Service
Create a `ModerationService` class to handle all moderation logic:

```typescript
class ModerationService {
  async handleFeedUpdate(feedId: string, updates: Partial<Feed>): Promise<ModerationResult> {
    const affectedCampaigns = await storage.getFeedUsageDetails(feedId);
    const rentedCampaigns = affectedCampaigns.filter(c => c.accountSource === 'virtual_rented');
    
    for (const campaign of rentedCampaigns) {
      await this.createChangeRequest(campaign.id, { pendingSearchParams: updates.searchParams });
    }
    
    return { requiresModeration: rentedCampaigns.length > 0, affectedCount: affectedCampaigns.length };
  }
}
```

### 2. Database Constraints
Add check constraints to prevent data corruption:

```sql
ALTER TABLE campaigns 
ADD CONSTRAINT campaign_account_exclusivity 
CHECK (linkedinAccountId IS NULL OR virtualAccountId IS NULL);
```

### 3. Event-Driven Architecture
Consider implementing an event system for feed/filter changes:

```typescript
eventBus.emit('feed:updated', { feedId, changes });
eventBus.on('feed:updated', async (event) => {
  await moderationService.handleFeedUpdate(event.feedId, event.changes);
});
```

---

## Testing Recommendations

### Unit Tests Required
1. Feed usage tracking functions
2. Moderation workflow for feed updates
3. Protected fields validation
4. Account exclusivity constraint

### Integration Tests Required
1. End-to-end feed update → moderation → approval flow
2. Campaign execution with pending changes
3. Data corruption prevention

### Manual Testing Checklist
- [ ] Create feed, assign to virtual_rented campaign, update feed, verify moderation
- [ ] Update feed searchParams, verify propagation to campaign
- [ ] Delete feed with active campaigns, verify behavior
- [ ] Attempt to set both account IDs on campaign, verify rejection

---

## Conclusion

The virtual account campaign management system has significant gaps in its moderation workflow implementation. The most critical issue is that **feed updates completely bypass moderation**, directly contradicting the system's core requirement that all virtual account modifications must go through admin approval.

The fixes are straightforward but require careful implementation to maintain backward compatibility while enforcing the moderation requirements. Priority should be given to implementing feed usage tracking functions and the feed update moderation workflow.

---

**Audit Completed By:** Kilo Code Architect  
**Report Version:** 1.0  
**Next Review:** After Phase 1 fixes implemented
