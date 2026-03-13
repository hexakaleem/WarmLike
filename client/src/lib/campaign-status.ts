/**
 * Centralized campaign status utilities
 * Ensures consistent status handling across the app
 * 
 * DB Schema statuses:
 * - Campaign.status: "active", "paused", "under_moderation", "rejected", "pending_approval"
 * - Campaign.approvalStatus: null, "pending", "approved", "rejected"
 * - OwnedLinkedinAccount.status: "active", "disconnected", "pending", "error"
 * - VirtualAccountPool.status: "available", "assigned", "maintenance", "error"
 * - LinkedinPage.isVerified: boolean
 * 
 * UI-only derived statuses (not stored in DB):
 * - "pending_account": Virtual campaign approved but no virtual account assigned yet
 * - "page_setup": Organization campaign needs page admin verification
 */

import type { Campaign, OwnedLinkedinAccount, LinkedinPage, VirtualAccountPool, PageAdminLink } from "@shared/schema";

// Campaign statuses - combines DB status + derived UI states
export type CampaignStatusType = 
  | 'active'           // DB: Running normally
  | 'paused'           // DB: User paused
  | 'under_moderation' // DB: Virtual campaign pending admin review
  | 'pending_approval' // DB: Awaiting approval
  | 'rejected'         // DB: Admin rejected
  | 'pending_account'  // UI: Virtual campaign approved, awaiting account assignment
  | 'page_setup';      // UI: Organization campaign needs page verification

// Badge variant mapping for shadcn Badge component
export type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline';

/**
 * Get the appropriate Badge variant for a campaign status
 */
export function getStatusBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'active':
      return 'default';
    case 'paused':
      return 'secondary';
    case 'under_moderation':
    case 'pending_approval':
    case 'pending_account':
    case 'page_setup':
      return 'outline';
    case 'rejected':
      return 'destructive';
    default:
      return 'outline';
  }
}

/**
 * Get the human-readable label for a campaign status
 */
export function getStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'paused':
      return 'Paused';
    case 'under_moderation':
      return 'In Review';
    case 'pending_approval':
      return 'Awaiting Approval';
    case 'page_setup':
      return 'Page Setup';
    case 'pending_account':
      return 'Pending Account';
    case 'rejected':
      return 'Rejected';
    default:
      return status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  }
}

/**
 * Get badge color classes for a status
 */
export function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-500/10 text-emerald-600 border-emerald-200';
    case 'paused':
      return 'bg-muted text-muted-foreground';
    case 'under_moderation':
    case 'pending_approval':
      return 'text-amber-600 bg-amber-50 border-amber-200';
    case 'page_setup':
      return 'text-orange-600 bg-orange-50 border-orange-200';
    case 'pending_account':
      return 'text-blue-600 bg-blue-50 border-blue-200';
    case 'rejected':
      return 'text-red-600 bg-red-50 border-red-200';
    default:
      return 'text-muted-foreground';
  }
}

export interface CampaignProgressInfo {
  status: CampaignStatusType;
  label: string;
  icon: 'Clock' | 'XCircle' | 'AlertTriangle';
  color: string;
  progress: number;
  clickable: boolean;
}

interface CampaignProgressParams {
  campaign: Campaign;
  linkedinPages?: LinkedinPage[];
  accounts?: OwnedLinkedinAccount[];
  virtualAccounts?: VirtualAccountPool[];
  allPageAdminLinks?: PageAdminLink[];
}

/**
 * Helper to check if a specific account-page admin link is verified
 */
export function isAccountPageLinkVerified(
  campaign: Campaign,
  page: LinkedinPage | undefined,
  allPageAdminLinks?: PageAdminLink[]
): boolean {
  if (!page || !allPageAdminLinks) return false;

  // For virtual campaigns, check virtual account link
  if (campaign.virtualAccountId) {
    const link = allPageAdminLinks.find(l =>
      l.pageId === page.id && l.virtualAccountId === campaign.virtualAccountId && l.adminVerified
    );
    return !!link;
  }

  // For owned campaigns, check linkedin account link
  if (campaign.ownedLinkedinAccountId) {
    const link = allPageAdminLinks.find(l =>
      l.pageId === page.id && l.ownedLinkedinAccountId === campaign.ownedLinkedinAccountId && l.adminVerified
    );
    return !!link;
  }

  return false;
}

/**
 * Get detailed campaign progress status - used for virtual account campaigns and organization campaigns
 * Returns null if campaign is in a normal running state (active/paused)
 */
