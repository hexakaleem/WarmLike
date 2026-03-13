import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CheckCircle2, Circle, Settings, UserPlus, Building2, Shield, Info, ExternalLink, Loader2 } from "lucide-react";
import { Link } from "wouter";
import type { Campaign, OwnedLinkedinAccount, LinkedinPage, VirtualAccountPool } from "@shared/schema";

type CampaignWithCount = Campaign & { reactionCount: number };

interface SetupPhase {
  id: string;
  label: string;
  description: string;
  helpText: string;
  isComplete: boolean;
  action?: {
    label: string;
    href?: string;
    onClick?: () => void;
  };
}

interface SetupProgressCardProps {
  campaign: CampaignWithCount;
  accounts: OwnedLinkedinAccount[];
  pages: LinkedinPage[];
  virtualAccounts?: VirtualAccountPool[];
  onRequestAccount?: () => void;
  onLinkPage?: () => void;
  onVerifyAdmin?: (pageId: string) => void;
  isLoading?: boolean;
}

export function SetupProgressCard({
  campaign,
  accounts,
  pages,
  virtualAccounts,
  onRequestAccount,
  onLinkPage,
  onVerifyAdmin,
  isLoading,
}: SetupProgressCardProps) {
  // Find the linked account (owned or virtual)
  const linkedAccount = campaign.ownedLinkedinAccountId
    ? accounts.find((a) => a.id === campaign.ownedLinkedinAccountId)
    : null;

  const linkedVirtualAccount = campaign.virtualAccountId
    ? virtualAccounts?.find((v) => v.id === campaign.virtualAccountId)
    : null;

  // Find the linked page based on account's targetPageUrn or campaign's reactAsPageId
  const linkedPage = (() => {
    // Check if account has a target page
    if (linkedAccount?.targetPageUrn) {
      return pages.find((p) => p.pageUrn === linkedAccount.targetPageUrn);
    }
    // Check if campaign has a react-as page
    if (campaign.reactAsPageId) {
      return pages.find((p) => p.id === campaign.reactAsPageId);
    }
    return null;
  })();

  // Phase 1: Configuration - has name and feed/search params
  const hasConfiguration = !!(
    campaign.name &&
    (campaign.searchParams && Object.keys(campaign.searchParams as object).length > 0)
  );

  // Phase 2: Account Assignment - has linked account or virtual account
  const hasAccountAssigned = !!(campaign.ownedLinkedinAccountId || campaign.virtualAccountId);
  const isPendingApproval = campaign.accountSource === "virtual_rented" && campaign.approvalStatus === "pending";
  const isApproved = campaign.approvalStatus === "approved";

  // Phase 3: Page Linkage - account has target page or campaign has react-as page
  // Note: Virtual account presence alone doesn't mean a page is linked - we need an actual page
  const hasPageLinked = !!(
    linkedAccount?.targetPageUrn ||
    campaign.reactAsPageId ||
    (linkedVirtualAccount && linkedPage) // Virtual account only counts if there's also a linked page
  );

  // Phase 4: Admin Verification - linked page is verified
  const hasAdminVerified = linkedPage?.isVerified || false;

  // Calculate completed phases
  const completedPhases = [hasConfiguration, hasAccountAssigned, hasPageLinked, hasAdminVerified].filter(Boolean).length;
  const totalPhases = 4;
  const progressPercent = Math.round((completedPhases / totalPhases) * 100);

  // Build phases array
  const phases: SetupPhase[] = [
    {
      id: "configuration",
      label: "Configuration",
      description: "Basic campaign settings",
      helpText: "Set up your campaign name, target feed URL or search criteria, reaction type, and schedule.",
      isComplete: hasConfiguration,
      action: !hasConfiguration
        ? { label: "Configure", href: `/campaigns?edit=${campaign.id}` }
        : undefined,
    },
    {
      id: "account",
      label: "Account",
      description: isPendingApproval
        ? "Awaiting approval"
        : hasAccountAssigned
          ? "Assigned"
          : "Not assigned",
      helpText:
        campaign.accountSource === "virtual_rented"
          ? "A virtual engine will be assigned by an admin after approval. This engine will perform reactions on your behalf."
          : "Connect your LinkedIn profile to enable automated reactions. This profile will be used to react to posts.",
      isComplete: hasAccountAssigned && !isPendingApproval,
      action:
        !hasAccountAssigned && campaign.accountSource === "virtual_rented"
          ? { label: "Request Engine", onClick: onRequestAccount }
          : !hasAccountAssigned
            ? { label: "Connect Profile", href: "/profile-ads" }
            : undefined,
    },
    {
      id: "page",
      label: "Page Linkage",
      description: hasPageLinked ? "Linked" : "Not linked",
      helpText:
        "Link a company page to this campaign. The account will need to follow this page and be added as an admin to react on its behalf.",
      isComplete: hasPageLinked,
      action:
        !hasPageLinked && linkedAccount
          ? { label: "Link Page", onClick: () => onLinkPage?.() }
          : !hasPageLinked
            ? { label: "Add Page", href: "/page-ads" }
            : undefined,
    },
    {
      id: "admin",
      label: "Admin Access",
      description: hasAdminVerified ? "Verified" : "Not verified",
      helpText:
        "Add the LinkedIn profile as a Content Admin on your company page. This allows the account to react to posts as your company.",
      isComplete: hasAdminVerified,
      action:
        !hasAdminVerified && linkedPage
          ? { label: "Verify Admin", onClick: () => onVerifyAdmin?.(linkedPage.id) }
          : !hasAdminVerified && hasPageLinked
            ? { label: "Setup Admin", href: "/page-ads" }
            : undefined,
    },
  ];

  // Find the current phase (first incomplete)
  const currentPhaseIndex = phases.findIndex((p) => !p.isComplete);
  const currentPhase = currentPhaseIndex >= 0 ? phases[currentPhaseIndex] : null;

  const getPhaseIcon = (phase: SetupPhase, index: number) => {
    if (phase.isComplete) {
      return <CheckCircle2 className="h-4 w-4 text-green-500" />;
    }
    if (index === currentPhaseIndex) {
      return <Circle className="h-4 w-4 text-primary fill-primary/20" />;
    }
    return <Circle className="h-4 w-4 text-muted-foreground" />;
  };

  const phaseIcons = [Settings, UserPlus, Building2, Shield];

  return (
    <Card className="relative overflow-hidden" data-testid={`setup-card-${campaign.id}`}>
      {/* Progress bar at top */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-muted">
        <div
          className="h-full bg-primary transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <CardHeader className="pb-2 pt-4">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base font-medium truncate" data-testid={`setup-card-title-${campaign.id}`}>
            {campaign.name}
          </CardTitle>
          <Badge variant="outline" className="text-xs shrink-0">
            {completedPhases}/{totalPhases} complete
          </Badge>
        </div>
        {isPendingApproval && (
          <Badge variant="secondary" className="w-fit text-xs mt-1">
            Pending Approval
          </Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Phase list */}
        <div className="space-y-2">
          {phases.map((phase, index) => {
            const PhaseIcon = phaseIcons[index];
            return (
              <div
                key={phase.id}
                className={`flex items-center gap-2 text-sm ${phase.isComplete
                  ? "text-muted-foreground"
                  : index === currentPhaseIndex
                    ? "text-foreground"
                    : "text-muted-foreground/60"
                  }`}
                data-testid={`phase-${phase.id}-${campaign.id}`}
              >
                {getPhaseIcon(phase, index)}
                <PhaseIcon className="h-3.5 w-3.5" />
                <span className="flex-1">{phase.label}</span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                  </TooltipTrigger>
                  <TooltipContent side="left" className="max-w-[250px]">
                    <p className="text-xs">{phase.helpText}</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            );
          })}
        </div>

        {/* Current action button */}
        {currentPhase?.action && (
          <div className="pt-2">
            {currentPhase.action.href ? (
              <Button
                size="sm"
                className="w-full"
                disabled={isLoading}
                data-testid={`action-${currentPhase.id}-${campaign.id}`}
                asChild
              >
                <Link href={currentPhase.action.href}>
                  {isLoading && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                  {currentPhase.action.label}
                  <ExternalLink className="h-3 w-3 ml-1.5" />
                </Link>
              </Button>
            ) : (
              <Button
                size="sm"
                className="w-full"
                onClick={currentPhase.action.onClick}
                disabled={isLoading}
                data-testid={`action-${currentPhase.id}-${campaign.id}`}
              >
                {isLoading && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                {currentPhase.action.label}
              </Button>
            )}
          </div>
        )}

        {/* All complete message */}
        {completedPhases === totalPhases && (
          <div className="pt-2 text-center">
            <Badge variant="default" className="bg-primary text-primary-foreground">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Ready to Activate
            </Badge>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export type { SetupProgressCardProps };
