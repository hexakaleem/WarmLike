# Design Guidelines: LinkedIn Auto-Reaction SaaS Platform

## Design Approach

**System Selected:** Modern SaaS Dashboard Pattern inspired by Linear, Stripe Dashboard, and Notion

**Justification:** This B2B automation platform prioritizes efficiency, clarity, and data density. Users need to quickly configure campaigns, monitor status, and manage subscriptions. The design should emphasize information hierarchy, reduce cognitive load, and streamline complex workflows.

**Core Principles:**
- Information clarity over visual flourish
- Progressive disclosure for complex settings
- Consistent spatial rhythm for scannable interfaces
- Minimal but purposeful micro-interactions

---

## Typography System

**Font Stack:**
- Primary: Inter (Google Fonts) - UI elements, body text, data displays
- Monospace: JetBrains Mono - Account IDs, URLs, technical values

**Type Scale:**
- Page Titles: text-3xl font-semibold (campaigns list, settings pages)
- Section Headers: text-xl font-semibold (campaign card headers)
- Card Titles: text-lg font-medium (campaign names)
- Body/Labels: text-sm font-medium (form labels, data labels)
- Body Text: text-sm (descriptions, help text)
- Caption/Metadata: text-xs (timestamps, status badges, helper text)

**Line Height:**
- Headings: leading-tight
- Body text: leading-relaxed
- Form inputs: leading-normal

---

## Layout System

**Spacing Primitives:** Use Tailwind units of **2, 4, 6, 8, 12, 16** for consistent rhythm
- Micro spacing (between related elements): space-2, gap-2
- Standard spacing (form fields, card internal padding): space-4, p-4, gap-4
- Section spacing (between groups): space-6, space-8
- Major sections: space-12, space-16
- Page padding: p-6 (mobile), p-8 (desktop)

**Container Strategy:**
- App Shell: Full viewport height with sidebar navigation (w-64 fixed)
- Main Content Area: max-w-7xl mx-auto with p-6 to p-8
- Campaign Cards: Full width within container, no arbitrary max-width constraints
- Modals/Dialogs: max-w-2xl for standard forms, max-w-4xl for complex configurations

**Grid Patterns:**
- Campaign List: Single column stack on mobile, grid-cols-1 lg:grid-cols-2 for dual-pane on larger screens
- Subscription Plans: grid-cols-1 md:grid-cols-2 (two plans side by side)
- Account Cards: grid-cols-1 md:grid-cols-2 lg:grid-cols-3

---

## Core Component Library

### Navigation
**Sidebar Navigation (Fixed Left):**
- Width: w-64
- Items with icon + label, hover state with subtle background
- Active state with left border accent (border-l-4)
- Sections: Dashboard, Campaigns, Accounts, Subscription, Statistics, Settings
- User profile at bottom with account dropdown

### Campaign Card (Primary Component)
**Structure:**
- Border with subtle shadow, rounded corners (rounded-lg)
- Header section: Campaign name (text-lg font-medium) + status badge + action menu (...)
- Content sections with clear visual separation (space-y-4)
- Form fields laid out vertically with consistent spacing (space-y-3)
- Footer: Action buttons (Delete, Clone, Save) right-aligned with space-x-2

**Field Layout:**
- Label above input (text-sm font-medium mb-1)
- Input fields: Full width with p-3, rounded border, focus ring
- Dropdowns: Full width with chevron icon
- URL inputs: Monospace font with validation indicator icon
- Toggle switches: Aligned right with label left

**Account Connection Section:**
- Two-column layout on desktop (grid-cols-2 gap-4)
- Left: "Connect Own Account" button with description
- Right: "Request Rented Account" button with description
- Connected accounts shown as pills with disconnect option

**Frequency Scheduler:**
- Visual slot availability indicator (grid showing 15-min slots)
- Available slots shown as selectable, occupied slots grayed out
- Dropdown synchronized with visual availability

