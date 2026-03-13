# WarmLike - LinkedIn Auto-Reaction SaaS Platform

> Automate LinkedIn engagement with intelligent, filtered reactions to posts in your target feeds.

## 🚀 What is WarmLike?

WarmLike is a B2B SaaS platform that helps companies and professionals increase LinkedIn engagement by automatically reacting to relevant posts. Users create campaigns that monitor LinkedIn feeds and react to posts matching their custom filters, using either their own LinkedIn accounts or managed accounts from our pool.

## ✨ Key Features

- **🎯 Smart Campaign Management** - Create automated reaction campaigns with customizable filters
- **👥 Multi-Account Support** - Connect your own LinkedIn accounts or use our managed account pool
- **🏢 Company Page Reactions** - React as your company page, not just your personal profile
- **🎨 Advanced Filtering** - Filter by keywords, language, author attributes, and engagement metrics
- **💳 Flexible Billing** - Choose from monthly subscriptions or lifetime access with 14-day free trial
- **💰 Affiliate Program** - 3-tier MLM structure with 15%/10%/5% commission rates
- **📊 Real-time Analytics** - Track reaction success rates and campaign performance
- **🔔 Webhook Integration** - Custom webhook notifications for campaign events

## 🛠 Tech Stack

### Backend
- **Runtime:** Node.js with TypeScript (ES modules)
- **Framework:** Express.js 4.21
- **Database:** PostgreSQL (Neon serverless)
- **ORM:** Drizzle ORM 0.39
- **Validation:** Zod 3.24
- **Authentication:** express-session + connect-pg-simple
- **Payments:** Stripe 19.2
- **Email:** Resend 4.0
- **LinkedIn API:** Unipile
- **Password Hashing:** bcrypt 6.0

### Frontend
- **Framework:** React 18.3 + Vite
- **Language:** TypeScript
- **Routing:** Wouter 3.3
- **State Management:** TanStack Query 5.60 (React Query)
- **UI Library:** shadcn/ui + Radix UI
- **Styling:** Tailwind CSS 4.1
- **Forms:** React Hook Form 7.55 + Zod
- **Animations:** Framer Motion 11.13
- **Icons:** Lucide React 0.453 + React Icons 5.4
- **Charts:** Recharts 2.15

## 📁 Project Structure

```
WarmLike/
├── client/                 # React frontend
│   └── src/
│       ├── pages/         # Route pages (18 pages)
│       ├── components/    # Reusable UI components
│       ├── hooks/         # Custom React hooks
│       └── lib/           # Utilities & config
├── server/                # Express backend
│   ├── index.ts          # Server entry point
│   ├── routes.ts         # API endpoints (4,379 lines)
│   ├── storage.ts        # Database layer (1,425 lines)
│   ├── scheduler.ts      # Campaign executor (1,050 lines)
│   ├── subscription-middleware.ts  # Paywall logic
│   └── email.ts          # Email service
├── shared/                # Shared TypeScript code
│   ├── schema.ts         # Database schema + Zod (437 lines)
│   └── subscription.ts   # Subscription logic (245 lines)
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.ts
└── drizzle.config.ts
```

## 🚦 Getting Started

### Prerequisites

- Node.js >= 18.x
- npm >= 9.x
- PostgreSQL >= 14.x

### Installation

```bash
# Clone repository
git clone <repository-url>
cd WarmLike

# Install dependencies
npm install

# Create environment file
cp .env.example .env
# Edit .env with your credentials

# Setup database
npm run db:push

# Start development server
npm run dev
```

### Environment Variables

Create a `.env` file with the following variables:

```bash
# Database
DATABASE_URL="postgresql://user:pass@host:5432/warmlike"

# Session
SESSION_SECRET="your-random-secret-key"

# Stripe
STRIPE_SECRET_KEY="sk_live_xxxxx"
STRIPE_WEBHOOK_SECRET="whsec_xxxxx"
STRIPE_PRICE_OWNED="price_xxxxx"
STRIPE_PRICE_RENTED="price_xxxxx"
STRIPE_PRICE_ONETIME="price_xxxxx"

# Unipile (LinkedIn Integration)
UNIPILE_API_KEY="your-unipile-api-key"
UNIPILE_DSN="https://api.unipile.com"

# Email
RESEND_API_KEY="re_xxxxx"

# Optional: reCAPTCHA
RECAPTCHA_SECRET_KEY="6Lxxxxx"
VITE_RECAPTCHA_SITE_KEY="6Lxxxxx"
```

## 📜 Available Scripts

```bash
# Development
npm run dev          # Start dev server with hot reload

# Build
npm run build        # Build for production

# Production
npm start            # Run production server

# Database
npm run db:push      # Push schema to database

# Type Checking
npm run check        # Run TypeScript compiler
```

