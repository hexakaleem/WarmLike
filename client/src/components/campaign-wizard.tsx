import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { insertCampaignSchema, type Campaign, type OwnedLinkedinAccount, type LinkedinPage, type Filter, type VirtualAccountPool } from "@shared/schema";
import { z } from "zod";
import {
  Check, Sparkles, AlertTriangle, Zap,
  Target, Settings, UserCircle, Building2,
  Plus, Edit, X, ChevronDown, Users, Building, Ban, Smile,
  ArrowRight, ArrowLeft, ChevronRight, Link2, Loader2, ExternalLink,
  HelpCircle, Info, Crown, Lock, Clock, ShieldCheck, CheckCircle2, User,
  Rss, Search
} from "lucide-react";
import { ThumbsUp, PartyPopper, Heart, Lightbulb } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { type LinkedInSearchParams } from "@shared/linkedin-utils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { PricingModal } from "@/components/pricing-modal";

// Reaction option display helper
function ReactionIcon({ type, className }: { type: string; className?: string }) {
  const icons: Record<string, React.ReactNode> = {
    like: <ThumbsUp className={cn("text-blue-500", className)} />,
    celebrate: <PartyPopper className={cn("text-green-500", className)} />,
    support: <Heart className={cn("text-purple-500", className)} />,
    funny: <Smile className={cn("text-amber-500", className)} />,
    love: <Heart className={cn("text-red-500", className)} />,
    insightful: <Lightbulb className={cn("text-yellow-500", className)} />,
    curious: <HelpCircle className={cn("text-orange-500", className)} />,
  };
  return icons[type] || <ThumbsUp className={className} />;
}

// Reaction option display helper
function ReactionOption({ type, label }: { type: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <ReactionIcon type={type} className="h-4 w-4" />
      {label}
    </span>
  );
}

// Form schema with proper validation for all scenarios
const campaignWizardSchema = insertCampaignSchema.omit({
  userId: true,
  lastRunAt: true,
  nextRunAt: true,
  approvalSubmittedAt: true,
  approvedAt: true,
  approvedBy: true,
  approvalNotes: true,
  virtualAccountId: true,
  reactAsActorUrn: true,
}).extend({
  name: z.string().min(1, "Campaign name is required"),

  feedId: z.string().nullable().optional(),
  accountSource: z.enum(["owned", "virtual_rented"]).default("owned"),
  reactActorType: z.enum(["profile", "organization"]).default("profile"),
  reactAsPageId: z.string().nullable().optional(),
  reactAsActorUrn: z.string().nullable().optional().transform(val => {
    if (!val || val === "") return null;
    return val;
  }),
  ownedLinkedinAccountId: z.string().nullable().optional(),
  businessGoal: z.enum(["personal", "company"]).default("personal"),
  filterId: z.string().nullable().optional(),
}).refine((data) => {
  // Enforce feed selection
  return (data.feedId !== null && data.feedId !== undefined && data.feedId !== "");
}, {
  message: "Please select a post feed",
  path: ["feedId"],
}).refine((data) => {
  // For personal profile growth, ownedLinkedinAccountId is required
  if (data.businessGoal === "personal") {
    return data.ownedLinkedinAccountId !== null && data.ownedLinkedinAccountId !== undefined && data.ownedLinkedinAccountId !== "";
  }
  return true;
}, {
  message: "Please select a LinkedIn profile for your campaign",
  path: ["ownedLinkedinAccountId"],
}).refine((data) => {
  // For company growth with owned accounts, need both account and page
  if (data.businessGoal === "company" && data.accountSource === "owned") {
    return data.ownedLinkedinAccountId !== null && data.ownedLinkedinAccountId !== undefined && data.ownedLinkedinAccountId !== "";
  }
  return true;
}, {
  message: "Please select an account to react from",
  path: ["ownedLinkedinAccountId"],
}).refine((data) => {
  // For company growth, reactAsPageId is required
  if (data.businessGoal === "company") {
    return data.reactAsPageId !== null && data.reactAsPageId !== undefined && data.reactAsPageId !== "";
  }
  return true;
}, {
  message: "Please select a company page",
  path: ["reactAsPageId"],
});

export type CampaignWizardValues = z.infer<typeof campaignWizardSchema>;

// Add page schema for inline modal
const addPageSchema = z.object({
  pageUrl: z.string().url("Must be a valid LinkedIn company page URL"),
  pageName: z.string().min(1, "Page name is required"),
  pageUrn: z.string().min(1, "Page URN is required").refine(
    (urn) => urn.startsWith("urn:li:"),
    "Invalid organization URN format"
  ),
});

// Virtual account request schema
const rentedRequestSchema = z.object({
  notes: z.string().optional(),
});

interface CampaignWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CampaignWizardValues) => void;
  isSubmitting: boolean;
  mode: "create" | "edit";
  initialData?: Partial<CampaignWizardValues>;
  accounts?: OwnedLinkedinAccount[];
  linkedinPages?: LinkedinPage[];
  filterTemplates?: Filter[];
  entitlements: {
    canRequestRentedAccounts: boolean;
    canRequestRentedAccount?: boolean;
    pendingRentedRequests?: number;
    maxRentedAccounts?: number;
    hasReachedRentedLimit?: boolean;
  };
  feeds?: any[]; // Allow external feeds
}

const SLOTS_PER_ACCOUNT = 4;

const frequencyOptions = [
  { value: 15, label: "Every 15 min", units: 4 },
  { value: 30, label: "Every 30 min", units: 2 },
  { value: 60, label: "Every 60 min", units: 1 },
];

type WizardStep = 1 | 2 | 3 | 4; // Target, Secure, Launch, Setup

