# Unified Prompt: Virtual Rented Account System with Admin Moderation

Copy everything between "PROMPT START" and "PROMPT END" into your other Replit project's agent chat.

---

## PROMPT START

I need you to implement a complete **Virtual Rented Account** system. This allows the platform admin to maintain a pool of LinkedIn accounts (connected via Unipile API) that can be assigned to users on request. The user never connects these accounts themselves — the admin adds them to a pool, users request one, admin approves/rejects, and then the user goes through a guided setup to follow the target company page and get verified as a page admin.

This is a multi-layer feature touching: database schema, admin API routes, user API routes, admin panel UI, and user-facing UI.

---

## ARCHITECTURE OVERVIEW

### Entities & Relationships

```
VirtualAccountsPool (admin-managed LinkedIn accounts)
  ├── id, unipileAccountId, displayName, profileUrl, personUrn
  ├── status: "available" | "assigned" | "maintenance" | "error"
  ├── maxUnits (capacity: 4 units default), usedUnits
  ├── assignedUserId, assignedAt, lastActiveAt
  └── notes

RentedAccountRequests (user requests for a virtual account)
  ├── id, userId, campaignId?, feedId?, filterId?, linkedinPageId?
  ├── status: "pending" | "completed" | "rejected"
  └── notes

PageAdminLinks (junction: which accounts are admin of which pages)
  ├── id, pageId
  ├── ownedLinkedinAccountId? OR virtualAccountId? (one or the other)
  ├── role: "content_admin" | "super_admin"
  ├── isVirtual: boolean
  ├── followStatus: "not_following" | "following" | "pending" | "error"
  ├── adminVerified: boolean, adminVerifiedAt
  └── followAttemptedAt, followError, verificationError
```

### Flow Summary

1. **Admin adds accounts to pool** — manually or by importing from Unipile API
2. **User requests a virtual account** — submits a request with their campaign/page context
3. **Admin approves** — selects a virtual account from the pool to assign
4. **User sets up the account** — 3-step wizard: Select Page → Follow Page → Verify Admin
5. **Ongoing moderation** — admin can unassign, release, or reassign accounts

---

## PART 1: DATABASE SCHEMA

### virtual_accounts_pool table

```typescript
export const virtualAccountsPool = pgTable("virtual_accounts_pool", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  unipileAccountId: text("unipile_account_id").notNull(),
  displayName: text("display_name").notNull(),
  profileUrl: text("profile_url"),
  personUrn: text("person_urn"),
  status: text("status").default("available").notNull(),
  maxUnits: integer("max_units").default(4).notNull(),
  usedUnits: integer("used_units").default(0).notNull(),
  assignedUserId: varchar("assigned_user_id").references(() => users.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at"),
  lastActiveAt: timestamp("last_active_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
```

### rented_account_requests table

```typescript
export const rentedAccountRequests = pgTable("rented_account_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  campaignId: varchar("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  feedId: varchar("feed_id").references(() => feeds.id, { onDelete: "set null" }),
  filterId: varchar("filter_id").references(() => filters.id, { onDelete: "set null" }),
  linkedinPageId: varchar("linkedin_page_id").references(() => linkedinPages.id, { onDelete: "set null" }),
  status: text("status").default("pending").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
```

### page_admin_links table (junction for account-page admin relationships)

```typescript
export const pageAdminLinks = pgTable("page_admin_links", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  pageId: varchar("page_id").notNull().references(() => linkedinPages.id, { onDelete: "cascade" }),
  ownedLinkedinAccountId: varchar("owned_linkedin_account_id").references(() => ownedLinkedinAccounts.id, { onDelete: "cascade" }),
  virtualAccountId: varchar("virtual_account_id").references(() => virtualAccountsPool.id, { onDelete: "cascade" }),
  role: text("role").default("content_admin").notNull(),
  isVirtual: boolean("is_virtual").default(false).notNull(),
  followStatus: text("follow_status").default("not_following"),
  followAttemptedAt: timestamp("follow_attempted_at"),
  followError: text("follow_error"),
  adminVerified: boolean("admin_verified").default(false).notNull(),
  adminVerifiedAt: timestamp("admin_verified_at"),
  verificationError: text("verification_error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
```