## 📊 Database Schema

The application uses 18 PostgreSQL tables:

**Core Tables:**
- `users` - User accounts and authentication
- `subscriptions` - Multi-subscription support
- `campaigns` - Automation campaigns
- `linkedinAccounts` - Connected LinkedIn accounts
- `linkedinPages` - Company pages
- `pageAdminLinks` - Admin access tracking
- `filterTemplates` - Reusable content filters
- `virtualAccountsPool` - Managed account pool
- `reactionLogs` - Reaction audit trail

**Affiliate Tables:**
- `affiliates` - Affiliate program enrollment
- `referrals` - MLM referral chain
- `affiliateCommissions` - Commission records
- `affiliatePayouts` - Payout requests

**Supporting Tables:**
- `accountRequests`, `rentedAccountRequests`, `campaignChangeRequests`
- `sessions`, `passwordResetTokens`

## 🎯 How It Works

1. **User Registration** - Create account with optional referral code
2. **Subscription Purchase** - Choose plan (owned/rented/lifetime) with 14-day trial
3. **Account Connection** - Connect LinkedIn account via Unipile OAuth
4. **Campaign Creation** - Set up automated reaction campaigns with filters
5. **Scheduler Execution** - Background job runs every 60 seconds, processes active campaigns
6. **Reaction Execution** - Fetches posts, applies filters, executes reactions with rate limiting
7. **Analytics** - Track success rates and performance metrics

## 💳 Subscription Tiers

| Tier | Price | Campaigns | Accounts | Features |
|------|-------|-----------|----------|----------|
| **Free** | $0 | 0 | 0 | View only |
| **Owned** | $49/mo | 4 | 4 owned | Full features + 14-day trial |
| **Rented** | $99/mo | 4 | 4 virtual | Managed accounts + moderation |
| **Lifetime** | $499 | 4 | 4 owned | One-time payment |
| **Custom** | Variable | Unlimited | Unlimited | Enterprise plan |

## 🤝 Affiliate Program

- **3-Tier MLM Structure:** 15% / 10% / 5% commissions
- **Recurring Commissions:** Earn on monthly subscriptions
- **$100 Minimum Payout:** Via PayPal
- **Referral Tracking:** Unique affiliate codes with /ref/:code URLs

## 📖 Documentation

- **[PROJECT_DOCUMENTATION.md](./PROJECT_DOCUMENTATION.md)** - Complete project documentation (50+ pages)
- **[DOCUMENTATION.md](./DOCUMENTATION.md)** - Original detailed documentation
- **[.github-copilot-instructions.md](./.github-copilot-instructions.md)** - GitHub Copilot integration guide

## 🏗 Architecture

```
User Browser (React + TanStack Query)
    ↓ HTTP/HTTPS
Express Server (Session Middleware → Routes → Storage Layer)
    ↓ Drizzle ORM
PostgreSQL Database (18 tables)

Background: Scheduler (60s interval) → Unipile API → LinkedIn
External: Stripe (payments) + Resend (email) + reCAPTCHA
```

## 🔒 Security

- Session-based authentication with HTTP-only secure cookies
- bcrypt password hashing (10 rounds)
- CSRF protection via session tokens
- Rate limiting on LinkedIn reactions (4 per hour per account)
- Stripe webhook signature verification
- reCAPTCHA v3 for bot protection

## 🚀 Deployment

```bash
# Build production bundle
npm run build

# Output:
# - dist/index.js (bundled backend)
# - dist/public/ (static frontend)

# Run production server
NODE_ENV=production node dist/index.js
```

## 🐛 Debugging

- **Backend:** Check console logs (prefixed with context tags)
- **Frontend:** Use React DevTools + TanStack Query DevTools
- **Stripe:** Test webhooks with Stripe CLI
- **Database:** Verify schema with `npm run check`
- **Scheduler:** Check campaign `lastRunAt` and `nextRunAt` fields

## 📝 Contributing

1. Review `.github-copilot-instructions.md` for code patterns
2. Follow TypeScript strict typing
3. Use storage interface for database operations
4. Add Zod validation for user inputs
5. Write responsive UI with Tailwind CSS
6. Test subscription limits and admin permissions

## 📄 License

MIT License - See LICENSE file for details

## 🙏 Acknowledgments

- Built with [Express](https://expressjs.com/)
- UI components from [shadcn/ui](https://ui.shadcn.com/)
- LinkedIn integration via [Unipile](https://unipile.com/)
- Payments powered by [Stripe](https://stripe.com/)
- Email service by [Resend](https://resend.com/)

---

**Need Help?** Check the documentation files or contact support at support@warmlike.com