export function CampaignWizard({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  mode,
  initialData,
  accounts = [],
  linkedinPages = [],
  filterTemplates = [],
  entitlements,
  feeds = [],
}: CampaignWizardProps) {
  const { toast } = useToast();
  const { isActive } = useSubscription();

  // Step management
  const [currentStep, setCurrentStep] = useState<WizardStep>(1);

  // Pricing modal state
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [pricingModalFeature, setPricingModalFeature] = useState({ name: "", description: "" });

  // Inline modal states
  const [showAddPageModal, setShowAddPageModal] = useState(false);
  const [showVirtualRequestModal, setShowVirtualRequestModal] = useState(false);
  const [isConnectingAccount, setIsConnectingAccount] = useState(false);
  const [virtualAccountMode, setVirtualAccountMode] = useState<'existing' | 'new'>('existing');
  const [selectedVirtualAccountId, setSelectedVirtualAccountId] = useState<string>('');

  // Query for user's assigned virtual accounts
  const { data: assignedVirtualAccounts = [] } = useQuery<VirtualAccountPool[]>({
    queryKey: ["/api/virtual-accounts/assigned"],
  });

  // Page setup state (for Step 5)
  const [setupAccountId, setSetupAccountId] = useState<string>('');
  const [followCompleted, setFollowCompleted] = useState(false);
  const [adminConfirmed, setAdminConfirmed] = useState(false);
  const [pageSetupStep, setPageSetupStep] = useState<'select' | 'follow' | 'confirm'>('select');

  // Add page form
  const addPageForm = useForm<z.infer<typeof addPageSchema>>({
    resolver: zodResolver(addPageSchema),
    defaultValues: { pageUrl: "", pageName: "", pageUrn: "" },
  });

  // Virtual request form
  const virtualRequestForm = useForm<z.infer<typeof rentedRequestSchema>>({
    resolver: zodResolver(rentedRequestSchema),
    defaultValues: { notes: "" },
  });

  // Mutations
  const addPageMutation = useMutation({
    mutationFn: (data: any) => apiRequest("POST", "/api/linkedin-pages", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
      toast({ title: "Page added successfully" });
      setShowAddPageModal(false);
      addPageForm.reset();
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Failed to add page", description: error.message });
    },
  });

  const lookupPageMutation = useMutation({
    mutationFn: async (url: string) => {
      const response = await apiRequest("POST", "/api/linkedin-pages/lookup", { companyUrl: url });
      return response.json();
    },
    onSuccess: (data) => {
      addPageForm.setValue("pageName", data.pageName);
      addPageForm.setValue("pageUrn", data.pageUrn);
      toast({ title: "Page details found", description: `Found ${data.pageName}` });
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Lookup failed", description: error.message });
    }
  });

  const virtualRequestMutation = useMutation({
    mutationFn: (data: any) => {
      if (!isActive) {
        setPricingModalFeature({
          name: "Page-Only Accounts",
          description: "Virtual accounts are available exclusively for subscribers. Upgrade to access managed accounts."
        });
        setShowPricingModal(true);
        throw new Error("Subscription required");
      }
      return apiRequest("POST", "/api/rented-account-requests", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/rented-account-requests"] });
      toast({ title: "Page-Only Account request submitted" });
      setShowVirtualRequestModal(false);
      virtualRequestForm.reset();
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Request failed", description: error.message });
    },
  });

  // Page setup mutations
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
      toast({ title: "Admin access verified! You can now submit your campaign." });
      setAdminConfirmed(true);
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Verification failed", description: error.message });
    }
  });

  const form = useForm<CampaignWizardValues>({
    resolver: zodResolver(campaignWizardSchema),
    defaultValues: {
      name: "",

      ownedLinkedinAccountId: null,
      reactAsActorUrn: null,
      reactActorType: "profile",
      reactAsPageId: null,
      status: "active",
      accountSource: "owned",
      approvalStatus: null,
      businessGoal: "personal",
      filterId: null,
      ...initialData,
    },
  });

  // Reset form when opening
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(mode === "edit" ? 1 : 1);
      setShowAddPageModal(false);
      setShowVirtualRequestModal(false);
      // Reset page setup state
      setFollowCompleted(false);
      setAdminConfirmed(false);
      setPageSetupStep('select');
      // Pre-populate setupAccountId from initialData (will be validated by sync effect)
      setSetupAccountId(initialData?.ownedLinkedinAccountId || '');
      form.reset({
        name: "",

        ownedLinkedinAccountId: null,
        reactAsActorUrn: null,
        reactActorType: "profile",
        reactAsPageId: null,
        status: "active",
        accountSource: "owned",
        approvalStatus: null,
        searchParams: {},
      businessGoal: "personal",
      filterId: null,
      ...initialData,
      });
    }
  }, [isOpen, initialData, mode]);

  // Derived state
  const businessGoal = form.watch("businessGoal");
  const accountSource = form.watch("accountSource");
  const selectedAccountId = form.watch("ownedLinkedinAccountId");
  const reactActorType = form.watch("reactActorType");
  const watchedReactAsPageId = form.watch("reactAsPageId");

  const ownedAccounts = accounts?.filter(a => a.accountType === 'owned') || [];
  // Show all virtual accounts - not just completed ones (admin may need to set up)
  const rentedAccounts = accounts?.filter(a => a.accountType === 'rented') || [];

  // Check if page setup is required (early check for step navigation)
  const selectedPageForSetup = linkedinPages?.find(p => p.id === watchedReactAsPageId);
  const needsPageSetup = reactActorType === "organization" && accountSource !== "virtual_rented" && selectedPageForSetup && !selectedPageForSetup.isVerified;

  // Sync setupAccountId when user changes account during wizard
  useEffect(() => {
    if (selectedAccountId) {
      const isOwnedAccount = accounts?.some(a => a.id === selectedAccountId && a.accountType === 'owned');
      if (isOwnedAccount) {
        setSetupAccountId(selectedAccountId);
      } else {
        // Clear setupAccountId when selected account is not owned (rented, virtual, etc.)
        setSetupAccountId('');
      }
    } else {
      // Clear setupAccountId when no account is selected
      setSetupAccountId('');
    }
  }, [selectedAccountId, accounts]);

  // Reset page setup state when page selection or actor settings change
  useEffect(() => {
    setFollowCompleted(false);
    setAdminConfirmed(false);
    setPageSetupStep('select');
    // If we're on step 4 and the page no longer needs setup, go back to step 3
    if (currentStep === 4 && !needsPageSetup) {
      setCurrentStep(3);
    }
  }, [watchedReactAsPageId, reactActorType, accountSource]);
  // For virtual accounts, allow unverified pages (admin will verify during setup)
  const allPages = linkedinPages?.filter(p => p.pageUrn) || [];
  const verifiedPages = linkedinPages?.filter(p => p.pageUrn && p.isVerified) || [];

  const accountUsedUnits: Record<string, number> = {};
  const accountMaxUnits: Record<string, number> = {};

  accounts?.forEach((account) => {
    accountUsedUnits[account.id] = account.usedUnits ?? 0;
    accountMaxUnits[account.id] = account.maxUnits ?? SLOTS_PER_ACCOUNT;
  });

  const getRemainingUnitsForAccount = (accountId: string | null) => {
    if (!accountId) return 0;
    const used = accountUsedUnits[accountId] || 0;
    const max = accountMaxUnits[accountId] || SLOTS_PER_ACCOUNT;
    return Math.max(0, max - used);
  };

  const remainingUnits = selectedAccountId ? getRemainingUnitsForAccount(selectedAccountId) : SLOTS_PER_ACCOUNT;

  const allowedFrequencyOptions = frequencyOptions.filter((option) => {
    if (accountSource === "virtual_rented") return true;
    return option.units <= remainingUnits;
  });

  // Connect new personal account
  const handleConnectAccount = async () => {
    setIsConnectingAccount(true);
    try {
      const response = await apiRequest("POST", "/api/linkedin/auth-url", { accountType: "owned" });
      const data = await response.json();
      if (data.url) window.location.href = data.url;
    } catch (error: any) {
      toast({ variant: "destructive", title: "Failed to start connection", description: error.message });
    } finally {
      setIsConnectingAccount(false);
    }
  };

  const validateStep = (step: number): boolean => {
    // In edit mode, allow navigation to any step without strict validation
    if (mode === "edit") {
      return true;
    }

    switch (step) {
      case 1:
        const feedId = form.watch("feedId");
        return (feedId !== null && feedId !== undefined && feedId !== "");
      case 2:
        if (businessGoal === "personal") {
          const selectedAccountId = form.watch("ownedLinkedinAccountId");
          return !!selectedAccountId && selectedAccountId !== "none" && getRemainingUnitsForAccount(selectedAccountId) > 0;
        } else {
          const source = form.watch("accountSource");
          const selectedPageId = form.watch("reactAsPageId");
          if (!selectedPageId || selectedPageId === "none") return false;
          if (source === "owned") {
            const selectedAccountId = form.watch("ownedLinkedinAccountId");
            return !!selectedAccountId && selectedAccountId !== "none" && getRemainingUnitsForAccount(selectedAccountId) > 0;
          }
          return true;
        }
      case 3:
        const name = form.watch("name");
        return !!name && name.trim().length > 0;
      default:
        return true;
    }
  };

  const handleNextStep = () => {
    if (currentStep < totalSteps && validateStep(currentStep)) {
      setCurrentStep((prev) => (prev + 1) as WizardStep);
    }
  };

  const handleJumpToStep = (step: number) => {
    // Can always go back
    if (step < currentStep) {
      setCurrentStep(step as WizardStep);
      return;
    }

    // Jumping forward: validate all intermediate steps
    for (let s = currentStep; s < step; s++) {
      if (!validateStep(s)) {
        toast({
          variant: "destructive",
          title: "Navigation Blocked",
          description: `Please complete required fields on Step ${s} before moving forward.`
        });
        return;
      }
    }
    setCurrentStep(step as WizardStep);
  };

  const handlePrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => (prev - 1) as WizardStep);
    }
  };

  const handleSubmit = async () => {
    if (!isActive) {
      setPricingModalFeature({
        name: "Campaign Creation",
        description: "Upgrade to a paid plan to launch your campaigns and start automation."
      });
      setShowPricingModal(true);
      return;
    }

    // Ensure correct reactActorType based on business goal
    if (businessGoal === "personal") {
      form.setValue("reactActorType", "profile");
      form.setValue("accountSource", "owned");
    } else {
      form.setValue("reactActorType", "organization");
    }

    const isValid = await form.trigger();
    if (isValid) {
      const data = form.getValues();

      // Ensure selected feed resolves to a valid id (prevents accidental null feeds)
      if (data.feedId) {
        const selected = feeds?.find((f: any) => f.id === data.feedId);
        if (!selected) {
          toast({ variant: "destructive", title: "Selected feed not found", description: "Please re-select a feed or enter a manual URL." });
          return;
        } else {
          // Normalize to a non-null string id
          data.feedId = selected.id;
  
        }
      }

      // For personal goal, we should NOT set reactAsActorUrn - let Unipile use the default (account owner)
      if (data.businessGoal === "personal") {
        data.reactAsActorUrn = null;
      }

      // For virtual_rented campaigns with existing virtual account selection
      if (data.accountSource === "virtual_rented" && virtualAccountMode === 'existing' && selectedVirtualAccountId) {
        (data as any).selectedVirtualAccountId = selectedVirtualAccountId;
      }

      onSubmit(data);
    }
  };

  // Total steps - 4 if page setup is needed, otherwise 3
  const totalSteps = (needsPageSetup ? 4 : 3) as WizardStep;

  // Step indicator component with enhanced context
  const StepIndicator = () => (
    <div className="border-b px-6 py-4 bg-muted/30">
      <div className="flex items-center justify-center gap-2 mb-3">
        {Array.from({ length: totalSteps }, (_, i) => i + 1).map((step) => {
          const isCompleted = currentStep > step;
          const isCurrent = currentStep === step;
          const isClickable = mode === "edit" || isCompleted;

          return (
            <div key={step} className="flex items-center">
              <button
                type="button"
                onClick={() => handleJumpToStep(step)}
                disabled={!isClickable && !isCurrent}
                className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold transition-all relative",
                  isCurrent
                    ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20 scale-110"
                    : isCompleted
                      ? "bg-primary/20 text-primary hover:bg-primary/30"
                      : "bg-muted text-muted-foreground",
                  (isClickable || isCurrent) ? "cursor-pointer" : "cursor-not-allowed opacity-50"
                )}
              >
                {isCompleted ? <Check className="h-4 w-4" /> : step}
                {isCurrent && (
                  <span className="absolute -inset-1 rounded-full border border-primary/20 animate-ping opacity-75" />
                )}
              </button>
              {step < totalSteps && (
                <div
                  className={cn(
                    "w-8 lg:w-12 h-0.5 mx-1 rounded-full",
                    currentStep > step ? "bg-primary/50" : "bg-muted"
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="text-center">
        <p className="text-[10px] uppercase font-bold tracking-widest text-primary">
          Step {currentStep} of {totalSteps}: {stepTitles[currentStep].title}
        </p>
      </div>
    </div>
  );

  // Step titles
  const stepTitles: Record<WizardStep, { title: string; description: string; icon: any }> = {
    1: { title: "Target", description: "Who should we attract?", icon: Target },
    2: { title: "What subscription type to use for this campaign", description: "Choose your engine", icon: ShieldCheck },
    3: { title: "Launch", description: "Final preparation", icon: Zap },
    4: { title: "Setup", description: "Verify admin access", icon: Building2 },
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-2 shrink-0">
            <DialogTitle className="text-xl font-semibold">
              {mode === "create" ? "Create New Campaign" : "Edit Campaign"}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {stepTitles[currentStep].description}
            </DialogDescription>
          </DialogHeader>

          <StepIndicator />

          <div className="flex-1 overflow-y-auto px-6 py-6 custom-scrollbar">
            <Form {...form}>
              <form className="space-y-6">

                {/* STEP 1: Target (Feed + Filter) */}
                {currentStep === 1 && (
                      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                        <div className="flex items-center gap-2 pb-2 border-b">
                          <Target className="h-5 w-5 text-primary" />
                          <h3 className="font-medium text-lg">Post Feeds: Who should we attract?</h3>
                        </div>

                        <div className="space-y-4">
                          <FormField
                            control={form.control}
                            name="feedId"
                            render={({ field }) => (
                              <FormItem className="space-y-3">
                                <FormLabel className="text-sm font-semibold">Post Feed</FormLabel>
                                <Select onValueChange={(value) => field.onChange(value === "" ? null : value)} value={field.value ?? ""}>
                                  <FormControl>
                                    <SelectTrigger data-testid="select-feed" className="h-10">
                                      <SelectValue placeholder="Select a post feed to monitor" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {feeds?.map((feed: any) => (
                                      <SelectItem key={feed.id} value={feed.id}>
                                        <div className="flex items-center gap-2">
                                          <Rss className="h-4 w-4 text-muted-foreground" />
                                          {feed.name}
                                        </div>
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>

                                {field.value && feeds?.find(f => f.id === field.value)?.searchParams && (
                                  <div className="p-3 rounded-lg bg-blue-50/50 border border-blue-100/50 space-y-2">
                                    <div className="flex items-center gap-2 text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                                      <Search className="h-3 w-3" />
                                      Feed Search Parameters
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {(feeds.find(f => f.id === field.value)?.searchParams as any).keywordsArray?.map((kw: string, i: number) => (
                                        <Badge key={i} variant="outline" className="text-[10px] bg-blue-100/50 text-blue-700 border-blue-200">
                                          {kw}
                                        </Badge>
                                      ))}
                                      {(feeds.find(f => f.id === field.value)?.searchParams as any).language && (
                                        <Badge variant="secondary" className="text-[10px] h-5 uppercase">
                                          {(feeds.find(f => f.id === field.value)?.searchParams as any).language}
                                        </Badge>
                                      )}
                                      <Badge variant="outline" className="text-[10px] h-5 border-blue-200 text-blue-600">
                                        {(feeds.find(f => f.id === field.value)?.searchParams as any).keywordsLogic || "OR"} Logic
                                      </Badge>
                                    </div>
                                  </div>
                                )}

                                <FormDescription className="text-[11px]">
                                  Select the source of LinkedIn posts. We recommend using <strong>Structured Search</strong> feeds.
                                </FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="filterId"
                            render={({ field }) => (
                              <FormItem className="space-y-3">
                                <FormLabel className="text-sm font-semibold">Filter Rules</FormLabel>
                                <Select onValueChange={(value) => {
                                  if (value === "create") {
                                    // Redirect to the targets page to create a new filter
                                    window.location.href = "/targets";
                                  } else {
                                    field.onChange(value === "none" ? null : value);
                                  }
                                }} value={field.value ?? "none"}>
                                  <FormControl>
                                    <SelectTrigger data-testid="select-filter-template" className="h-10">
                                      <SelectValue placeholder="Select filter rules (optional)" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    <SelectItem value="none">No Filter (All Posts)</SelectItem>
                                    {filterTemplates?.map((template: any) => (
                                      <SelectItem key={template.id} value={template.id}>
                                        <div className="flex items-center gap-2">
                                          <Target className="h-4 w-4 text-muted-foreground" />
                                          {template.name}
                                        </div>
                                      </SelectItem>
                                    ))}
                                    <hr className="my-2" />
                                    <SelectItem value="create">
                                      <div className="flex items-center gap-2 text-primary">
                                        <Plus className="h-4 w-4" />
                                        Create New Filter
                                      </div>
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                                <FormDescription className="text-[11px]">
                                  Filter the posts to only those that match specific criteria. Create new filters on the Targets page.
                                </FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>

                        <div className="p-3 rounded-lg bg-primary/5 border border-primary/10 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                              <ShieldCheck className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-[10px] uppercase font-bold tracking-wider text-primary/70">Next Step</p>
                              <p className="text-xs font-semibold">What subscription type to use for this campaign</p>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-primary/50" />
                        </div>
                      </div>
                    )}

                    {/* STEP 2: What subscription type to use for this campaign (Engine Selection) */}
                    {currentStep === 2 && (
                      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                        <div className="flex items-center gap-2 pb-2 border-b">
                          <ShieldCheck className="h-5 w-5 text-primary" />
                          <h3 className="font-medium text-lg">What subscription type to use for this campaign</h3>
                        </div>

                        {businessGoal === "personal" ? (
                          // Personal Profile Growth - Show personal accounts only
                          <div className="space-y-4">
                            <p className="text-xs text-muted-foreground">
                              Select the personal LinkedIn account that will be used for engagement.
                            </p>

                            <FormField
                              control={form.control}
                              name="ownedLinkedinAccountId"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel className="text-xs text-muted-foreground uppercase tracking-wide font-bold">Personal Account</FormLabel>
                                  <Select
                                    onValueChange={(value) => {
                                      field.onChange(value === "none" ? null : value);
                                      // For profile reactions, we should NOT set reactAsActorUrn - let Unipile use the default (account owner)
                                      form.setValue("reactAsActorUrn", null);
                                    }}
                                    value={field.value || "none"}
                                  >
                                    <FormControl>
                                      <SelectTrigger data-testid="select-personal-account">
                                        <SelectValue placeholder="Select an account" />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      <SelectItem value="none">Select an account</SelectItem>
                                      {ownedAccounts.map((account) => (
                                        <SelectItem key={account.id} value={account.id}>
                                          <span className="flex items-center gap-2">
                                            <UserCircle className="h-4 w-4 text-muted-foreground" />
                                            {account.displayName} ({getRemainingUnitsForAccount(account.id)} slots available)
                                          </span>
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />

                            <div className="flex items-center gap-2 pt-2">
                              <div className="h-px flex-1 bg-border" />
                              <span className="text-xs text-muted-foreground italic">or</span>
                              <div className="h-px flex-1 bg-border" />
                            </div>

                            <Button
                              type="button"
                              variant="outline"
                              className="w-full h-11 border-dashed hover:border-primary hover:text-primary transition-all"
                              onClick={handleConnectAccount}
                              disabled={isConnectingAccount}
                              data-testid="button-connect-new-account"
                            >
                              {isConnectingAccount ? (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              ) : (
                                <Plus className="h-4 w-4 mr-2" />
                              )}
                              Connect New LinkedIn Account
                            </Button>
                          </div>
                        ) : (
                          // Company Page Growth - Show pages and source options
                          <div className="space-y-6">
                            <div className="space-y-4">
                              <FormLabel className="text-xs text-muted-foreground uppercase tracking-wide font-bold">Engine Source</FormLabel>
                              <div className="grid grid-cols-2 gap-4">
                                <div
                                  onClick={() => form.setValue("accountSource", "owned")}
                                  className={cn(
                                    "cursor-pointer rounded-xl border-2 p-4 flex flex-col gap-2 transition-all hover:bg-muted/50",
                                    accountSource === "owned" ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-muted"
                                  )}
                                >
                                  <div className="flex items-center gap-2">
                                    <UserCircle className={cn("h-5 w-5", accountSource === "owned" ? "text-primary" : "text-muted-foreground")} />
                                    <span className="text-sm font-semibold">Own account</span>
                                  </div>
                                  <p className="text-[10px] text-muted-foreground">Use your own account to react on behalf of the page.</p>
                                </div>

                                <div
                                  onClick={() => {
                                    if (!entitlements.canRequestRentedAccounts && !isActive) {
                                      setPricingModalFeature({
                                        name: "Rent Page-Only account",
                                        description: "Page-Only Accounts are available for Secure Page-Only Ads subscribers."
                                      });
                                      setShowPricingModal(true);
                                      return;
                                    }
                                    form.setValue("accountSource", "virtual_rented");
                                    form.setValue("ownedLinkedinAccountId", null);
                                  }}
                                  className={cn(
                                    "cursor-pointer rounded-xl border-2 p-4 flex flex-col gap-2 transition-all hover:bg-muted/50",
                                    accountSource === "virtual_rented" ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-muted"
                                  )}
                                >
                                  <div className="flex items-center gap-2">
                                    <Zap className={cn("h-5 w-5", accountSource === "virtual_rented" ? "text-blue-500" : "text-muted-foreground")} />
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-sm font-semibold">Rent Page-Only account</span>
                                      {!entitlements.canRequestRentedAccounts && <Crown className="h-3 w-3 text-amber-500" />}
                                    </div>
                                  </div>
                                  <p className="text-[10px] text-muted-foreground">We provide a high-trust page-only account for your page.</p>
                                </div>
                              </div>
                            </div>

                            <div className="space-y-4 pt-4 border-t">
                              <FormField
                                control={form.control}
                                name="reactAsPageId"
                                render={({ field }) => (
                                  <FormItem>
                                    <div className="flex items-center justify-between">
                                      <FormLabel className="text-xs text-muted-foreground uppercase tracking-wide font-bold">Target Page</FormLabel>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 text-xs text-primary"
                                        onClick={() => setShowAddPageModal(true)}
                                      >
                                        <Plus className="h-3 w-3 mr-1" /> New Page
                                      </Button>
                                    </div>
                                    <Select
                                      onValueChange={(value) => {
                                        field.onChange(value === "none" ? null : value);
                                        const selectedPage = linkedinPages?.find(p => p.id === value);
                                        form.setValue("reactAsActorUrn", selectedPage?.pageUrn || null);
                                      }}
                                      value={field.value || "none"}
                                    >
                                      <FormControl>
                                        <SelectTrigger>
                                          <SelectValue placeholder="Select target company page" />
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent>
                                        <SelectItem value="none">Select Page...</SelectItem>
                                        {linkedinPages?.map((page) => (
                                          <SelectItem key={page.id} value={page.id}>
                                            <div className="flex items-center gap-2">
                                              <Building2 className="h-4 w-4 text-muted-foreground" />
                                              <span>{page.pageName}</span>
                                              {!page.isVerified && <Badge variant="secondary" className="ml-auto text-[9px] h-4">Pending Setup</Badge>}
                                            </div>
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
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
                                      <FormLabel className="text-xs text-muted-foreground uppercase tracking-wide font-bold">Select Entry Account</FormLabel>
                                      <Select
                                        onValueChange={(value) => field.onChange(value === "none" ? null : value)}
                                        value={field.value || "none"}
                                      >
                                        <FormControl>
                                          <SelectTrigger>
                                            <SelectValue placeholder="Select account with admin access" />
                                          </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                          <SelectItem value="none">Select Account...</SelectItem>
                                          {ownedAccounts.map((account) => (
                                            <SelectItem key={account.id} value={account.id}>{account.displayName}</SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <FormMessage />
                                    </FormItem>
                                  )}
                                />
                              )}

                              {accountSource === "virtual_rented" && (
                                <div className="space-y-3">
                                  {assignedVirtualAccounts.length > 0 ? (
                                    <>
                                      <div className="flex gap-2">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant={virtualAccountMode === 'existing' ? 'default' : 'outline'}
                                          onClick={() => setVirtualAccountMode('existing')}
                                          className="flex-1"
                                        >
                                          Use Existing
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant={virtualAccountMode === 'new' ? 'default' : 'outline'}
                                          onClick={() => {
                                            setVirtualAccountMode('new');
                                            setSelectedVirtualAccountId('');
                                          }}
                                          className="flex-1"
                                        >
                                          Request New
                                        </Button>
                                      </div>

                                      {virtualAccountMode === 'existing' && (
                                        <Select
                                          value={selectedVirtualAccountId}
                                          onValueChange={setSelectedVirtualAccountId}
                                        >
                                          <SelectTrigger className="w-full">
                                            <SelectValue placeholder="Select an assigned page-only account" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {assignedVirtualAccounts.map(account => (
                                              <SelectItem key={account.id} value={account.id}>
                                                <div className="flex items-center gap-2">
                                                  <Zap className="h-3 w-3 text-blue-500" />
                                                  <span>{account.displayName}</span>
                                                  <Badge variant="secondary" className="text-[9px] ml-1">{account.status}</Badge>
                                                </div>
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      )}

                                      {virtualAccountMode === 'new' && (
                                        <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/50">
                                          <p className="text-[10px] text-blue-700 dark:text-blue-300 flex items-center gap-2">
                                            <Sparkles className="h-3 w-3" />
                                            <span>We'll allocate a new <strong>Virtual Engine</strong> for your campaign.</span>
                                          </p>
                                        </div>
                                      )}
                                    </>
                                  ) : (
                                    <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/50">
                                      <p className="text-[10px] text-blue-700 dark:text-blue-300 flex items-center gap-2">
                                        <Sparkles className="h-3 w-3" />
                                        <span>We'll allocate a <strong>Virtual Engine</strong> to mirror your company page reactions.</span>
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="p-3 rounded-lg bg-primary/5 border border-primary/10 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                              <Zap className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-[10px] uppercase font-bold tracking-wider text-primary/70">Next Step</p>
                              <p className="text-xs font-semibold">Launch: Final preparation</p>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-primary/50" />
                        </div>
                      </div>
                    )}

                    {/* STEP 3: Launch (Final Preparation) */}
                    {currentStep === 3 && (
                      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                        <div className="flex items-center gap-2 pb-2 border-b">
                          <Zap className="h-5 w-5 text-primary" />
                          <h3 className="font-medium text-lg">Launch: Final preparation</h3>
                        </div>

                        <div className="grid gap-6">
                          <FormField
                            control={form.control}
                            name="name"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-sm font-semibold">Campaign Name</FormLabel>
                                <FormControl>
                                  <Input {...field} placeholder="e.g., Tech Leaders Outreach - Q1" className="font-medium" />
                                </FormControl>
                                <FormDescription className="text-[10px]">A unique name to help you identify this campaign.</FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          <div className="grid grid-cols-2 gap-4">
                            <FormField
                              control={form.control}
                              name="reactionType"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel className="text-xs text-muted-foreground uppercase font-bold tracking-tight">Reaction</FormLabel>
                                  <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl>
                                      <SelectTrigger>
                                        <SelectValue />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      {["like", "celebrate", "support", "funny", "love", "insightful", "curious"].map(t => (
                                        <SelectItem key={t} value={t}>
                                          <div className="flex items-center gap-2 capitalize">
                                            <ReactionIcon type={t} className="h-3.5 w-3.5" />
                                            {t}
                                          </div>
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </FormItem>
                              )}
                            />

                            <FormField
                              control={form.control}
                              name="frequency"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel className="text-xs text-muted-foreground uppercase font-bold tracking-tight">Post Check</FormLabel>
                                  <Select onValueChange={(v) => field.onChange(parseInt(v))} value={(field.value || 30).toString()}>
                                    <FormControl>
                                      <SelectTrigger>
                                        <SelectValue />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      <SelectItem value="15">Every 15 min</SelectItem>
                                      <SelectItem value="30">Every 30 min</SelectItem>
                                      <SelectItem value="60">Every 60 min</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </FormItem>
                              )}
                            />
                          </div>

                          <FormField
                            control={form.control}
                            name="status"
                            render={({ field }) => (
                              <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-muted/10">
                                <div className="space-y-0.5">
                                  <FormLabel className="text-sm">Auto-Start</FormLabel>
                                  <FormDescription className="text-[10px]">Begin monitoring immediately after creation.</FormDescription>
                                </div>
                                <FormControl>
                                  <Switch
                                    checked={field.value === "active"}
                                    onCheckedChange={(checked) => field.onChange(checked ? "active" : "paused")}
                                  />
                                </FormControl>
                              </FormItem>
                            )}
                          />
                        </div>

                        <div className="p-4 rounded-xl border bg-primary/5 space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-widest text-primary flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Ready for Lift-off
                          </h4>
                          <ul className="text-[11px] space-y-1.5 text-muted-foreground">
                            <li className="flex items-center gap-2"><Check className="h-3 w-3 text-green-500" /> Filters pre-validated</li>
                            <li className="flex items-center gap-2"><Check className="h-3 w-3 text-green-500" /> Reacting as {businessGoal === 'personal' ? 'Profile' : 'Company Page'}</li>
                            <li className="flex items-center gap-2"><Check className="h-3 w-3 text-green-500" /> Scheduled every {form.watch('frequency')} minutes</li>
                          </ul>
                        </div>

                        {needsPageSetup && (
                          <div className="p-3 rounded-lg bg-primary/5 border border-primary/10 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                                <Building2 className="h-4 w-4" />
                              </div>
                              <div>
                                <p className="text-[10px] uppercase font-bold tracking-wider text-primary/70">Next Step</p>
                                <p className="text-xs font-semibold">Setup: Verify admin access</p>
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-primary/50" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* STEP 4: Setup (only for org campaigns with unverified pages) */}
                    {currentStep === 4 && needsPageSetup && (
                      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                        <div className="flex items-center gap-2 pb-2 border-b">
                          <Building2 className="h-5 w-5 text-primary" />
                          <h3 className="font-medium">Page Setup</h3>
                        </div>

                        <p className="text-xs text-muted-foreground">
                          Before your organization campaign can run, we need to verify that you have admin access to the company page.
                          Complete the steps below to enable reactions.
                        </p>

                        {/* Setup Step 1: Select Account */}
                        {pageSetupStep === 'select' && (
                          <div className="space-y-4">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">1</div>
                              <span className="text-sm font-medium">Select Account with Page Admin Access</span>
                            </div>
                            <p className="text-xs text-muted-foreground ml-8">
                              Choose the LinkedIn account that has admin access to this company page.
                            </p>
                            <Select
                              value={setupAccountId}
                              onValueChange={(val) => setSetupAccountId(val)}
                            >
                              <SelectTrigger className="ml-8 w-[calc(100%-2rem)]" data-testid="select-setup-account">
                                <SelectValue placeholder="Select an account..." />
                              </SelectTrigger>
                              <SelectContent>
                                {ownedAccounts.map(acc => (
                                  <SelectItem key={acc.id} value={acc.id}>
                                    {acc.displayName || acc.profileUrl}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              className="ml-8"
                              disabled={!setupAccountId}
                              onClick={() => setPageSetupStep('follow')}
                              data-testid="button-continue-to-follow"
                            >
                              Continue
                            </Button>
                          </div>
                        )}

                        {/* Setup Step 2: Follow Page */}
                        {pageSetupStep === 'follow' && (
                          <div className="space-y-4">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-xs font-bold">1</div>
                              <span className="text-sm text-muted-foreground">Account Selected</span>
                              <Check className="h-4 w-4 text-green-500 ml-2" />
                            </div>
                            <div className="flex items-center gap-2 mt-4">
                              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">2</div>
                              <span className="text-sm font-medium">Follow Company Page</span>
                            </div>
                            <p className="text-xs text-muted-foreground ml-8">
                              The selected account needs to follow the company page before we can verify admin access.
                            </p>
                            <div className="ml-8 flex gap-2">
                              <Button
                                variant="outline"
                                onClick={() => setPageSetupStep('select')}
                                data-testid="button-back-to-select"
                              >
                                <ArrowLeft className="h-4 w-4 mr-2" />
                                Back
                              </Button>
                              {followCompleted ? (
                                <Button onClick={() => setPageSetupStep('confirm')} data-testid="button-continue-to-confirm">
                                  Continue
                                  <ArrowRight className="h-4 w-4 ml-2" />
                                </Button>
                              ) : (
                                <Button
                                  onClick={() => {
                                    if (selectedPageForSetup?.id && setupAccountId) {
                                      forceFollowMutation.mutate({
                                        pageId: selectedPageForSetup.id,
                                        accountId: setupAccountId
                                      });
                                    }
                                  }}
                                  disabled={forceFollowMutation.isPending}
                                  data-testid="button-follow-page"
                                >
                                  {forceFollowMutation.isPending ? (
                                    <>
                                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                      Following...
                                    </>
                                  ) : (
                                    "Follow Page"
                                  )}
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Setup Step 3: Confirm Admin Access */}
                        {pageSetupStep === 'confirm' && (
                          <div className="space-y-4">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-xs font-bold">1</div>
                              <span className="text-sm text-muted-foreground">Account Selected</span>
                              <Check className="h-4 w-4 text-green-500 ml-2" />
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-xs font-bold">2</div>
                              <span className="text-sm text-muted-foreground">Page Followed</span>
                              <Check className="h-4 w-4 text-green-500 ml-2" />
                            </div>
                            <div className="flex items-center gap-2 mt-4">
                              <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">3</div>
                              <span className="text-sm font-medium">Verify Admin Access</span>
                            </div>
                            <p className="text-xs text-muted-foreground ml-8">
                              Click below to verify that the selected account has admin access to this company page.
                            </p>
                            <div className="ml-8 flex gap-2">
                              <Button
                                variant="outline"
                                onClick={() => setPageSetupStep('follow')}
                                data-testid="button-back-to-follow"
                              >
                                <ArrowLeft className="h-4 w-4 mr-2" />
                                Back
                              </Button>
                              {adminConfirmed ? (
                                <Alert className="flex-1 bg-green-50/50 border-green-200/50">
                                  <Check className="h-4 w-4 text-green-600" />
                                  <AlertDescription className="text-xs text-green-800">
                                    <strong>Admin access verified!</strong> You can now create your campaign.
                                  </AlertDescription>
                                </Alert>
                              ) : (
                                <Button
                                  onClick={() => {
                                    if (selectedPageForSetup?.id && setupAccountId) {
                                      verifyAdminMutation.mutate({
                                        pageId: selectedPageForSetup.id,
                                        accountId: setupAccountId
                                      });
                                    }
                                  }}
                                  disabled={verifyAdminMutation.isPending}
                                  data-testid="button-verify-admin"
                                >
                                  {verifyAdminMutation.isPending ? (
                                    <>
                                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                      Verifying...
                                    </>
                                  ) : (
                                    <>
                                      <ShieldCheck className="h-4 w-4 mr-2" />
                                      Verify Admin Access
                                    </>
                                  )}
                                </Button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </form>
                </Form>

            </div>

            <DialogFooter className="px-6 py-4 border-t shrink-0 flex justify-between gap-2 bg-muted/20">
              <div className="flex w-full justify-between">
                <div>
                  {currentStep > 1 && (
                    <Button type="button" variant="outline" onClick={handlePrevStep} data-testid="button-prev-step">
                      <ArrowLeft className="h-4 w-4 mr-2" />
                      Back
                    </Button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel">
                    Cancel
                  </Button>
                  {mode === "edit" && currentStep < totalSteps && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSubmit}
                      disabled={isSubmitting || (needsPageSetup && !adminConfirmed)}
                      data-testid="button-quick-save"
                    >
                      {isSubmitting ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mr-2" />
                      )}
                      Quick Save
                    </Button>
                  )}
                  {currentStep < totalSteps ? (
                    <Button
                      type="button"
                      onClick={handleNextStep}
                      disabled={!validateStep(currentStep)}
                      data-testid="button-next-step"
                    >
                      Next
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSubmit}
                      disabled={isSubmitting || (needsPageSetup && !adminConfirmed)}
                      data-testid="button-submit-campaign"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Creating...
                        </>
                      ) : (
                        mode === "create" ? "Create Campaign" : "Save Changes"
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Inline Add Page Modal */}
      <Dialog open={showAddPageModal} onOpenChange={setShowAddPageModal}>
        <DialogContent className="max-w-md p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">Add Company Page</DialogTitle>
            <DialogDescription className="text-xs">
              Enter the details of the LinkedIn Company Page you want to manage.
            </DialogDescription>
          </DialogHeader>
          <Form {...addPageForm}>
            <form onSubmit={addPageForm.handleSubmit(data => addPageMutation.mutate(data))} className="space-y-4 pt-2">
              <FormField
                control={addPageForm.control}
                name="pageName"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-semibold">Page Name</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Your Company Name" className="h-9 text-sm" data-testid="input-page-name" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={addPageForm.control}
                name="pageUrl"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-semibold">Page URL</FormLabel>
                    <div className="flex gap-2">
                      <FormControl>
                        <Input {...field} placeholder="https://www.linkedin.com/company/..." className="h-9 text-sm flex-1" data-testid="input-page-url" />
                      </FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 px-3"
                        onClick={() => lookupPageMutation.mutate(addPageForm.getValues("pageUrl"))}
                        disabled={lookupPageMutation.isPending}
                        data-testid="button-lookup-page"
                      >
                        {lookupPageMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Lookup"}
                      </Button>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={addPageForm.control}
                name="pageUrn"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-semibold">Page URN</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="urn:li:organization:..." className="h-9 text-sm font-mono" data-testid="input-page-urn" />
                    </FormControl>
                    <FormDescription className="text-[10px]">Auto-filled when you lookup the URL</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowAddPageModal(false)} data-testid="button-cancel-add-page">
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={addPageMutation.isPending} data-testid="button-submit-add-page">
                  {addPageMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : "Add Page"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Inline Page-Only Account Request Modal */}
      <Dialog open={showVirtualRequestModal} onOpenChange={setShowVirtualRequestModal}>
        <DialogContent className="max-w-md p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-500" />
              Request Page-Only Account
            </DialogTitle>
            <DialogDescription className="text-xs">
              Submit a request for a managed page-only account. Our team will review and assign one within 24-72 hours.
            </DialogDescription>
          </DialogHeader>
          <Form {...virtualRequestForm}>
            <form onSubmit={virtualRequestForm.handleSubmit(data => virtualRequestMutation.mutate(data))} className="space-y-4 pt-2">
              <FormField
                control={virtualRequestForm.control}
                name="notes"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-semibold">Notes (Optional)</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="Any special requirements..." className="h-9 text-sm" data-testid="input-virtual-notes" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Alert className="bg-blue-50 border-blue-200">
                <Clock className="h-4 w-4 text-blue-600" />
                <AlertDescription className="text-xs text-blue-700">
                  Virtual accounts are managed LinkedIn profiles that can react on behalf of your company pages. You'll be notified once your request is approved.
                </AlertDescription>
              </Alert>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowVirtualRequestModal(false)} data-testid="button-cancel-virtual-request">
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={virtualRequestMutation.isPending} data-testid="button-submit-virtual-request">
                  {virtualRequestMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : "Submit Request"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
      {showPricingModal && (
        <PricingModal
          isOpen={showPricingModal}
          onOpenChange={setShowPricingModal}
          featureName={pricingModalFeature.name}
          description={pricingModalFeature.description}
        />
      )}
    </>
  );
}
