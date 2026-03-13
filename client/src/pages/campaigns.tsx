import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { insertCampaignSchema, type Campaign, type OwnedLinkedinAccount, type LinkedinPage, type Filter, type VirtualAccountPool, type PageAdminLink } from "@shared/schema";
import { getTierDisplayName } from "@shared/subscription";
import { z } from "zod";
import { Plus, Trash2, Edit, AlertTriangle, TrendingUp, BarChart3, Sparkles, UserPlus, Crown, Lock, Zap, Target, CheckCircle2, Clock, Building2, Play, Pause, Settings, XCircle, FileEdit } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Link, useLocation } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { ReactionIcon, ReactionOption } from "@/components/linkedin-reaction-icons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CampaignWizard, type CampaignWizardValues } from "@/components/campaign-wizard";
import { CampaignSetupModal } from "@/components/campaign-setup-modal";
import { getStatusBadgeVariant, getStatusLabel, getCampaignProgress as getCampaignProgressUtil, type CampaignProgressInfo } from "@/lib/campaign-status";

const campaignFormSchema = insertCampaignSchema.omit({
  userId: true,
  lastRunAt: true, // System-managed field
  nextRunAt: true, // System-managed field
  approvalSubmittedAt: true,
  approvedAt: true,
  approvedBy: true,
  approvalNotes: true,
  virtualAccountId: true,
  reactAsActorUrn: true, // Omit to override with lenient validation
}).extend({
  name: z.string().min(1, "Campaign name is required"),
  accountSource: z.enum(["owned", "virtual_rented"]).default("owned"),
  reactActorType: z.enum(["profile", "organization"]).default("profile"),
  reactAsPageId: z.string().nullable().optional(),
  // Lenient validation - allow valid URN, empty string, null, or undefined
  reactAsActorUrn: z.string().nullable().optional().transform(val => {
    if (!val || val === "") return null;
    return val;
  }),
  // Allow null ownedLinkedinAccountId for virtual_rented campaigns (will be assigned after approval)
  ownedLinkedinAccountId: z.string().nullable().optional(),
});

type CampaignFormValues = z.infer<typeof campaignFormSchema>;
type CampaignWithCount = Campaign & { reactionCount: number };