### Campaign table additions

Add these fields to the campaigns table:

```typescript
virtualAccountId: varchar("virtual_account_id").references(() => virtualAccountsPool.id, { onDelete: "set null" }),
accountSource: text("account_source").default("owned"), // "owned" or "virtual_rented"
approvalStatus: text("approval_status"), // null, "pending", "approved", "rejected"
approvedBy: varchar("approved_by"),
approvedAt: timestamp("approved_at"),
approvalNotes: text("approval_notes"),
```

---

## PART 2: BACKEND — UNIPILE API INTEGRATION FUNCTIONS

These are server-side helper functions that interact with the Unipile API. They require `UNIPILE_API_KEY` and `UNIPILE_DSN` environment variables.

### Force Follow Organization

Makes a virtual account follow a LinkedIn company page via Unipile's LinkedIn voyager proxy endpoint.

```typescript
async function forceFollowOrganization(
  unipileAccountId: string,
  organizationUrn: string
): Promise<{ success: boolean; error?: string }> {
  const unipileApiKey = process.env.UNIPILE_API_KEY;
  let unipileDsn = process.env.UNIPILE_DSN;
  if (!unipileApiKey || !unipileDsn) return { success: false, error: "Unipile configuration missing" };
  if (!unipileDsn.startsWith('http')) unipileDsn = `https://${unipileDsn}`;

  try {
    // Convert organization URN to fsd_followingState format
    // Input: urn:li:organization:12345 or urn:li:company:12345 or urn:li:fsd_company:12345
    // Output: urn:li:fsd_followingState:urn:li:fsd_company:12345
    let fsdUrn = organizationUrn;
    const orgMatch = organizationUrn.match(/urn:li:(organization|company|fsd_company):(.+)/);
    if (orgMatch) {
      fsdUrn = `urn:li:fsd_followingState:urn:li:fsd_company:${orgMatch[2]}`;
    }

    const response = await fetch(`${unipileDsn}/api/v1/linkedin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-KEY": unipileApiKey },
      body: JSON.stringify({
        body: { patch: { "$set": { following: true } } },
        account_id: unipileAccountId,
        method: "POST",
        request_url: `https://www.linkedin.com/voyager/api/feed/dash/followingStates/${fsdUrn}`,
        encoding: false,
      }),
    });

    if (!response.ok) return { success: false, error: `Follow failed: ${response.status}` };
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
```

### Get Company Profile

Fetches a company's profile from Unipile to extract `viewer_permissions` for admin verification.

```typescript
async function getCompanyProfile(
  unipileAccountId: string,
  companyIdentifier: string
): Promise<{ urn: string; name: string; raw?: any } | null> {
  const unipileApiKey = process.env.UNIPILE_API_KEY;
  let unipileDsn = process.env.UNIPILE_DSN;
  if (!unipileApiKey || !unipileDsn) return null;
  if (!unipileDsn.startsWith('http')) unipileDsn = `https://${unipileDsn}`;

  try {
    const response = await fetch(
      `${unipileDsn}/api/v1/linkedin/company/${encodeURIComponent(companyIdentifier)}?account_id=${unipileAccountId}`,
      { headers: { "X-API-KEY": unipileApiKey } }
    );
    if (!response.ok) return null;
    const data = await response.json();
    const urn = data.urn || data.company_urn || data.organization_urn || data.entity_urn ||
      (data.id ? `urn:li:organization:${data.id}` : null);
    if (!urn) return null;
    return { urn, name: data.name || companyIdentifier, raw: data };
  } catch (error) {
    return null;
  }
}
```

### Verify Admin Role

Checks if the virtual account has admin privileges on the company page by inspecting `viewer_permissions` from the company profile.

```typescript
function isAdminFromViewerPermissions(viewerPermissions: any): { isAdmin: boolean; reason?: string } {
  if (!viewerPermissions || typeof viewerPermissions !== 'object') return { isAdmin: false };
  const adminKeys = [
    'canManageAdminRoles', 'canAssignRoles', 'canEditOrganizationDetails',
    'canManageOrganizationSettings', 'canEditPendingAdministrators',
    'canManageIntegrations', 'canApproveContent', 'canEditPageTheme',
    'canPublishNewsletters', 'canReadAdminDashboard', 'canReadAdministrators',
    'canSeeOrganizationAdministrativePage', 'canManageOrganizationalPageFollow',
    'canManageCareerPages', 'canEditProducts', 'canEditCurators'
  ];
  for (const k of adminKeys) {
    if (viewerPermissions[k] === true) return { isAdmin: true, reason: k };
  }
  if (Array.isArray(viewerPermissions.organizationRoles)) {
    const adminRole = viewerPermissions.organizationRoles.find((r: any) =>
      r.role && ['ADMINISTRATOR', 'CONTENT_ADMINISTRATOR', 'ADMIN', 'CONTENT_ADMIN'].includes(String(r.role).toUpperCase())
    );
    if (adminRole) return { isAdmin: true, reason: 'organizationRoles' };
  }
  return { isAdmin: false };
}

