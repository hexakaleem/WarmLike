# Quick Developer Reference - WarmLike

**Quick lookup guide for common development tasks**

---

## 🔍 File Locations

| What | Where |
|------|-------|
| **API Routes** | `server/routes.ts` |
| **Database Schema** | `shared/schema.ts` |
| **Storage Layer** | `server/storage.ts` |
| **Scheduler** | `server/scheduler.ts` |
| **Subscription Logic** | `shared/subscription.ts` |
| **Campaign Status Utils** | `client/src/lib/campaign-status.ts` |
| **Frontend Pages** | `client/src/pages/` |
| **UI Components** | `client/src/components/ui/` (shadcn/ui) |
| **Main App** | `client/src/App.tsx` |

---

## 📍 Common API Endpoints

### Authentication
```typescript
POST   /api/auth/register           // Create account
POST   /api/auth/login              // Login
POST   /api/auth/logout             // Logout
GET    /api/auth/me                 // Get current user
POST   /api/auth/forgot-password    // Request reset
POST   /api/auth/reset-password     // Reset password
```

### Campaigns
```typescript
GET    /api/campaigns               // List campaigns
POST   /api/campaigns               // Create campaign
PATCH  /api/campaigns/:id           // Update campaign
DELETE /api/campaigns/:id           // Delete campaign
POST   /api/campaigns/:id/run-now   // Manual trigger
```

### LinkedIn Accounts
```typescript
GET    /api/linkedin-accounts                          // List accounts
POST   /api/unipile/auth-url                          // Get connection URL
DELETE /api/linkedin-accounts/:id                     // Disconnect
GET    /api/linkedin-accounts/connection-error/:id    // Get error
```

### LinkedIn Pages
```typescript
GET    /api/linkedin-pages                    // List pages
POST   /api/linkedin-pages/lookup             // Lookup page
POST   /api/linkedin-pages/:id/force-follow   // Follow page
POST   /api/linkedin-pages/:id/verify-admin   // Verify admin
```

### Subscriptions
```typescript
GET    /api/subscription/entitlements                          // Get limits
POST   /api/payments/stripe/create-checkout-session            // Subscribe
POST   /api/payments/stripe/create-portal-session              // Billing portal
GET    /api/payments/stripe/billing-history                    // Invoices
POST   /api/payments/stripe/webhook                            // Stripe webhook
```

### Affiliates
```typescript
GET    /api/affiliate                        // Get affiliate data
POST   /api/affiliate                        // Join program
POST   /api/affiliate/request-payout         // Request payout
GET    /api/affiliate/validate/:code         // Validate code
```

### Admin
```typescript
GET    /api/admin/stats                              // Platform stats
GET    /api/admin/pending-campaign-approvals        // Pending campaigns
POST   /api/admin/approve-campaign/:id              // Approve
GET    /api/admin/virtual-accounts                  // Account pool
POST   /api/admin/virtual-accounts/:id/assign      // Assign account
GET    /api/admin/affiliate-payouts                 // Payouts
POST   /api/admin/process-payout                    // Process payout
```

---

## 🏷️ Campaign Status Reference

### Database Statuses (stored)
| Status | Description |
|--------|-------------|
| `active` | Running - scheduler processes it |
| `paused` | Paused by user, system, or needs setup |
| `pending_approval` | Virtual rented - awaiting admin |
| `under_moderation` | Flagged for review |
| `rejected` | Admin rejected |

### UI-Derived Statuses (computed, not stored)
| Status | Condition | Action |
|--------|-----------|--------|
| `pending_account` | Account disconnected/error | Reconnect account |
| `page_setup` | Page admin not verified | Complete page setup |

### Status Utility Functions
```typescript
import {
  getEffectiveCampaignStatus,
  getCampaignProgress,
  getStatusBadgeVariant,
  getStatusLabel,
  getAccountStatusVariant,
  getPageVerificationStatus
} from "@/lib/campaign-status";

// Get effective status (considers account + page states)
const status = getEffectiveCampaignStatus(campaign, account, page);

// Get full progress info for UI
const progress = getCampaignProgress(campaign, account, page);

// Consistent badge styling
<Badge variant={getStatusBadgeVariant(status)}>
  {getStatusLabel(status)}
</Badge>
```