export default function Campaigns() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardMode, setWizardMode] = useState<"create" | "edit">("create");
  const [wizardInitialData, setWizardInitialData] = useState<Partial<CampaignWizardValues> | undefined>(undefined);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [setupModalCampaign, setSetupModalCampaign] = useState<Campaign | null>(null);
  const { subscription, canCreateCampaign, entitlements, isActive } = useSubscription();

  const { data: campaigns, isLoading } = useQuery<CampaignWithCount[]>({
    queryKey: ["/api/campaigns"],
  });

  const { data: accounts } = useQuery<OwnedLinkedinAccount[]>({
    queryKey: ["/api/linkedin-accounts"],
  });

  const { data: linkedinPages } = useQuery<LinkedinPage[]>({
    queryKey: ["/api/linkedin-pages"],
  });

  const { data: filterTemplates } = useQuery<Filter[]>({
    queryKey: ["/api/filters"],
  });

  const { data: virtualAccounts } = useQuery<VirtualAccountPool[]>({
    queryKey: ["/api/virtual-accounts-pool"],
  });

  // Fetch feeds for campaign wizard
  const { data: feeds } = useQuery<any[]>({
    queryKey: ["/api/feeds"],
  });

  // Fetch all page admin links to check specific account-page verification status
  const { data: allPageAdminLinks } = useQuery<PageAdminLink[]>({
    queryKey: ["/api/page-admin-links"],
  });

  const submitForApprovalMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest("POST", `/api/campaigns/${id}/submit-approval`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({
        title: "Submitted for approval",
        description: "An admin will review your campaign shortly.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Submission failed",
        description: error.message,
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: CampaignFormValues) => {
      const res = await apiRequest("POST", "/api/campaigns", data);
      return res.json();
    },
    onSuccess: (response: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      if (response?.approvalStatus === "pending" || response?.message?.includes("admin approval")) {
        toast({
          title: "Campaign submitted for approval",
          description: "An admin will review your campaign and assign a Page-Only Account."
        });
      } else {
        toast({ title: "Campaign created successfully" });
      }
      setEditingId(null);
      form.reset();
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Failed to create campaign",
        description: error.message,
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<CampaignFormValues> }) => {
      const res = await apiRequest("PATCH", `/api/campaigns/${id}`, data);
      return res.json();
    },
    onSuccess: (response: any) => {
      console.log('[Campaign Update] Frontend received response:', response);
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      // Check for approval required - handle both status code (202) and JSON body responses
      // Messages contain: "submitted for approval" or "added to the existing approval request"
      const requiresApproval = response?.status === 202 || 
        response?.message?.includes('approval') || 
        response?.requiresApproval === true;
      if (requiresApproval) {
        // Changes require admin approval - keep form data visible so user can see what they submitted
        toast({
          title: "Changes submitted for review",
          description: "Your changes will be applied after admin approval. You can continue editing or review your pending changes.",
        });
        // Don't reset form or exit edit mode - let user see their pending changes
      } else {
        // Changes applied immediately
        toast({ title: "Campaign updated successfully" });
        setEditingId(null);
        form.reset();
      }
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Failed to update campaign",
        description: error.message,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/campaigns/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["/api/virtual-accounts/assigned"] });
      toast({ title: "Campaign deleted successfully" });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Failed to delete campaign",
        description: error.message,
      });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest("PATCH", `/api/campaigns/${id}`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({ title: "Status updated" });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: error.message,
      });
    },
  });

  const form = useForm<CampaignFormValues>({
    resolver: zodResolver(campaignFormSchema),
    defaultValues: {
      name: "",

      ownedLinkedinAccountId: null,
      reactAsActorUrn: null,
      reactActorType: "profile",
      status: "active",
      accountSource: "owned",
    },
  });

  const accountSource = form.watch("accountSource");
  const selectedAccountId = form.watch("ownedLinkedinAccountId");

  const CAPACITY_PER_ACCOUNT = 4;

  // Build capacity records
  const accountUsedCapacity: Record<string, number> = {};
  const accountMaxCapacity: Record<string, number> = {};

  accounts?.forEach((account) => {
    accountUsedCapacity[account.id] = account.usedUnits ?? 0;
    accountMaxCapacity[account.id] = account.maxUnits ?? CAPACITY_PER_ACCOUNT;
  });

  // Frequency options
  const frequencyOptions = [
    { value: 15, label: "Every 15 min", capacity: 4 },
    { value: 30, label: "Every 30 min", capacity: 2 },
    { value: 60, label: "Every 60 min", capacity: 1 },
  ];

  // Helper functions
  const getCapacityForFrequency = (freq: number) => {
    const option = frequencyOptions.find((o) => o.value === freq);
    return option?.capacity ?? 1;
  };

  const getRemainingCapacityForAccount = (accountId: string | null) => {
    if (!accountId) return 0;
    const account = accounts?.find((a) => a.id === accountId);
    if (!account) return 0;
    const used = account.usedUnits ?? 0;
    const max = account.maxUnits ?? CAPACITY_PER_ACCOUNT;
    return Math.max(0, max - used);
  };

  const toggleStatus = (campaign: Campaign) => {
    const newStatus = campaign.status === "active" ? "paused" : "active";
    toggleStatusMutation.mutate({ id: campaign.id, status: newStatus });
  };

  // Reactive computations
  const remainingCapacity = selectedAccountId
    ? getRemainingCapacityForAccount(selectedAccountId)
    : CAPACITY_PER_ACCOUNT;
  const noCapacityAvailable = accountSource === "owned" && remainingCapacity === 0;
  const allowedFrequencyOptions = frequencyOptions.filter((option) => {
    if (accountSource === "virtual_rented") return true;
    return option.capacity <= remainingCapacity;
  });

  const startCreating = () => {
    setWizardMode("create");
    setWizardInitialData(undefined);
    setEditingCampaignId(null);
    setShowWizard(true);
  };

  const startEditingWizard = (campaign: Campaign) => {
    setWizardMode("edit");
    setEditingCampaignId(campaign.id);
    setWizardInitialData({
      name: campaign.name,

      feedId: campaign.feedId,
      ownedLinkedinAccountId: campaign.ownedLinkedinAccountId,
      reactAsActorUrn: campaign.reactAsActorUrn,
      reactActorType: (campaign.reactActorType as "profile" | "organization") || "profile",
      reactAsPageId: campaign.reactAsPageId || null,
      reactionType: campaign.reactionType,
      frequency: campaign.frequency,
      filterId: campaign.filterId,
      status: campaign.status,
      accountSource: (campaign.accountSource as "owned" | "virtual_rented") || "owned",
      approvalStatus: campaign.approvalStatus,
      searchParams: campaign.searchParams || {},
      businessGoal: campaign.reactActorType === "organization" ? "company" : "personal",
    });
    setShowWizard(true);
  };

  const handleWizardSubmit = (data: CampaignWizardValues) => {
    if (wizardMode === "edit" && editingCampaignId) {
      updateMutation.mutate({ id: editingCampaignId, data: data as CampaignFormValues }, {
        onSuccess: (response: any) => {
          console.log('[Campaign Update - Wizard] Frontend received response:', response);
          queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
          // Check for approval required - handle both status code (202) and JSON body responses
          const requiresApproval = response?.status === 202 || 
            response?.message?.includes('approval') || 
            response?.requiresApproval === true;
          if (requiresApproval) {
            toast({
              title: "Changes submitted for review",
              description: "Your changes will be applied after admin approval.",
            });
            // Don't close wizard - let user see their pending changes
          } else {
            // Changes applied immediately
            toast({ title: "Campaign updated successfully" });
            setShowWizard(false);
            setEditingCampaignId(null);
          }
        },
      });
    } else {
      createMutation.mutate(data as CampaignFormValues, {
        onSuccess: () => setShowWizard(false),
      });
    }
  };

  const startEditing = (campaign: Campaign) => {
    setEditingId(campaign.id);
    form.reset({
      name: campaign.name,

      ownedLinkedinAccountId: campaign.ownedLinkedinAccountId,
      reactAsActorUrn: campaign.reactAsActorUrn,
      reactActorType: (campaign.reactActorType as "profile" | "organization") || "profile",
      reactAsPageId: campaign.reactAsPageId || null,
      filterId: campaign.filterId,
      status: campaign.status,
      accountSource: (campaign.accountSource as "owned" | "virtual_rented") || "owned",
      approvalStatus: campaign.approvalStatus,
    });
  };

  const onSubmit = (data: CampaignFormValues) => {
    if (editingId && editingId !== "new") {
      updateMutation.mutate({ id: editingId, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const onFormError = (errors: any) => {
    console.error("Form errors:", errors);
  };

  // Using centralized status utilities from @/lib/campaign-status

  const getReactAsDisplay = (campaign: Campaign) => {
    if (campaign.reactActorType === 'organization') {
      const page = linkedinPages?.find(p => p.id === campaign.reactAsPageId || p.pageUrn === campaign.reactAsActorUrn);
      return page ? page.pageName : "Company Page";
    }
    return "Personal Profile";
  };

  // Icon mapping for progress info (only icons used by getCampaignProgress)
  const progressIconMap: Record<string, typeof Clock> = {
    'Clock': Clock,
    'XCircle': XCircle,
    'AlertTriangle': AlertTriangle,
  };

  // Get detailed campaign progress status using centralized utility
  const getCampaignProgress = (campaign: Campaign) => {
    const progress = getCampaignProgressUtil({
      campaign,
      linkedinPages,
      accounts,
      virtualAccounts,
      allPageAdminLinks,
    });

    if (!progress) return null;

    // Map icon string to actual component
    return {
      ...progress,
      icon: progressIconMap[progress.icon] || Clock,
    };
  };

  const activeCampaignsCount = campaigns?.filter(c => c.status === 'active').length || 0;
  const totalCampaigns = campaigns?.length || 0;
  const capacityUsed = (accounts || []).reduce((sum, a) => sum + (a.usedUnits || 0), 0);
  const capacityTotal = subscription?.aggregatedEntitlements?.maxCampaigns === -1 ? Infinity : (accounts || []).reduce((sum, a) => sum + (a.maxUnits || CAPACITY_PER_ACCOUNT), 0);
  const capacityAvailable = typeof capacityTotal === 'number' ? Math.max(0, capacityTotal - capacityUsed) : 'âˆž';

  return (
    <div className="p-4 lg:p-6 space-y-4">


      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-blue-500/10">
                <Target className="h-4 w-4 text-blue-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Total Campaigns</p>
                <p className="text-lg font-bold">
                  {totalCampaigns}
                  <span className="text-xs text-muted-foreground font-normal ml-1">/ {typeof capacityTotal === 'number' ? capacityTotal : 'âˆž'}</span>
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-emerald-500/10">
                <Zap className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Active Campaigns</p>
                <p className="text-lg font-bold text-primary">
                  {activeCampaignsCount}
                  <span className="text-xs text-muted-foreground font-normal ml-1">/ {capacityAvailable} left</span>
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-purple-500/10">
                <Clock className="h-4 w-4 text-purple-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Execution Units Used</p>
                <p className="text-lg font-bold text-purple-600">{capacityUsed}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-amber-500/10">
                <TrendingUp className="h-4 w-4 text-amber-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Units Available</p>
                <p className="text-lg font-bold">{capacityAvailable}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>


      {/* Alert: No Profiles */}
      {(!accounts || accounts.length === 0) && !entitlements.canRequestRentedAccounts && (
        <Alert data-testid="alert-add-account" className="bg-gradient-to-r from-[hsl(var(--warning))/0.12] to-[hsl(var(--warning))/0.06] border-[color:var(--warning-border)]/40 py-2">
          <UserPlus className="h-5 w-4 text-[hsl(var(--warning))]" />
          <AlertDescription className="flex items-center justify-between gap-2 text-xs">
            <span>Connect your LinkedIn account first to start creating campaigns.</span>
            <Link href="/profile-ads" data-testid="link-add-account">
              <Button
                size="sm"
                data-testid="button-add-account-cta"
                className="shrink-0 text-xs h-9 bg-[hsl(var(--warning))] text-[var(--warning-foreground)] hover:bg-[color-mix(in_hsl,hsl(var(--warning))_90%,black_10%)]"
              >
                Add Profile
              </Button>
            </Link>
          </AlertDescription>
        </Alert>
      )}



      {/* Alert: View Statistics */}
      {campaigns && campaigns.filter(c => c.status === 'active').length > 0 && (
        <Alert data-testid="alert-view-statistics" className="bg-gradient-to-r from-green-500/10 to-green-500/5 border-green-500/20 py-2">
          <BarChart3 className="h-5 w-4 text-green-600" />
          <AlertDescription className="flex items-center justify-between gap-2 text-xs">
            <span>{activeCampaignsCount} active campaign{activeCampaignsCount > 1 ? 's' : ''} running.</span>
            <Link href="/statistics" data-testid="link-view-statistics">
              <Button size="sm" data-testid="button-view-statistics-cta" className="shrink-0 bg-green-600 hover:bg-green-700 text-xs h-9">
                View Statistics
              </Button>
            </Link>
          </AlertDescription>
        </Alert>
      )}

      <Sheet open={!!editingId} onOpenChange={(open) => { if (!open) { setEditingId(null); form.reset(); } }}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col" data-testid="sheet-campaign-form">
          <SheetHeader className="px-4 py-3 border-b shrink-0">
            <SheetTitle className="text-sm font-medium">{editingId === "new" ? "Create Campaign" : "Edit Campaign"}</SheetTitle>
            <SheetDescription className="text-xs">
              {editingId === "new" ? "Set up a new automated reaction campaign" : "Modify your campaign settings"}
            </SheetDescription>
          </SheetHeader>
          <ScrollArea className="flex-1">
            <Form {...form}>
              <form id="campaign-form" onSubmit={form.handleSubmit(onSubmit, onFormError)} className="space-y-3 p-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Campaign Name</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="My Campaign" className="h-8 text-xs" data-testid="input-campaign-name" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />


                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <FormField
                    control={form.control}
                    name="accountSource"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Account Type</FormLabel>
                        <Select
                          onValueChange={(value) => {
                            field.onChange(value);
                            if (value === "virtual_rented") {
                              form.setValue("ownedLinkedinAccountId", null);
                              // Virtual accounts must react as organization, not personal profile
                              form.setValue("reactActorType", "organization");
                            }
                          }}
                          value={field.value || "owned"}
                        >
                          <FormControl>
                            <SelectTrigger className="h-8 text-xs" data-testid="select-account-source">
                              <SelectValue placeholder="Select account type" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="owned" data-testid="option-owned">Personal Profile</SelectItem>
                            {entitlements.canRequestRentedAccounts && (
                              <SelectItem value="virtual_rented" data-testid="option-virtual">Page-Only Account</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          {field.value === "virtual_rented" ? "Page-Only Account after approval" : "Use connected profile"}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {accountSource === "owned" && (
                    <FormField
                      control={form.control}
                      name="ownedLinkedinAccountId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs">LinkedIn Profile</FormLabel>
                          <Select
                            onValueChange={(value) => {
                              const normalizedValue = value === "none" ? null : value;
                              field.onChange(normalizedValue);
                              if (normalizedValue) {
                                const remaining = getRemainingCapacityForAccount(normalizedValue);
                                const currentFreqCapacity = getCapacityForFrequency(form.getValues("frequency"));
                                if (currentFreqCapacity > remaining) {
                                  const fallback = frequencyOptions.find((opt) => opt.capacity <= remaining);
                                  if (fallback) {
                                    form.setValue("frequency", fallback.value);
                                  }
                                }
                              }
                            }}
                            value={field.value || "none"}
                          >
                            <FormControl>
                              <SelectTrigger className="h-8 text-xs" data-testid="select-account">
                                <SelectValue placeholder="Select a profile" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="none" data-testid="option-none">Select a profile</SelectItem>
                              {accounts?.filter(account => account.accountType === 'owned').map((account) => {
                                const remaining = getRemainingCapacityForAccount(account.id);
                                return (
                                  <SelectItem key={account.id} value={account.id} data-testid={`option-account-${account.id}`}>
                                    {account.displayName} ({remaining} units)
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                          {accounts && accounts.filter(a => a.accountType === 'owned').some((account) => !account.personUrn) && (
                            <div className="flex items-center gap-1 text-xs text-[hsl(var(--warning))] mt-1">
                              <AlertTriangle className="h-3 w-3" />
                              <span>{accounts.filter((account) => account.accountType === 'owned' && !account.personUrn).length} profile(s) missing URN.</span>
                            </div>
                          )}
                          {selectedAccountId && (
                            <div className="text-xs text-muted-foreground mt-2">
                              <div>Used: <strong>{accountUsedCapacity[selectedAccountId] || 0}</strong> / <strong>{accountMaxCapacity[selectedAccountId] || CAPACITY_PER_ACCOUNT}</strong> units</div>
                              <div>Remaining: <strong>{getRemainingCapacityForAccount(selectedAccountId)}</strong> units</div>
                            </div>
                          )}
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                {accountSource === "virtual_rented" && (
                  <Alert className="bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800 py-2">
                    <Sparkles className="h-3 w-3 text-blue-600" />
                    <AlertDescription className="text-xs text-blue-700 dark:text-blue-300">
                      Campaign will be submitted for admin approval. A Page-Only Account will be assigned after review and linked to your company page. Expected review time: Up to 72 hours.
                    </AlertDescription>
                  </Alert>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <FormField
                    control={form.control}
                    name="reactActorType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">React As</FormLabel>
                        {/* For virtual accounts, only organization is allowed */}
                        {accountSource === "virtual_rented" ? (
                          <>
                            <div className="h-8 px-3 py-2 text-xs bg-muted rounded-md flex items-center gap-2">
                              <Building2 className="h-3 w-3 text-muted-foreground" />
                              <span>Company Page</span>
                              <span className="text-[10px] text-muted-foreground ml-auto">(required for page-only accounts)</span>
                            </div>
                            <FormDescription className="text-xs">
                              Page-Only Accounts must react as a company page
                            </FormDescription>
                          </>
                        ) : (
                          <>
                            <Select
                              onValueChange={(value) => {
                                field.onChange(value);
                                if (value === "profile") {
                                  form.setValue("reactAsActorUrn", null);
                                  form.setValue("reactAsPageId", null);
                                }
                              }}
                              value={field.value}
                            >
                              <FormControl>
                                <SelectTrigger className="h-8 text-xs" data-testid="select-react-as-type">
                                  <SelectValue placeholder="Select reaction type" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="profile" data-testid="option-profile">Personal Profile</SelectItem>
                                <SelectItem value="organization" data-testid="option-organization">Company Page</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormDescription className="text-xs">
                              React as yourself or company page
                            </FormDescription>
                          </>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {form.watch("reactActorType") === "organization" && (
                  <FormField
                    control={form.control}
                    name="reactAsPageId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Company Page</FormLabel>
                        <Select
                          onValueChange={(value) => {
                            field.onChange(value === "none" ? null : value);
                            const selectedPage = linkedinPages?.find(p => p.id === value);
                            form.setValue("reactAsActorUrn", selectedPage?.pageUrn || null);
                          }}
                          value={field.value || "none"}
                        >
                          <FormControl>
                            <SelectTrigger className="h-8 text-xs" data-testid="select-company-page">
                              <SelectValue placeholder="Select a company page" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="none" data-testid="option-no-page">Select a page</SelectItem>
                            {linkedinPages && linkedinPages.length > 0 ? (
                              linkedinPages
                                .filter((page) => page.pageUrn)
                                .map((page) => (
                                  <SelectItem
                                    key={page.id}
                                    value={page.id}
                                    data-testid={`option-page-${page.id}`}
                                  >
                                    <span className="flex items-center gap-2">
                                      {page.pageName}
                                      {page.isVerified ? (
                                        <Badge variant="outline" className="text-[var(--success-foreground)] border-[var(--success-border)] bg-[hsl(var(--success))/0.12] text-xs">Verified</Badge>
                                      ) : (
                                        <Badge variant="outline" className="text-xs border-[var(--warning-border)] text-[var(--warning-foreground)]">Pending</Badge>
                                      )}
                                    </span>
                                  </SelectItem>
                                ))
                            ) : (
                              <SelectItem value="no-pages" disabled>No pages available</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        {(!linkedinPages || linkedinPages.length === 0) && (
                          <p className="text-xs text-muted-foreground">
                            No pages found. <Link href="/page-ads" className="underline" data-testid="link-add-page">Add a page first</Link>.
                          </p>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <FormField
                    control={form.control}
                    name="reactionType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Reaction Type</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger className="h-8 text-xs" data-testid="select-reaction-type">
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="like" data-testid="option-like"><ReactionOption type="like" label="Like" /></SelectItem>
                            <SelectItem value="celebrate" data-testid="option-celebrate"><ReactionOption type="celebrate" label="Celebrate" /></SelectItem>
                            <SelectItem value="support" data-testid="option-support"><ReactionOption type="support" label="Support" /></SelectItem>
                            <SelectItem value="funny" data-testid="option-funny"><ReactionOption type="funny" label="Funny" /></SelectItem>
                            <SelectItem value="love" data-testid="option-love"><ReactionOption type="love" label="Love" /></SelectItem>
                            <SelectItem value="insightful" data-testid="option-insightful"><ReactionOption type="insightful" label="Insightful" /></SelectItem>
                            <SelectItem value="curious" data-testid="option-curious"><ReactionOption type="curious" label="Curious" /></SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="frequency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Frequency</FormLabel>
                        <Select
                          onValueChange={(v) => field.onChange(parseInt(v))}
                          value={field.value.toString()}
                          disabled={noCapacityAvailable}
                        >
                          <FormControl>
                            <SelectTrigger className="h-8 text-xs" data-testid="select-frequency">
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {allowedFrequencyOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value.toString()} data-testid={`option-${option.value}`}>
                                {option.label}
                              </SelectItem>
                            ))}
                            {allowedFrequencyOptions.length === 0 && (
                              <SelectItem value="none" disabled data-testid="option-none-locked">
                                No slots available on this account
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          {accountSource === "owned" && selectedAccountId
                            ? `${remainingCapacity} unit(s) free on this account (max ${CAPACITY_PER_ACCOUNT})`
                            : "Max 4 units/hour"}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Status</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger className="h-8 text-xs" data-testid="select-status">
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="active" data-testid="option-active">Active</SelectItem>
                            <SelectItem value="paused" data-testid="option-paused">Paused</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="filterId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">Advanced Filter (Optional)</FormLabel>
                      <Select
                        onValueChange={(value) => field.onChange(value === "none" ? null : value)}
                        value={field.value || "none"}
                      >
                        <FormControl>
                          <SelectTrigger className="h-8 text-xs" data-testid="select-filter-template">
                            <SelectValue placeholder="No target rule" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none" data-testid="option-no-filter">No target rule</SelectItem>
                          {filterTemplates?.map((template) => (
                            <SelectItem key={template.id} value={template.id} data-testid={`option-filter-${template.id}`}>
                              {template.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormDescription className="text-xs">Apply advanced filters to this campaign</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </form>
            </Form>
          </ScrollArea>
          <SheetFooter className="px-4 py-3 border-t shrink-0 flex gap-2 justify-end">
            <Button
              size="sm"
              variant="outline"
              type="button"
              className="text-xs h-9"
              onClick={() => {
                setEditingId(null);
                form.reset();
              }}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              form="campaign-form"
              className="text-xs h-7"
              disabled={createMutation.isPending || updateMutation.isPending}
              data-testid="button-save"
            >
              {createMutation.isPending || updateMutation.isPending
                ? "Saving..."
                : editingId === "new" ? "Create" : "Save"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Campaign Creation Wizard */}
      <CampaignWizard
        isOpen={showWizard}
        onClose={() => {
          setShowWizard(false);
          setEditingCampaignId(null);
          setWizardInitialData(undefined);
        }}
        onSubmit={handleWizardSubmit}
        isSubmitting={wizardMode === "edit" ? updateMutation.isPending : createMutation.isPending}
        mode={wizardMode}
        initialData={wizardInitialData}
        accounts={accounts}
        linkedinPages={linkedinPages}
        filterTemplates={filterTemplates}
        feeds={feeds || []}
        entitlements={{
          ...entitlements,
          canRequestRentedAccount: subscription?.canRequestRentedAccount,
          hasReachedRentedLimit: subscription?.aggregatedEntitlements?.hasReachedRentedLimit,
          pendingRentedRequests: subscription?.currentUsage?.pendingRentedRequests,
          maxRentedAccounts: subscription?.aggregatedEntitlements?.maxRentedAccounts,
        }}
      />

      {/* Action Row: Below KPIs, before List Card */}
      <div className="flex items-center justify-end gap-2 mb-2">
        {!canCreateCampaign && !isActive && (
          <Link href="/subscription" data-testid="link-upgrade-subscription">
            <Button variant="outline" size="sm" data-testid="button-upgrade-subscription" className="border-primary text-primary text-xs h-8">
              <Crown className="h-3 w-3 mr-1.5" />
              Subscribe
            </Button>
          </Link>
        )}
        {!canCreateCampaign && isActive && (
          <Link href="/subscription" data-testid="link-upgrade-limit">
            <Button variant="outline" size="sm" data-testid="button-upgrade-limit" className="border-[var(--warning-border)] text-[var(--warning-foreground)] text-xs h-8">
              <Lock className="h-3 w-3 mr-1.5" />
              Upgrade
            </Button>
          </Link>
        )}
        <Button
          size="sm"
          onClick={startCreating}
          disabled={!canCreateCampaign}
          data-testid="button-create-campaign"
          className="text-xs h-8"
          title={!canCreateCampaign ? "You've reached your campaign limit" : undefined}
        >
          <Plus className="h-3 w-3 mr-1.5" />
          New Campaign
        </Button>
      </div>

      <Card className="border shadow-sm">
        <CardHeader className="p-3 pb-0">
          <CardTitle className="text-sm font-medium">All Campaigns</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : campaigns?.length === 0 ? (
            <div className="relative overflow-hidden p-8 text-center" data-testid="empty-state-campaigns">
              <div className="absolute top-0 left-0 -ml-12 -mt-12 h-64 w-64 rounded-full bg-primary/5 blur-3xl" />
              <div className="relative z-10 flex flex-col items-center gap-6">
                <div className="p-4 rounded-full bg-primary/10 ring-8 ring-primary/5">
                  <Target className="h-10 w-10 text-primary" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold tracking-tight">Generate your first campaign</h3>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                    Automate your LinkedIn interactions with smart reaction flows. Save hours of manual work every week.
                  </p>
                </div>
                <Button size="lg" className="h-12 px-8 font-bold gap-2" onClick={startCreating}>
                  <Plus className="h-5 w-5" />
                  Launch Campaign Wizard
                </Button>
              </div>
            </div>
          ) : (
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-background">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-xs h-8 pl-3">Name</TableHead>
                  <TableHead className="text-xs h-8">Status</TableHead>
                  <TableHead className="text-xs h-8">Type</TableHead>
                  <TableHead className="text-xs h-8">React As</TableHead>
                  <TableHead className="text-xs h-8">Reaction</TableHead>
                  <TableHead className="text-xs h-8">Freq</TableHead>
                  <TableHead className="text-xs h-8">Cost</TableHead>
                  <TableHead className="text-xs h-8 text-right">Reactions</TableHead>
                  <TableHead className="text-xs h-8 text-right pr-3">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns?.map((campaign) => (
                  <TableRow
                    key={campaign.id}
                    className="text-xs hover:bg-muted/40 even:bg-muted/10 transition-colors [&>td]:py-2 [&>td]:align-middle"
                    data-testid={`row-campaign-${campaign.id}`}
                  >
                    <TableCell className="py-2 pl-3">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="font-medium text-xs truncate max-w-[150px] cursor-default">{campaign.name}</div>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{campaign.name}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </TableCell>
                    <TableCell className="py-2">
                      {(() => {
                        const progress = getCampaignProgress(campaign);

                        // Show progress indicator for campaigns that need setup
                        if (progress) {
                          const ProgressIcon = progress.icon;
                          const isClickable = progress.clickable === true;

                          const badgeElement = (
                            <Badge
                              variant="outline"
                              className={`text-[10px] px-1.5 py-0 h-5 ${progress.color} cursor-help`}
                              data-testid={isClickable ? `badge-page-setup-${campaign.id}` : undefined}
                            >
                              <ProgressIcon className="h-2.5 w-2.5 mr-1" />
                              {progress.label}
                            </Badge>
                          );

                          const handleBadgeClick = isClickable ? (e: React.MouseEvent) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setSetupModalCampaign(campaign);
                          } : undefined;

                          return (
                            <div className="flex flex-col gap-1">
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div
                                      onClick={handleBadgeClick}
                                      className={isClickable ? 'cursor-pointer' : ''}
                                    >
                                      {badgeElement}
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent side="right" className="max-w-[200px]">
                                    <div className="text-xs space-y-1">
                                      <div className="font-medium">Campaign Setup Progress</div>
                                      <div className="w-full bg-muted rounded-full h-1.5">
                                        <div
                                          className="bg-primary h-1.5 rounded-full transition-all"
                                          style={{ width: `${progress.progress}%` }}
                                        />
                                      </div>
                                      <div className="text-muted-foreground">
                                        {progress.status === 'under_moderation' && "Our team is reviewing your campaign"}
                                        {progress.status === 'pending_account' && "Waiting for page-only account assignment"}
                                        {progress.status === 'page_setup' && "Click to complete page setup"}
                                        {progress.status === 'rejected' && "Campaign was rejected. Please review and resubmit."}
                                      </div>
                                    </div>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            </div>
                          );
                        }

                        // Normal active/paused toggle
                        if (campaign.status === "active" || campaign.status === "paused") {
                          return (
                            <Button
                              size="icon"
                              variant={campaign.status === "active" ? "default" : "outline"}
                              onClick={() => toggleStatus(campaign)}
                              disabled={toggleStatusMutation.isPending}
                              className={`h-5 w-5 min-h-0 min-w-0 p-0 ${campaign.status === "active"
                                ? "bg-[hsl(var(--success))] text-white hover:bg-[hsl(var(--success))/0.9]"
                                : ""
                                }`}
                              title={campaign.status === "active" ? "Pause" : "Start"}
                            >
                              {campaign.status === "active" ? (
                                <Pause className="h-2.5 w-2.5" />
                              ) : (
                                <Play className="h-2.5 w-2.5" />
                              )}
                            </Button>
                          );
                        }

                        // Fallback status badge - recalculate progress for page_setup check
                        // Since we're in fallback, getCampaignProgress may still return page_setup for org campaigns
                        const fallbackProgress = getCampaignProgress(campaign);
                        const isPageSetupClickable = fallbackProgress?.status === 'page_setup';
                        return (
                          <Badge
                            variant={getStatusBadgeVariant(campaign.status)}
                            className={`text-[10px] px-1.5 py-0 h-5 campaign-status-badge ${isPageSetupClickable ? 'cursor-pointer' : ''}`}
                            onClick={isPageSetupClickable ? () => setSetupModalCampaign(campaign) : undefined}
                            data-testid={isPageSetupClickable ? `badge-page-setup-${campaign.id}` : `badge-status-${campaign.id}`}
                          >
                            {getStatusLabel(campaign.status)}
                          </Badge>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="py-2">
                      {campaign.accountSource === "virtual_rented" ? (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 h-5 border-purple-500 text-purple-600" data-testid={`badge-virtual-${campaign.id}`}>
                          <Sparkles className="h-2.5 w-2.5 mr-0.5" />
                          Engine
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 h-5">Profile</Badge>
                      )}
                    </TableCell>
                    <TableCell className="py-2 text-xs text-muted-foreground truncate max-w-[100px]">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="truncate cursor-default">{getReactAsDisplay(campaign)}</div>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{getReactAsDisplay(campaign)}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </TableCell>
                    <TableCell className="py-2">
                      <span className="flex items-center gap-1">
                        <ReactionIcon type={campaign.reactionType} className="h-3.5 w-3.5" />
                      </span>
                    </TableCell>
                    <TableCell className="py-2 text-xs text-muted-foreground">
                      {campaign.frequency}m
                    </TableCell>
                    <TableCell className="py-2 text-xs text-muted-foreground">
                      {getCapacityForFrequency(campaign.frequency)} units
                    </TableCell>
                    <TableCell className="py-2 text-right">
                      <Badge variant="secondary" className="text-xs px-1.5 py-0 h-5" data-testid={`badge-reactions-${campaign.id}`}>
                        {campaign.reactionCount}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-2 text-right pr-3">
                      <div className="flex items-center justify-end gap-0.5">
                        {(() => {
                          const progress = getCampaignProgress(campaign);
                          if (progress) {
                            return (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[10px] font-medium bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100 hover:text-amber-800"
                                onClick={() => setSetupModalCampaign(campaign)}
                                title="View setup status"
                                data-testid={`button-setup-${campaign.id}`}
                              >
                                <Settings className="h-3 w-3 mr-1" />
                                Setup
                              </Button>
                            );
                          }
                          return null;
                        })()}
                        {campaign.accountSource === "virtual_rented" && !campaign.approvalStatus && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            onClick={() => submitForApprovalMutation.mutate(campaign.id)}
                            disabled={submitForApprovalMutation.isPending}
                            title="Submit for approval"
                            data-testid={`button-submit-approval-${campaign.id}`}
                          >
                            <Sparkles className="h-3 w-3" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          onClick={() => startEditingWizard(campaign)}
                          title="Edit"
                          data-testid={`button-edit-${campaign.id}`}
                        >
                          <Edit className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          onClick={() => deleteMutation.mutate(campaign.id)}
                          title="Delete"
                          data-testid={`button-delete-${campaign.id}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {setupModalCampaign && (
        <CampaignSetupModal
          campaign={setupModalCampaign}
          open={!!setupModalCampaign}
          onOpenChange={(open) => !open && setSetupModalCampaign(null)}
        />
      )}
    </div >
  );
}