async function verifyAdminRole(
  unipileAccountId: string,
  organizationUrn: string
): Promise<{ isAdmin: boolean; role?: string; error?: string }> {
  // ... normalize URN, call getCompanyProfile, check viewer_permissions ...
  let companyIdentifier = organizationUrn;
  const orgMatch = organizationUrn.match(/urn:li:(organization|company|fsd_company):(.+)/);
  if (orgMatch) companyIdentifier = `urn:li:fsd_company:${orgMatch[2]}`;

  const companyProfile = await getCompanyProfile(unipileAccountId, companyIdentifier);
  if (companyProfile?.raw) {
    const vp = companyProfile.raw.viewer_permissions || companyProfile.raw.viewerPermissions;
    if (vp) {
      const permCheck = isAdminFromViewerPermissions(vp);
      if (permCheck.isAdmin) return { isAdmin: true, role: 'ADMINISTRATOR' };
    }
  }
  return { isAdmin: false };
}
```

---

## PART 3: BACKEND — ADMIN API ROUTES

All admin routes require authentication + admin role check middleware.

### Virtual Account Pool Management (`/api/admin/virtual-accounts`)

```
GET    /                        → List all virtual accounts in pool
POST   /                        → Add manually (unipileAccountId, displayName, profileUrl?, personUrn?, notes?)
POST   /from-external           → Import from Unipile (unipileAccountId, notes?)
                                  Fetches displayName, profileUrl, personUrn automatically from Unipile API:
                                  GET ${UNIPILE_DSN}/api/v1/accounts/${unipileAccountId}
                                  Extract: name/display_name, profile_url, connection_params.im.id (personUrn)
GET    /preview-external/:id    → Preview before importing (shows canAdd, alreadyInPool, isLinkedIn)
PATCH  /:id                     → Update account details
DELETE /:id                     → Delete (only if not assigned)
POST   /:id/release             → Release back to pool (pauses associated campaigns, clears virtualAccountId)
POST   /:id/unassign            → Full unassign: release + delete user's rented account record + pause campaigns
```

### Rented Account Request Moderation (`/api/admin/rented-account-requests`)

```
GET    /                        → List all pending requests (with user, campaign, page, feed details)
POST   /:id/approve             → Approve: assign a virtual account from pool to the user
                                  - Validates user subscription entitlements
                                  - Checks account capacity
                                  - Sets virtualAccountsPool.status = 'assigned', assignedUserId = requestUser
                                  - Updates campaign.virtualAccountId, approvalStatus = 'approved'
                                  - Creates pageAdminLink if linkedinPageId present
                                  - Sets request.status = 'completed'
                                  Body: { accountId: string } (the virtual account to assign)
POST   /:id/reject              → Reject: mark request rejected, update campaign status
                                  Body: { reason?: string }