### Status Triggers
| Event | Action |
|-------|--------|
| Account disconnected | Pause all campaigns using that account |
| Page admin verified | Auto-activate approved virtual-rented campaigns |
| Admin approves campaign | Activate if page verified, else keep paused |
| Subscription expires | Scheduler pauses campaigns at runtime |

---

## 🗄️ Database Quick Reference

### Key Tables
```sql
users                  -- User accounts
subscriptions          -- Multi-subscription support
campaigns              -- Automation campaigns
linkedinAccounts       -- Connected accounts
linkedinPages          -- Company pages
pageAdminLinks         -- Admin access
filterTemplates        -- Content filters
virtualAccountsPool    -- Managed accounts
reactionLogs           -- Audit trail
affiliates             -- Affiliate program
referrals              -- MLM chain
affiliateCommissions   -- Commission records
```

### Key Relationships
```typescript
users.id → subscriptions.userId
users.id → campaigns.userId
users.id → linkedinAccounts.userId
users.id → affiliates.userId
campaigns.id → reactionLogs.campaignId
campaigns.linkedinAccountId → linkedinAccounts.id
campaigns.virtualAccountId → virtualAccountsPool.id
linkedinPages.id → pageAdminLinks.pageId
affiliates.id → referrals.affiliateId
```

---

## 💻 Code Patterns

### Storage Interface
```typescript
// ALWAYS use storage interface, never direct Drizzle
import { storage } from "./storage";

// Good ✅
const user = await storage.getUser(id);
const campaigns = await storage.getCampaignsByUser(userId);
await storage.createCampaign(data);

// Bad ❌
const user = await db.select().from(users).where(eq(users.id, id));
```

### Frontend Queries
```typescript
// GET request
const { data, isLoading } = useQuery({
  queryKey: ["/api/campaigns"],
});

// POST/PATCH/DELETE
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

### Subscription Checks
```typescript
// In route handler
app.post("/api/campaigns", requireSubscription(), async (req, res) => {
  const context = req.subscriptionContext;
  // Has: tier, isActive, entitlements, aggregatedEntitlements
});

// Check campaign limit
app.post("/api/campaigns", checkCampaignLimit(), async (req, res) => {
  // Automatically rejects if limit reached
});

// Check account limit
app.post("/api/accounts", checkAccountConnectionLimit(), async (req, res) => {
  // Automatically rejects if limit reached
});
```

### Unipile API Calls
```typescript
const UNIPILE_DSN = process.env.UNIPILE_DSN;
const UNIPILE_API_KEY = process.env.UNIPILE_API_KEY;