### Subscription Plans
**Card Layout:**
- Two side-by-side cards (grid-cols-1 md:grid-cols-2 gap-6)
- Each card: Vertical layout with title, price (text-4xl font-bold), features list (text-sm with checkmark icons), CTA button
- Plan comparison table below cards showing detailed feature breakdown

### Modals & Dialogs
**Rented Account Request Modal:**
- Centered overlay (max-w-lg)
- Title + close button header
- Form fields: Campaign name reference, company page URL, reason/notes
- Footer: Cancel (ghost button) + Submit Request (primary button)

**Setup Instructions Modal (Rented Account):**
- Wider modal (max-w-2xl) to accommodate step-by-step content
- Numbered steps with visual indicators
- Code snippets in monospace with copy button
- Screenshots/images showing LinkedIn UI (placeholder boxes)

### Account Management Dashboard
**Connected Accounts List:**
- Table layout with columns: Account Name, Type (Own/Rented), Status, Campaigns Using, Actions
- Each row: Account avatar/icon + details + badge indicators + action menu
- Empty state: Centered illustration + "No accounts connected" + primary CTA

### Statistics Dashboard
**Metrics Cards:**
- 3-column grid (grid-cols-1 md:grid-cols-3 gap-4)
- Each card: Metric value (text-3xl font-bold), label (text-sm), trend indicator
- Charts: Simple bar/line charts using library like Chart.js

### Forms & Inputs
**Text Inputs:**
- Border style with rounded corners, p-3 padding
- Focus state with ring effect
- Error state with red border + error message below (text-xs)
- Placeholder text for guidance

**Dropdowns:**
- Full width with chevron down icon
- Dropdown menu with max height + scroll
- Selected option highlighted

**Buttons:**
- Primary: Solid fill, font-medium, px-4 py-2, rounded
- Secondary: Border outline, font-medium, px-4 py-2, rounded
- Ghost/Tertiary: No background, underline on hover
- Icon buttons: Square (w-8 h-8) for compact actions

**Badges/Pills:**
- Status badges: Rounded-full, px-2 py-1, text-xs font-medium
- Account type pills: Rounded, px-2 py-1, text-xs

### Data Display
**Campaign Status Indicators:**
- Active: Badge with pulse animation dot
- Paused: Static badge
- Error: Badge with alert icon

**Empty States:**
- Centered vertically and horizontally
- Icon/illustration (120px size)
- Heading (text-lg font-medium)
- Description text (text-sm)
- Primary CTA button

---

## Specific UI Patterns

### Campaign Configuration Flow
1. Expand/collapse sections for advanced settings (keyword filtering, author targeting)
2. Inline validation with real-time feedback
3. Save state indicator (unsaved changes warning)

### Account Slot Visualization
- Visual grid showing 4 slots per account
- Each slot labeled by time interval (15min, 30min, 60min)
- Occupied slots show campaign name on hover
- Conflict prevention: Disable incompatible selections

### Onboarding Flow (First-time Users)
- Step indicator at top (1 of 3, 2 of 3, etc.)
- Progress bar showing completion percentage
- Contextual help tooltips with ? icons

### Notification System
- Toast notifications (top-right): Success, error, info messages
- Slide-in from right, auto-dismiss after 5 seconds
- Request status updates shown inline in account management

---

## Animation Guidelines

**Minimal Motion:**
- Page transitions: None (instant navigation)
- Modal entrance: Fade in with slight scale (duration-200)
- Dropdowns: Slide down (duration-150)
- Toast notifications: Slide in from right (duration-300)
- Loading states: Spinner only, no skeleton screens unless data takes >2 seconds

**Avoid:**
- Parallax effects
- Elaborate scroll-triggered animations
- Confetti or celebration animations
- Background animated gradients

---

## Images

**No hero images** - This is a dashboard application focused on functionality.

**Usage:**
- Onboarding tutorial screenshots showing LinkedIn UI (in modal instructions)
- Empty state illustrations (simple line art, centered, ~120x120px)
- Account avatars (circular, 32x32px or 40x40px)
- Product icons for features (if needed in subscription comparison)