```

---

## PART 4: BACKEND — USER API ROUTES

### User Request Submission

```
GET  /api/rented-account-requests     → List user's own requests
POST /api/rented-account-requests     → Submit new request
                                        Body: { campaignId?, feedId?, filterId?, linkedinPageId?, notes? }
                                        Validates: no duplicate pending request per campaign
```

### Virtual Account Setup (3-step wizard)

```
GET  /api/virtual-accounts/assigned   → Get virtual accounts assigned to current user

POST /api/linkedin-accounts/:id/setup-page
     → Step 1: Link virtual account to a company page
       Body: { linkedinPageId: string }
       Action: Calls forceFollowOrganization() to make the account follow the page
       Updates account: targetCompanyPageUrl, targetPageUrn, setupStatus = "pending_admin"

POST /api/linkedin-accounts/:id/verify-admin
     → Step 2: Verify the virtual account has been added as page admin
       Body: { pageId?: string }
       Action: Calls verifyAdminRole() via Unipile company profile API
       On success: creates/updates pageAdminLink (adminVerified = true),
                   sets page.isVerified = true, account.setupStatus = "completed",
                   auto-activates eligible paused campaigns

POST /api/linkedin-pages/:id/force-follow
     → Force follow a page (works for both owned and virtual accounts)
       Body: { accountId: string }
       Action: Calls Unipile voyager proxy to follow the organization

POST /api/linkedin-pages/:id/virtual-follow
     → Force follow specifically for virtual accounts
       Body: { virtualAccountId: string }
       Updates/creates pageAdminLink with followStatus = "following"

POST /api/linkedin-pages/:id/verify-admin
     → Verify admin for a page (works with both account types)
       Body: { accountId?: string, virtualAccountId?: string }

GET  /api/linkedin-accounts/:id/page-admin-links
     → Get all page admin links for an account (with page details)