const response = await fetch(`${UNIPILE_DSN}/api/v1/endpoint`, {
  method: 'POST',
  headers: {
    'X-API-KEY': UNIPILE_API_KEY,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({ account_id: accountId, ...data })
});
```

---

## 🎯 Common Tasks

### Add New Database Table
1. Define in `shared/schema.ts`:
   ```typescript
   export const myTable = pgTable("my_table", {
     id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
     name: text("name").notNull(),
     createdAt: timestamp("created_at").defaultNow()
   });
   
   export const insertMyTableSchema = createInsertSchema(myTable).omit({
     id: true,
     createdAt: true
   });
   
   export type InsertMyTable = z.infer<typeof insertMyTableSchema>;
   export type MyTable = typeof myTable.$inferSelect;
   ```

2. Add to `IStorage` interface in `server/storage.ts`:
   ```typescript
   interface IStorage {
     getMyTable(id: string): Promise<MyTable | undefined>;
     createMyTable(data: InsertMyTable): Promise<MyTable>;
   }
   ```

3. Implement methods in storage class

4. Push to database: `npm run db:push`

### Add New API Endpoint
1. Add route in `server/routes.ts`:
   ```typescript
   app.get("/api/my-endpoint", async (req, res) => {
     if (!req.session.userId) {
       return res.status(401).json({ message: "Unauthorized" });
     }
     
     try {
       const data = await storage.getMyData(req.session.userId);
       res.json(data);
     } catch (error) {
       console.error("[My Endpoint] Error:", error);
       res.status(500).json({ message: "Internal server error" });
     }
   });
   ```

2. Add frontend query in component:
   ```typescript
   const { data } = useQuery({
     queryKey: ["/api/my-endpoint"],
   });
   ```

### Add New Frontend Page
1. Create `client/src/pages/my-page.tsx`:
   ```typescript
   export default function MyPage() {
     return <div>My Page</div>;
   }
   ```

2. Add route in `client/src/App.tsx`:
   ```typescript
   import MyPage from "@/pages/my-page";
   
   <Route path="/my-page">
     <AuthenticatedLayout>
       <MyPage />
     </AuthenticatedLayout>
   </Route>
   ```

3. Add sidebar link in `client/src/components/app-sidebar.tsx`

### Process Stripe Webhook Event
1. Add handler in webhook route (`server/routes.ts` ~line 2210):
   ```typescript
   switch (event.type) {
     case "my.event.type": {
       const data = event.data.object;
       // Process event
       break;
     }
   }
   ```

2. Update database via storage interface

3. Test with Stripe CLI:
   ```bash
   stripe listen --forward-to localhost:5000/api/payments/stripe/webhook
   stripe trigger my.event.type
   ```

---

## 🔧 Debugging Commands

```bash
# Type checking
npm run check

# Database schema check
npx drizzle-kit check

# Stripe webhook testing
stripe listen --forward-to localhost:5000/api/payments/stripe/webhook
stripe trigger invoice.payment_succeeded

# View logs
# Server logs in terminal
# Frontend logs in browser console
# Unipile logs in server console (prefixed with [Unipile])
```

---

## 🌐 Important URLs (Development)

```
Frontend:  http://localhost:5000
Backend:   http://localhost:5000/api
Stripe Webhooks: http://localhost:5000/api/payments/stripe/webhook
Unipile Webhooks: http://localhost:5000/api/unipile/webhook
```

---

## 📦 Key Dependencies

```json
{
  "express": "^4.21.2",
  "drizzle-orm": "^0.39.1",
  "@neondatabase/serverless": "^0.10.4",
  "stripe": "^19.2.0",
  "resend": "^4.0.0",
  "react": "^18.3.1",
  "@tanstack/react-query": "^5.60.5",
  "wouter": "^3.3.5",
  "zod": "^3.24.2",
  "bcrypt": "^6.0.0"
}
```

---

## 🚨 Common Issues & Solutions

**Issue:** TypeScript errors after schema change
**Solution:** Run `npm run db:push` and restart server

**Issue:** Session not persisting
**Solution:** Check `SESSION_SECRET` in `.env`, clear browser cookies

**Issue:** Stripe webhook failing
**Solution:** Verify `STRIPE_WEBHOOK_SECRET`, use Stripe CLI for local testing

**Issue:** Unipile API errors
**Solution:** Check `UNIPILE_API_KEY` and `UNIPILE_DSN` in `.env`

**Issue:** Campaign not executing
**Solution:** Check:
- Campaign `status` is `active`
- Account `status` is `active` (not `disconnected` or `error`)
- For page reactions: `pageAdminLinks.adminVerified` is `true`
- `lastRunAt` + `frequency` has elapsed
- Subscription is active (scheduler checks at runtime)

**Issue:** Campaign shows "Pending Account" in UI
**Solution:** LinkedIn account is disconnected. Use `getEffectiveCampaignStatus()` to compute UI state.

**Issue:** Campaign shows "Page Setup Required"
**Solution:** Page admin not verified. Complete page setup via verify-admin flow.

**Issue:** Frontend query not updating
**Solution:** Call `queryClient.invalidateQueries()` after mutation

**Issue:** Status badge inconsistent across pages
**Solution:** Use centralized utilities from `@/lib/campaign-status.ts`

---

## 📚 Further Reading

- **Full Documentation:** `PROJECT_DOCUMENTATION.md` (50+ pages)
- **GitHub Copilot Guide:** `.github-copilot-instructions.md`
- **Original Docs:** `DOCUMENTATION.md`
- **Project README:** `README.md`

---

**Last Updated:** February 1, 2026