export function getCampaignProgress({
  campaign,
  linkedinPages,
  accounts,
  virtualAccounts,
  allPageAdminLinks
}: CampaignProgressParams): CampaignProgressInfo | null {
  const page = linkedinPages?.find(p => p.id === campaign.reactAsPageId);

  // For virtual account campaigns
  if (campaign.accountSource === 'virtual_rented') {
    // Show 'In Review' if approvalStatus is 'pending' and campaign.status is not 'active' or 'paused'
    if (campaign.approvalStatus === 'pending' && campaign.status !== 'active' && campaign.status !== 'paused') {
      return {
        status: 'under_moderation',
        label: 'Under Moderation',
        icon: 'Clock',
        color: 'text-amber-600 bg-amber-50 border-amber-200',
        progress: 25,
        clickable: false
      };
    }

    if (campaign.approvalStatus === 'rejected') {
      return {
        status: 'rejected',
        label: 'Rejected',
        icon: 'XCircle',
        color: 'text-red-600 bg-red-50 border-red-200',
        progress: 0,
        clickable: false
      };
    }

    // Check if no virtual account assigned yet (approved but pending assignment)
    if (campaign.approvalStatus === 'approved' && !campaign.virtualAccountId) {
      return {
        status: 'pending_account',
        label: 'Pending Account',
        icon: 'Clock',
        color: 'text-blue-600 bg-blue-50 border-blue-200',
        progress: 50,
        clickable: false
      };
    }

    // Virtual account assigned - check page admin link verification for organization campaigns
    if (campaign.reactActorType === 'organization' && page && !isAccountPageLinkVerified(campaign, page, allPageAdminLinks)) {
      return {
        status: 'page_setup',
        label: 'Page Setup Required',
        icon: 'AlertTriangle',
        color: 'text-orange-600 bg-orange-50 border-orange-200',
        progress: 75,
        clickable: true
      };
    }
  }

  // For owned account campaigns - check specific account-page admin link verification for organization campaigns
  if (campaign.reactActorType === 'organization' && page && !isAccountPageLinkVerified(campaign, page, allPageAdminLinks)) {
    return {
      status: 'page_setup',
      label: 'Page Unverified',
      icon: 'AlertTriangle',
      color: 'text-orange-600 bg-orange-50 border-orange-200',
      progress: 80,
      clickable: true
    };
  }

  // Normal status - no special progress indicator needed
  return null;
}

/**
 * Get a simplified campaign status for display (when progress details aren't needed)
 */
export function getEffectiveCampaignStatus(campaign: Campaign): CampaignStatusType {
  // Check approval status first for virtual rented campaigns
  if (campaign.accountSource === 'virtual_rented') {
    if (campaign.approvalStatus === 'rejected') return 'rejected';
    if (campaign.approvalStatus === 'pending') return 'under_moderation';
    if (campaign.approvalStatus === 'approved' && !campaign.virtualAccountId) return 'pending_account';
  }

  // Fall back to the stored status
  return campaign.status as CampaignStatusType;
}

// Account status utilities - matches OwnedLinkedinAccounts.status in schema
export type AccountStatusType = 'active' | 'disconnected' | 'pending' | 'error';

/**
 * Get the appropriate Badge variant for an account status
 */
export function getAccountStatusBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'active':
      return 'default';
    case 'pending':
      return 'outline';
    case 'disconnected':
    case 'error':
      return 'destructive';
    default:
      return 'outline';
  }
}

/**
 * Get the human-readable label for an account status
 */
export function getAccountStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'pending':
      return 'Pending';
    case 'disconnected':
      return 'Disconnected';
    case 'error':
      return 'Error';
    default:
      return status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  }
}

/**
 * Get badge classes for account status
 */
export function getAccountStatusBadgeClasses(status: string): string {
  switch (status) {
    case 'active':
      return 'border-[var(--success-border)] text-[var(--success-foreground)] bg-[hsl(var(--success))/0.12]';
    case 'pending':
      return 'text-amber-600 bg-amber-50 border-amber-200';
    case 'disconnected':
    case 'error':
      return 'text-red-600 bg-red-50 border-red-200';
    default:
      return '';
  }
}

// Page status utilities - pages only have isVerified boolean in schema
export type PageStatusType = 'verified' | 'setup_required';

/**
 * Determine page status from isVerified boolean
 */
export function getPageStatus(page: LinkedinPage): PageStatusType {
  return page.isVerified ? 'verified' : 'setup_required';
}

/**
 * Get badge classes for page status
 */
export function getPageStatusBadgeClasses(status: PageStatusType): string {
  switch (status) {
    case 'verified':
      return 'bg-emerald-600/10 text-emerald-600 hover:bg-emerald-600/20 border-emerald-200/50';
    case 'setup_required':
      return 'bg-amber-50 text-amber-600 border-amber-200/50';
    default:
      return '';
  }
}

/**
 * Get label for page status
 */
export function getPageStatusLabel(status: PageStatusType): string {
  switch (status) {
    case 'verified':
      return 'Verified';
    case 'setup_required':
      return 'Setup Required';
    default:
      return status;
  }
}
