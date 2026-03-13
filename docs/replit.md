# LinkedIn Auto-Reaction SaaS Platform

## Overview

This B2B SaaS application automates LinkedIn post reactions for users' LinkedIn company pages. It enables businesses to create campaigns to react to posts from custom LinkedIn feeds using their own or rented accounts. Key capabilities include comprehensive campaign management, secure account integration via Unipile, Stripe-based subscription billing, and detailed analytics. The platform aims to enhance LinkedIn engagement efficiently and compliantly, offering distinct subscription tiers for owned and rented accounts.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend
- **Framework**: React with TypeScript (Vite)
- **UI**: shadcn/ui, Radix UI, Tailwind CSS
- **State Management**: TanStack Query for server state, custom query client
- **Routing**: Wouter

### Backend
- **Runtime**: Node.js with Express.js
- **API**: RESTful, JSON, session-based authentication
- **Background Processing**: Scheduler for campaign execution (15/30/60 min intervals), humanized reaction timing (5-60 sec delay), unit-based capacity, moderation workflow for rented accounts.
- **URL Handling**: LinkedIn Feed URLs are normalized and validated; LinkedIn Search URLs are converted to Unipile's classic API format with parameter extraction.
- **Strict Account Enforcement**: Campaigns must have an assigned linkedinAccountId or virtualAccountId to run. No pool-based borrowing - if a campaign has no account assigned (e.g., pending), it will be skipped with a log message.
- **Smart Builder**: Campaign creation wizard with URL Import feature, keyword chip inputs with AND/OR boolean logic, negative keyword exclusion, and advanced filters (Author Type, Min Followers, Profile Badges, Exclude Job Titles, Title Logic AND/OR toggle, Custom Industries). Supports both create and edit modes with full searchParams loading. Includes conditional 5th step for page setup when organization campaigns use unverified pages (select account, follow page, verify admin).
- **Campaign Setup Modal**: Standalone modal for completing page setup on existing campaigns, showing appropriate step based on campaign status (under review, pending account, page setup).

### Data Storage
- **Database**: PostgreSQL (Neon serverless)
- **ORM**: Drizzle ORM with Zod
- **Key Schemas**:
    - `users`, `campaigns`, `filterTemplates`, `linkedinAccounts`, `linkedinPages`, `accountRequests`, `reactionLogs`, `subscriptions`, `affiliates`, `referrals`, `affiliateCommissions`, `affiliatePayouts`.
- **Account Deduplication**: Multi-tier system (personUrn, profileUrlNormalized, unipileAccountId) to prevent duplicate connections and ensure security.
- **Account Deletion**: Unlinks from Unipile API before local database deletion.
- **Rented Account Setup**: Three-step workflow (Admin Approval, Page Setup, Admin Verification) for integrating rented accounts with company pages.
- **Many-to-One Virtual Accounts**: Virtual accounts from the managed pool can be assigned to multiple campaigns simultaneously. Campaigns reference virtual accounts via `campaigns.virtualAccountId`. An account becomes "assigned" when first referenced by a campaign.
- **Virtual Account Reserve Period**: Virtual accounts stay with users for a 2-week reserve period after all campaigns are deleted/inactive. Accounts are only released back to the pool after 14 days of inactivity AND no active/pending/draft campaigns referencing them. The scheduler runs a daily cleanup job (`releaseInactiveVirtualAccounts`). Activity is tracked via `virtualAccountsPool.lastActiveAt` which is updated when campaigns run.
- **Standalone Virtual Account Requests**: Users can request virtual accounts from the Virtual Accounts page without having an associated campaign. The `rentedAccountRequests.campaignId` field is optional.

### Authentication & Authorization
- **Session Management**: Server-side sessions (PostgreSQL), HTTP-only cookies, CSRF protection.
- **Security**: bcrypt for passwords, Google OAuth, reCAPTCHA v3 for bot protection.
- **Accessibility**: WCAG compliant.

### Subscription Paywall System
- **Tiers**: Free, Owned ($49/mo), Rented ($99/mo), Onetime ($499 lifetime), Custom.
- **Middleware**: Enforces limits on campaigns, account connections, and rented account requests based on subscription tier.
- **UI Integration**: Provides entitlements endpoint and frontend hook for dynamic UI adjustments.

### Affiliate Program
- **Structure**: 3-tier program with recurring and one-time commissions.
- **Features**: Unique referral codes, PayPal payout configuration, stats dashboard, payout requests for users; admin dashboard for managing payouts.

### Pages Management
- **Workflow**: Supports both owned and virtual rented accounts for page administration, including forced following and admin role verification.
- **Campaigns**: Campaigns can react as a personal profile or an organization.

### Navigation Structure
- **Dashboard**: Main overview with stats and setup guide
- **Campaigns**: Campaign management and Smart Builder
- **Targets**: Filter templates for targeting posts
- **Accounts** (category):
  - **Personal Accounts**: Connect and manage owned LinkedIn accounts
  - **Virtual Accounts**: Request and manage rented/virtual accounts (organization campaigns only)
- **Company Pages**: Add and verify LinkedIn company pages for organization reactions
- **Analytics**: Reaction logs and performance metrics
- **Business Rule**: Virtual account requests are only available for campaigns configured to react as an organization (reactActorType === 'organization')
- **Campaign Progress Indicator**: Virtual account campaigns show detailed progress status in table: Draft (10%), Under Moderation (25%), Pending Account (33%), Account Setup (50%), Page Setup (66%), with color-coded badges and tooltips. Rejected campaigns show 0% progress.

### Deployment
- **Build**: Vite (frontend), esbuild (backend).
- **Configuration**: Environment variables for external services.

## External Dependencies

- **LinkedIn Integration**: Unipile API for account management, feed processing, post interaction, and webhooks. Webhook configuration is handled automatically via Unipile's auth flow during account connection.
- **Payment Processing**: Stripe for subscription billing (Checkout) and webhook events.
- **Email Service**: Resend for transactional emails (verification, password reset, welcome, subscription, payment failure) via Replit Connector.
- **Development Tools**: Replit-specific plugins, Vite plugins.