```

---

## PART 5: FRONTEND — USER PAGE (`virtual-accounts.tsx`)

### Page Structure

Three tabs:
1. **Own/Partner Accounts** — user's personally connected LinkedIn accounts
2. **Page-Only Accounts** — virtual accounts assigned from the pool (fetched from `/api/virtual-accounts/assigned`)
3. **Page-Only Account Requests** — user's submitted requests and their status

### Summary Stats Bar (4 cards)
- Page-Only Accounts (total count)
- Assigned (count with status 'assigned')
- Available (count with status 'available')
- Requests (pending request count)

### Action Buttons
- "Connect Account" — connect own LinkedIn via Unipile OAuth
- "Request Page-Only Account" — opens request modal

### Request Modal

Form fields:
- **Post Feed** (select from user's feeds) — required
- **Company Page** (select from user's pages) — required
- **Advanced Filter** (select from user's filters) — optional
- **Notes** (textarea) — optional

Submits to `POST /api/rented-account-requests`

### Page-Only Accounts Tab

Table showing assigned virtual accounts:
- Account name with avatar initial
- Status badge
- Linked campaigns (shows campaign names with checkmark badges)

### Setup Page Admin Modal (3-step wizard)

Triggered when user needs to set up a virtual account for a specific page.

**Step 1: Select Page**
- Shows already-configured pages as green badges
- Dropdown to select a new company page
- Info alert: "One account, multiple pages" explaining multi-page support
- Continue button (disabled until page selected)

**Step 2: Follow Page**
- Shows account name + target page name
- Info alert explaining why following is required
- "Follow Company Page" button → calls `POST /api/linkedin-accounts/:id/setup-page`
- On success: shows green success alert

**Step 3: Confirm Admin**
- Instructions for the user to manually add the virtual profile as a Content Admin on their LinkedIn page:
  1. Go to LinkedIn Page → Settings → Manage Admins
  2. Search for the virtual profile name
  3. Select "Content Admin" role
  4. Click Save
- Profile name shown with copy-to-clipboard button
- Checkbox: "I've added this profile as a Content Admin"
- "Verify Admin Access" button → calls `POST /api/linkedin-accounts/:id/verify-admin`
- On success: closes modal, shows success toast

### Visual Design
- Step indicator in modal header: three pill-shaped steps with arrows between them
  - Active step: `bg-primary text-primary-foreground`
  - Inactive step: `bg-muted text-muted-foreground`
- Icons per step: UserCheck (Select), Heart (Follow), ShieldCheck (Confirm)

---

## PART 6: FRONTEND — ADMIN PANEL

### Accounts Tab in Admin Panel

Shows:
- Virtual accounts pool table with: Display Name, Unipile ID, Status, Assigned User, Actions
- "Add from Unipile" button — preview endpoint shows account details before adding
- Unassign/Release/Delete actions per account

### Rented Account Requests Section

Table with expandable rows:
- User, Campaign/Page, Status, Submitted Date, Actions
- **Approve button**: If campaign already has a virtualAccountId, auto-approves; otherwise opens modal to select from available pool
- **Reject button**: Rejects and sets campaign status to rejected
- Expandable row shows: Campaign name, Feed URL/keywords, Page details, Filter details

### Approve Modal
- Select dropdown of available virtual accounts (status = 'available' or 'assigned')
- Shows account name and status
- Confirm button calls `POST /api/admin/rented-account-requests/:id/approve` with `{ accountId }`

---

## PART 7: UNIPILE API REFERENCE

### Environment Variables
```
UNIPILE_API_KEY=your_api_key
UNIPILE_DSN=api-v2.unipile.com:13337  (or your custom DSN)
```

### Key Unipile Endpoints Used

1. **Get Account Details**: `GET ${DSN}/api/v1/accounts/${accountId}`
   - Headers: `X-API-KEY: ${API_KEY}`
   - Returns: name, display_name, profile_url, connection_params.im.id (personUrn), connection_params.im.publicIdentifier

2. **LinkedIn Voyager Proxy**: `POST ${DSN}/api/v1/linkedin`
   - Headers: `X-API-KEY`, `Content-Type: application/json`
   - Used for force-following pages:
     ```json
     {
       "body": { "patch": { "$set": { "following": true } } },
       "account_id": "unipile_account_id",
       "method": "POST",
       "request_url": "https://www.linkedin.com/voyager/api/feed/dash/followingStates/urn:li:fsd_followingState:urn:li:fsd_company:COMPANY_ID",
       "encoding": false
     }
     ```

3. **Get Company Profile**: `GET ${DSN}/api/v1/linkedin/company/${companyUrn}?account_id=${accountId}`
   - Returns company profile with `viewer_permissions` object
   - Check admin keys like `canManageAdminRoles`, `canApproveContent`, etc.

### URN Format Transformations
- `urn:li:organization:12345` → `urn:li:fsd_company:12345` (for company API calls)
- `urn:li:fsd_company:12345` → `urn:li:fsd_followingState:urn:li:fsd_company:12345` (for follow API)

---

## IMPORTANT IMPLEMENTATION NOTES

1. **Security**: All admin routes must verify `req.session.isAdmin`. User routes must verify `req.session.userId` matches resource ownership.
2. **Transactions**: The approve flow uses database transactions with row-level locks (`FOR UPDATE`) to prevent race conditions on concurrent approvals.
3. **Capacity**: Each virtual account has `maxUnits` (default 4) and `usedUnits`. A campaign at 15min frequency uses 4 units, 30min uses 2, 60min uses 1.
4. **Multi-campaign support**: A single virtual account can be assigned to multiple campaigns for the same user (many-to-one). Status stays 'assigned' until all campaigns are removed.
5. **Auto-activation**: When admin verification succeeds, any paused campaigns with `approvalStatus: 'approved'` that use the verified page are automatically set to 'active'.
6. **Release cascade**: When admin releases/unassigns a virtual account, all campaigns using it are paused and their virtualAccountId is cleared.
7. **Audit logging**: Log admin actions (create, delete, approve, reject) for accountability.

Adapt all code to match your existing project's schema patterns, ORM (Drizzle/Prisma/etc), API framework, and component library. The Unipile API integration code is the most critical piece — the URN transformations and voyager proxy calls must match exactly.

## PROMPT END
