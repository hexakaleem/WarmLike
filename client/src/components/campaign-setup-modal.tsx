import { useState, useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Campaign, LinkedinPage, OwnedLinkedinAccount, VirtualAccountPool, PageAdminLink } from "@shared/schema";
import { isAccountPageLinkVerified } from "@/lib/campaign-status";
import {
  Clock, CheckCircle2, ArrowRight, Loader2, ShieldCheck, UserCheck,
  Heart, Info, HelpCircle, Copy, ExternalLink, XCircle, Settings,
  FileEdit, AlertTriangle
} from "lucide-react";

// Unified account type for display
type UnifiedAccount = {
  id: string;
  displayName: string;
  profileUrl?: string | null;
  isVirtual: boolean;
  status?: string | null;
};

type CampaignStatus = 'draft' | 'under_moderation' | 'pending_account' | 'account_setup' | 'page_setup' | 'ready' | 'rejected';

interface CampaignSetupModalProps {
  campaign: Campaign;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SetupStep = 'status' | 'select' | 'follow' | 'confirm';

export function CampaignSetupModal({ campaign, open, onOpenChange }: CampaignSetupModalProps) {
  const { toast } = useToast();
  const [setupStep, setSetupStep] = useState<SetupStep>('status');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [followCompleted, setFollowCompleted] = useState(false);
  const [adminConfirmed, setAdminConfirmed] = useState(false);

  const { data: accounts } = useQuery<OwnedLinkedinAccount[]>({
    queryKey: ["/api/linkedin-accounts"],
  });

  // Fetch virtual accounts assigned to the user
  const { data: virtualAccounts } = useQuery<VirtualAccountPool[]>({
    queryKey: ["/api/virtual-accounts/assigned"],
  });

  const { data: linkedinPages } = useQuery<LinkedinPage[]>({
    queryKey: ["/api/linkedin-pages"],
  });

  // Fetch all page admin links to check specific account-page verification status
  const { data: allPageAdminLinks } = useQuery<PageAdminLink[]>({
    queryKey: ["/api/page-admin-links"],
  });

  const page = useMemo(() => {
    return linkedinPages?.find(p => p.id === campaign.reactAsPageId);
  }, [linkedinPages, campaign.reactAsPageId]);

  // Determine the effective account ID based on campaign type
  const effectiveAccountId = useMemo(() => {
    if (campaign.accountSource === 'virtual_rented') {
      return campaign.virtualAccountId;
    }
    return campaign.ownedLinkedinAccountId;
  }, [campaign.accountSource, campaign.virtualAccountId, campaign.ownedLinkedinAccountId]);

  // Get the campaign's assigned account (owned or virtual)
  const campaignAccount = useMemo((): UnifiedAccount | undefined => {
    if (campaign.accountSource === 'virtual_rented' && campaign.virtualAccountId) {
      const virtualAccount = virtualAccounts?.find(a => a.id === campaign.virtualAccountId);
      if (virtualAccount) {
        return {
          id: virtualAccount.id,
          displayName: virtualAccount.displayName,
          profileUrl: virtualAccount.profileUrl,
          isVirtual: true,
          status: virtualAccount.status
        };
      }
    }
    // Fall back to owned accounts
    const ownedAccount = accounts?.find(a => a.id === campaign.ownedLinkedinAccountId);
    if (ownedAccount) {
      return {
        id: ownedAccount.id,
        displayName: ownedAccount.displayName || 'Unknown',
        profileUrl: ownedAccount.profileUrl,
        isVirtual: false,
        status: ownedAccount.status
      };
    }
    return undefined;
  }, [campaign.accountSource, campaign.virtualAccountId, campaign.ownedLinkedinAccountId, virtualAccounts, accounts]);

  const selectedAccount = useMemo((): UnifiedAccount | undefined => {
    // Check virtual accounts first
    const virtualAccount = virtualAccounts?.find(a => a.id === selectedAccountId);
    if (virtualAccount) {
      return {
        id: virtualAccount.id,
        displayName: virtualAccount.displayName,
        profileUrl: virtualAccount.profileUrl,
        isVirtual: true,
        status: virtualAccount.status
      };
    }
    // Then check owned accounts
    const ownedAccount = accounts?.find(a => a.id === selectedAccountId);
    if (ownedAccount) {
      return {
        id: ownedAccount.id,
        displayName: ownedAccount.displayName || 'Unknown',
        profileUrl: ownedAccount.profileUrl,
        isVirtual: false,
        status: ownedAccount.status
      };
    }
    return undefined;
  }, [selectedAccountId, virtualAccounts, accounts]);

  const forceFollowMutation = useMutation({
    mutationFn: ({ pageId, accountId }: { pageId: string; accountId: string }) =>
      apiRequest("POST", `/api/linkedin-pages/${pageId}/force-follow`, { accountId }),
    onSuccess: () => {
      setFollowCompleted(true);
      toast({ title: "Page followed successfully" });
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Failed to follow page", description: error.message });
    }
  });

  const verifyAdminMutation = useMutation({
    mutationFn: ({ pageId, accountId }: { pageId: string; accountId: string }) =>
      apiRequest("POST", `/api/linkedin-pages/${pageId}/verify-admin`, { accountId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({ title: "Admin access verified! Campaign is ready to run." });
      onOpenChange(false);
      resetState();
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Verification failed", description: error.message });
    }
  });

  const resetState = () => {
    setSetupStep('status');
    setSelectedAccountId('');
    setFollowCompleted(false);
    setAdminConfirmed(false);
  };

  const getCampaignStatus = (): CampaignStatus => {
    if (campaign.accountSource === 'virtual_rented') {
      if (campaign.approvalStatus === 'rejected') return 'rejected';
      if (campaign.approvalStatus === 'pending') return 'under_moderation';
      // For virtual rented, check virtualAccountId instead of ownedLinkedinAccountId
      if (!campaign.virtualAccountId) return 'pending_account';
      // Virtual accounts don't have setupStatus - they're ready once assigned
      if (campaign.reactActorType === 'organization' && page && !isAccountPageLinkVerified(campaign, page, allPageAdminLinks)) return 'page_setup';
    } else {
      if (campaign.reactActorType === 'organization' && page && !isAccountPageLinkVerified(campaign, page, allPageAdminLinks)) return 'page_setup';
    }
    return 'ready';
  };

  const status = getCampaignStatus();

  // Build available accounts list based on campaign type
  const availableAccounts = useMemo((): UnifiedAccount[] => {
    // For virtual rented campaigns, show the assigned virtual account
    if (campaign.accountSource === 'virtual_rented' && campaign.virtualAccountId && campaignAccount) {
      return [campaignAccount];
    }

    // For page_setup on virtual rented campaigns, show assigned virtual account
    if (campaign.accountSource === 'virtual_rented' && campaignAccount) {
      return [campaignAccount];
    }

    // For owned campaigns, show all active/connected owned accounts
    const ownedAccounts = accounts?.filter(a => a.status === 'active' || a.status === 'connected') || [];
    return ownedAccounts.map(a => ({
      id: a.id,
      displayName: a.displayName || 'Unknown',
      profileUrl: a.profileUrl,
      isVirtual: false,
      status: a.status
    }));
  }, [campaign.accountSource, campaign.virtualAccountId, campaignAccount, accounts]);

  const handleFollowPage = () => {
    if (page && selectedAccountId) {
      forceFollowMutation.mutate({ pageId: page.id, accountId: selectedAccountId });
    }
  };

  const handleConfirmAdmin = () => {
    if (page && selectedAccountId) {
      verifyAdminMutation.mutate({ pageId: page.id, accountId: selectedAccountId });
    }
  };

  // Auto-select the campaign's account when modal opens for page_setup
  const handleStartPageSetupWithPreselect = () => {
    // For virtual rented campaigns, use virtualAccountId; for owned, use ownedLinkedinAccountId
    if (effectiveAccountId) {
      setSelectedAccountId(effectiveAccountId);
    }
    setSetupStep('select');
  };

  const handleNextStep = () => {
    if (setupStep === 'select') {
      if (!selectedAccountId) {
        toast({ variant: "destructive", title: "Please select an account" });
        return;
      }
      setSetupStep('follow');
    } else if (setupStep === 'follow') {
      if (!followCompleted) {
        toast({ variant: "destructive", title: "Please follow the page first" });
        return;
      }
      setSetupStep('confirm');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied to clipboard" });
  };

  const getStatusInfo = () => {
    switch (status) {
      case 'under_moderation':
        return {
          icon: Clock,
          title: 'Under Review',
          description: 'Your campaign is being reviewed by our team. This typically takes 24-72 hours.',
          color: 'text-amber-600 bg-amber-50 border-amber-200',
          progress: 25
        };
      case 'rejected':
        return {
          icon: XCircle,
          title: 'Rejected',
          description: 'Your campaign was not approved. Please review the feedback and resubmit.',
          color: 'text-red-600 bg-red-50 border-red-200',
          progress: 0
        };
      case 'pending_account':
        return {
          icon: Clock,
          title: 'Pending Account Assignment',
          description: 'A page-only account will be assigned to your campaign soon.',
          color: 'text-blue-600 bg-blue-50 border-blue-200',
          progress: 33
        };
      case 'account_setup':
        return {
          icon: Settings,
          title: 'Complete Page Setup',
          description: 'Your page-only account is assigned. Complete the page setup steps to activate your campaign.',
          color: 'text-purple-600 bg-purple-50 border-purple-200',
          progress: 50,
          actionable: true
        };
      case 'page_setup':
        return {
          icon: AlertTriangle,
          title: 'Page Setup Required',
          description: 'Your company page needs to be verified before the campaign can run.',
          color: 'text-orange-600 bg-orange-50 border-orange-200',
          progress: 66,
          actionable: true
        };
      case 'ready':
        return {
          icon: CheckCircle2,
          title: 'Ready to Run',
          description: 'Your campaign is fully set up and ready to run.',
          color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
          progress: 100
        };
      default:
        return {
          icon: FileEdit,
          title: 'Draft',
          description: 'Your campaign is saved as a draft.',
          color: 'text-slate-600 bg-slate-50 border-slate-200',
          progress: 10
        };
    }
  };

  const statusInfo = getStatusInfo();
  const StatusIcon = statusInfo.icon;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => {
      if (!isOpen) resetState();
      onOpenChange(isOpen);
    }}>
      <DialogContent className="max-w-lg p-0 max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="p-6 pb-4 border-b bg-muted/30">
          <DialogTitle className="text-lg font-semibold flex items-center gap-2">
            <Settings className="h-5 w-5 text-primary" />
            Campaign Setup: {campaign.name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Complete the setup steps to activate your campaign.
          </DialogDescription>

          {setupStep !== 'status' && (
            <div className="flex items-center gap-2 pt-3">
              <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${setupStep === 'select' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                <UserCheck className="h-3.5 w-3.5" />
                <span>1. Select</span>
              </div>
              <ArrowRight className="h-3 w-3 text-muted-foreground" />
              <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${setupStep === 'follow' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                <Heart className="h-3.5 w-3.5" />
                <span>2. Follow</span>
              </div>
              <ArrowRight className="h-3 w-3 text-muted-foreground" />
              <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${setupStep === 'confirm' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>3. Confirm</span>
              </div>
            </div>
          )}
        </DialogHeader>

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {setupStep === 'status' && (
            <>
              <div className="space-y-4">
                <div className={`flex items-start gap-3 p-4 rounded-lg border ${statusInfo.color}`}>
                  <StatusIcon className="h-5 w-5 mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{statusInfo.title}</p>
                    <p className="text-xs opacity-80">{statusInfo.description}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Setup Progress</span>
                    <span className="font-medium">{statusInfo.progress}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div
                      className="bg-primary h-2 rounded-full transition-all"
                      style={{ width: `${statusInfo.progress}%` }}
                    />
                  </div>
                </div>

                {page && (
                  <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border">
                    <div className="h-10 w-10 rounded-md bg-primary/10 flex items-center justify-center text-sm font-bold text-primary shrink-0">
                      {page.pageName?.charAt(0) || '?'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{page.pageName}</p>
                      <div className="flex items-center gap-2">
                        <Badge variant={isAccountPageLinkVerified(campaign, page, allPageAdminLinks) ? "default" : "outline"} className="text-[9px] h-4">
                          {isAccountPageLinkVerified(campaign, page, allPageAdminLinks) ? "Verified" : "Not Verified"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                  Close
                </Button>
                {(status === 'page_setup' || status === 'account_setup') && (
                  <Button
                    size="sm"
                    onClick={handleStartPageSetupWithPreselect}
                    data-testid="button-start-page-setup"
                  >
                    Complete Page Setup
                    <ArrowRight className="h-4 w-4 ml-1.5" />
                  </Button>
                )}
              </DialogFooter>
            </>
          )}

          {setupStep === 'select' && (
            <>
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-foreground block mb-1.5">
                    {status === 'account_setup' ? 'Assigned Page-Only Account' : 'Select LinkedIn Account'}
                  </label>
                  <Select
                    value={selectedAccountId}
                    onValueChange={setSelectedAccountId}
                    disabled={status === 'account_setup' && availableAccounts.length === 1}
                  >
                    <SelectTrigger className="h-10 text-sm" data-testid="select-setup-account">
                      <SelectValue placeholder="Choose an account to manage this page" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableAccounts.map(account => (
                        <SelectItem key={account.id} value={account.id} className="text-sm">
                          <div className="flex items-center gap-2">
                            <div className="h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                              {account.displayName?.charAt(0) || '?'}
                            </div>
                            <span>{account.displayName}</span>
                            <Badge variant="outline" className="text-[9px] h-4 ml-1">{account.isVirtual ? 'Virtual' : 'Owned'}</Badge>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Alert className="bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/50">
                  <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <AlertDescription className="text-xs text-blue-800 dark:text-blue-200">
                    {status === 'account_setup' ? (
                      <><strong>This page-only account</strong> has been assigned to your campaign. Complete the setup steps to verify page admin access.</>
                    ) : (
                      <><strong>Why select an account?</strong> This account will be used to verify you have admin access to the company page. Choose an account that is already a page administrator on LinkedIn.</>
                    )}
                  </AlertDescription>
                </Alert>
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setSetupStep('status')}>Back</Button>
                <Button
                  size="sm"
                  disabled={!selectedAccountId}
                  onClick={handleNextStep}
                  data-testid="button-next-step-1"
                >
                  Continue
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </DialogFooter>
            </>
          )}

          {setupStep === 'follow' && (
            <>
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border">
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold text-primary shrink-0">
                    {selectedAccount?.displayName?.charAt(0) || '?'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{selectedAccount?.displayName}</p>
                    <p className="text-xs text-muted-foreground">will follow {page?.pageName}</p>
                  </div>
                  {followCompleted && (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 ml-auto shrink-0" />
                  )}
                </div>

                {!followCompleted ? (
                  <>
                    <Alert className="bg-amber-50 border-amber-200">
                      <HelpCircle className="h-4 w-4 text-amber-600" />
                      <AlertDescription className="text-xs text-amber-800">
                        <strong>Why follow the page?</strong> LinkedIn requires the account to follow the company page before it can be added as an admin. We'll do this automatically for you.
                      </AlertDescription>
                    </Alert>

                    <Button
                      className="w-full h-10"
                      onClick={handleFollowPage}
                      disabled={forceFollowMutation.isPending}
                      data-testid="button-follow-page"
                    >
                      {forceFollowMutation.isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Following page...
                        </>
                      ) : (
                        <>
                          <Heart className="h-4 w-4 mr-2" />
                          Follow Company Page
                        </>
                      )}
                    </Button>
                  </>
                ) : (
                  <Alert className="bg-emerald-50 border-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <AlertDescription className="text-xs text-emerald-800">
                      <strong>Page followed successfully!</strong> The account is now following your company page. You can proceed to the next step.
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setSetupStep('select')}>Back</Button>
                <Button
                  size="sm"
                  disabled={!followCompleted}
                  onClick={handleNextStep}
                  data-testid="button-next-step-2"
                >
                  Continue
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </DialogFooter>
            </>
          )}

          {setupStep === 'confirm' && (
            <>
              <div className="space-y-4">
                <Alert className="bg-blue-50 border-blue-200">
                  <Info className="h-4 w-4 text-blue-600" />
                  <AlertDescription className="text-xs text-blue-800 space-y-2">
                    <p><strong>Final step: Add admin access on LinkedIn</strong></p>
                    <p>Open your company page settings on LinkedIn and add <strong>{selectedAccount?.displayName}</strong> as a page administrator.</p>
                  </AlertDescription>
                </Alert>

                <div className="space-y-3 p-4 rounded-lg border bg-muted/30">
                  <p className="text-xs font-semibold text-foreground">How to add an admin on LinkedIn:</p>
                  <ol className="text-xs text-muted-foreground space-y-2 list-decimal list-inside">
                    <li>Go to your company page on LinkedIn</li>
                    <li>Click <strong>"Settings"</strong> (gear icon) in the top menu</li>
                    <li>Select <strong>"Manage admins"</strong> from the left sidebar</li>
                    <li>Click <strong>"Add admin"</strong> and search for the account name below</li>
                    <li>Select <strong>"Super admin"</strong> or <strong>"Content admin"</strong> role</li>
                    <li>Return here and click "Confirm Admin Access"</li>
                  </ol>

                  <div className="flex items-center gap-2 p-2 rounded bg-background border mt-3">
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                      {selectedAccount?.displayName?.charAt(0) || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{selectedAccount?.displayName}</p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0"
                      onClick={() => copyToClipboard(selectedAccount?.displayName || '')}
                      title="Copy name"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {page?.pageUrl && (
                  <Button
                    variant="outline"
                    className="w-full h-9 text-xs"
                    onClick={() => window.open(page.pageUrl!, '_blank')}
                    data-testid="button-open-linkedin-page"
                  >
                    <ExternalLink className="h-3.5 w-3.5 mr-2" />
                    Open Company Page on LinkedIn
                  </Button>
                )}

                <div className="flex items-start gap-3 p-3 rounded-lg border bg-muted/30 mt-2">
                  <Checkbox
                    id="admin-confirmed-campaign"
                    checked={adminConfirmed}
                    onCheckedChange={(checked) => setAdminConfirmed(checked === true)}
                    className="mt-0.5"
                    data-testid="checkbox-admin-confirmed"
                  />
                  <label htmlFor="admin-confirmed-campaign" className="text-xs text-foreground cursor-pointer leading-relaxed">
                    I confirm that I have added <strong>{selectedAccount?.displayName}</strong> as an administrator on my LinkedIn company page settings.
                  </label>
                </div>
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setSetupStep('follow')}>Back</Button>
                <Button
                  size="sm"
                  onClick={handleConfirmAdmin}
                  disabled={verifyAdminMutation.isPending || !adminConfirmed}
                  data-testid="button-confirm-admin"
                >
                  {verifyAdminMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4 mr-2" />
                      Confirm Admin Access
                    </>
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
