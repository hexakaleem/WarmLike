import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertRentedAccountRequestSchema, type OwnedLinkedinAccount, type Campaign, type LinkedinPage, type Feed, type Filter, type VirtualAccountPool } from "@shared/schema";
import { z } from "zod";
import {
    Loader2, Crown, Lock, Settings, Plus, UserCircle, Trash2,
    CheckCircle2, AlertCircle, Clock, UserPlus, AlertTriangle, RefreshCw, Building2, Info, HelpCircle,
    ArrowRight, Heart, UserCheck, ShieldCheck, Copy, ExternalLink, Cpu
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { UpgradeGate } from "@/components/upgrade-gate";
import { PricingModal } from "@/components/pricing-modal";
import { getAccountStatusLabel, getAccountStatusBadgeClasses } from "@/lib/campaign-status";

type ExtendedOwnedLinkedinAccount = OwnedLinkedinAccount & {
    setupStatus?: string | null;
    targetCompanyPageUrl?: string | null;
    targetPageUrn?: string | null;
    headline?: string | null;
};

type RentedAccountRequest = {
    id: string;
    userId: string;
    campaignId: string | null;
    status: string;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
};

type PageAdminLinkWithPage = {
    id: string;
    pageId: string;
    linkedinAccountId: string | null;
    adminVerified: boolean;
    page: {
        id: string;
        pageName: string;
        pageUrl: string;
        isVerified: boolean;
    } | null;
};

const rentedAccountFormSchema = insertRentedAccountRequestSchema
    .omit({ userId: true })
    .extend({
        campaignId: z.string().optional().nullable(),
        feedId: z.string().min(1, "Please select a post feed"),
        filterId: z.string().optional().nullable(),
        linkedinPageId: z.string().min(1, "Please select a company page"),
    });

const setupPageSchema = z.object({
    linkedinPageId: z.string().min(1, "Please select a company page"),
});

export default function VirtualAccounts() {
    const { toast } = useToast();
    const [activeTab, setActiveTab] = useState("owned");
    const [isConnecting, setIsConnecting] = useState(false);
    const { isActive, subscription, canRequestRentedAccount } = useSubscription();

    const [showRentedRequestModal, setShowRentedRequestModal] = useState(false);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [pricingModalFeature, setPricingModalFeature] = useState<{ name: string, description: string }>({ name: "", description: "" });
    const [showAccountSetupModal, setShowAccountSetupModal] = useState(false);
    const [selectedAccountForSetup, setSelectedAccountForSetup] = useState<ExtendedOwnedLinkedinAccount | null>(null);
    const [accountSetupStep, setAccountSetupStep] = useState<'select' | 'follow' | 'confirm'>('select');
    const [accountSetupPageId, setAccountSetupPageId] = useState<string | null>(null);
    const [followCompleted, setFollowCompleted] = useState(false);
    const [adminConfirmed, setAdminConfirmed] = useState(false);

    const { data: accounts, isLoading: accountsLoading } = useQuery<ExtendedOwnedLinkedinAccount[]>({
        queryKey: ["/api/linkedin-accounts"],
    });

    // Fetch page-only accounts from the pool assigned to this user
    const { data: virtualAccounts = [], isLoading: virtualAccountsLoading } = useQuery<VirtualAccountPool[]>({
        queryKey: ["/api/virtual-accounts/assigned"],
    });

    const { data: pages } = useQuery<LinkedinPage[]>({
        queryKey: ["/api/linkedin-pages"],
    });

    // Fetch page admin links for all rented accounts in one query
    const rentedAccountIds = accounts?.filter((a: any) => a.accountType === 'rented').map((a: any) => a.id) || [];
    const { data: accountPagesMap = {} } = useQuery<Record<string, PageAdminLinkWithPage[]>>({
        queryKey: ["/api/linkedin-accounts/page-admin-links", rentedAccountIds.join(',')],
        queryFn: async () => {
            if (rentedAccountIds.length === 0) return {};
            const results: Record<string, PageAdminLinkWithPage[]> = {};
            await Promise.all(
                rentedAccountIds.map(async (accountId) => {
                    try {
                        const response = await fetch(`/api/linkedin-accounts/${accountId}/page-admin-links`, { credentials: 'include' });
                        if (response.ok) {
                            results[accountId] = await response.json();
                        }
                    } catch (e) {
                        results[accountId] = [];
                    }
                })
            );
            return results;
        },
        enabled: rentedAccountIds.length > 0,
        staleTime: 30000,
    });

    const { data: campaigns } = useQuery<Campaign[]>({
        queryKey: ["/api/campaigns"],
    });

    const { data: feeds } = useQuery<Feed[]>({
        queryKey: ["/api/feeds"],
    });

    const { data: filterTemplates } = useQuery<Filter[]>({
        queryKey: ["/api/filters"],
    });

    const { data: rentedRequests } = useQuery<RentedAccountRequest[]>({
        queryKey: ["/api/rented-account-requests"],
    });

    const rentedRequestForm = useForm<z.infer<typeof rentedAccountFormSchema>>({
        resolver: zodResolver(rentedAccountFormSchema),
        defaultValues: { campaignId: "", notes: "", feedId: "", filterId: "", linkedinPageId: "" },
    });

    const setupPageForm = useForm<z.infer<typeof setupPageSchema>>({
        resolver: zodResolver(setupPageSchema),
        defaultValues: { linkedinPageId: "" },
    });

    const rentedRequestMutation = useMutation({
        mutationFn: (data: z.infer<typeof rentedAccountFormSchema>) =>
            apiRequest("POST", "/api/rented-account-requests", data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/rented-account-requests"] });
            toast({ title: "Page-Only Account request submitted" });
            setShowRentedRequestModal(false);
            rentedRequestForm.reset();
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Request failed", description: error.message });
        },
    });

    const setupAccountPageMutation = useMutation({
        mutationFn: async ({ accountId, linkedinPageId }: { accountId: string; linkedinPageId: string }) => {
            const response = await apiRequest("POST", `/api/linkedin-accounts/${accountId}/setup-page`, { linkedinPageId });
            return response.json();
        },
        onSuccess: (data, variables) => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts/page-admin-links"] });
            setFollowCompleted(true);
            setAccountSetupPageId(variables.linkedinPageId);
            toast({ title: "Page followed successfully!" });
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Failed to follow page", description: error.message });
        },
    });

    const verifyAdminMutation = useMutation({
        mutationFn: async ({ accountId, pageId }: { accountId: string; pageId?: string }) => {
            const resp = await apiRequest("POST", `/api/linkedin-accounts/${accountId}/verify-admin`, { pageId });
            return resp.json();
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts/page-admin-links"] });
            if (data.verified) {
                toast({ title: "Verification successful!" });
                closeAccountSetupModal();
            } else {
                toast({ variant: "destructive", title: "Not verified", description: data.message });
            }
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Verification failed", description: error.message });
        },
    });

    const openAccountSetupModal = (account: ExtendedOwnedLinkedinAccount) => {
        setSelectedAccountForSetup(account);
        setShowAccountSetupModal(true);
        setAccountSetupStep('select');
        setAccountSetupPageId(null);
        setFollowCompleted(false);
        setAdminConfirmed(false);
        setupPageForm.reset({ linkedinPageId: "" });
    };

    const closeAccountSetupModal = () => {
        setShowAccountSetupModal(false);
        setSelectedAccountForSetup(null);
        setAccountSetupStep('select');
        setAccountSetupPageId(null);
        setFollowCompleted(false);
        setAdminConfirmed(false);
    };

    const handleFollowPage = () => {
        if (selectedAccountForSetup && accountSetupPageId) {
            setupAccountPageMutation.mutate({
                accountId: selectedAccountForSetup.id,
                linkedinPageId: accountSetupPageId
            });
        }
    };

    const handleNextStep = () => {
        if (accountSetupStep === 'select' && accountSetupPageId) {
            setAccountSetupStep('follow');
        } else if (accountSetupStep === 'follow' && followCompleted) {
            setAccountSetupStep('confirm');
        }
    };

    const handleConfirmAdmin = () => {
        if (selectedAccountForSetup && adminConfirmed) {
            verifyAdminMutation.mutate({
                accountId: selectedAccountForSetup.id,
                pageId: accountSetupPageId || undefined
            });
        }
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        toast({ title: "Copied to clipboard" });
    };

    const connectOwnedAccount = async () => {
        setIsConnecting(true);
        try {
            const response = await apiRequest("POST", "/api/linkedin/auth-url", { accountType: "owned" });
            const data = await response.json();
            if (data.url) window.location.href = data.url;
        } catch (error: any) {
            toast({ variant: "destructive", title: "Failed to start connection", description: error.message });
        } finally {
            setIsConnecting(false);
        }
    };

    // Use page-only accounts from the pool instead of filtering OwnedLinkedinAccounts
    // Rented accounts for backwards compatibility (if still needed for page admin links)
    const rentedAccounts = accounts?.filter((a: any) => a.accountType === 'rented') || [];
    const ownedAccounts = accounts?.filter((a: any) => a.accountType === 'owned') || [];

    const deleteAccountMutation = useMutation({
        mutationFn: (id: string) => apiRequest("DELETE", `/api/linkedin-accounts/${id}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
            toast({ title: "Account disconnected" });
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Failed to disconnect", description: error.message });
        },
    });

    const agg = subscription?.aggregatedEntitlements;
    const isAccountLimitReached = agg?.hasReachedAccountLimit || false;
    const canConnectOwned = isActive && agg?.canConnectOwnAccounts && !isAccountLimitReached;
    const isRentedLimitReached = agg?.hasReachedRentedLimit || false;
    const canRequestRented = isActive && agg?.canRequestRentedAccounts && !isRentedLimitReached;

    const organizationCampaigns = campaigns?.filter((c: any) => c.reactActorType === 'organization') || [];

    const getStatusBadge = (status: string) => {
        // Use centralized status utilities for consistent styling
        switch (status) {
            case 'active':
            case 'connected':
                return <Badge className="bg-emerald-600/10 text-emerald-600 hover:bg-emerald-600/20 shadow-none border-emerald-200/50 text-[10px] h-5 px-1.5 font-medium">{getAccountStatusLabel(status)}</Badge>;
            case 'pending':
                return <Badge variant="outline" className="bg-amber-50 text-amber-600 border-amber-200/50 text-[10px] h-5 px-1.5 font-medium">{getAccountStatusLabel(status)}</Badge>;
            case 'completed':
                return <Badge variant="outline" className="bg-blue-50 text-blue-600 border-blue-200/50 text-[10px] h-5 px-1.5 font-medium">Approved</Badge>;
            default:
                return <Badge variant="outline" className="text-muted-foreground border-border text-[10px] h-5 px-1.5 font-medium">{getAccountStatusLabel(status)}</Badge>;
        }
    };

    if (accountsLoading || virtualAccountsLoading) {
        return (
            <div className="p-4 lg:p-6 space-y-4">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-24 w-full" />
            </div>
        );
    }

    /* Soft Gate: Removed full-page lock. Now handled with banners and button restrictions. */
    const showUpgradeBanner = !isActive || !agg?.canRequestRentedAccounts;

    return (
        <div className="p-4 lg:p-6 space-y-4">
            {showUpgradeBanner && (
                <UpgradeGate
                    feature="Page-Only Accounts"
                    description={!agg?.canRequestRentedAccounts
                        ? "Virtual accounts are available exclusively for Secure Page-Only Ads subscribers. Upgrade to access managed accounts."
                        : "Upgrade to a paid plan to request managed page-only accounts for your campaigns."
                    }
                    variant="banner"
                />
            )}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-purple-500/10">
                                <UserPlus className="h-4 w-4 text-purple-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Page-Only Accounts</p>
                                <p className="text-lg font-bold">{virtualAccounts.length}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-emerald-500/10">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Assigned</p>
                                <p className="text-lg font-bold">{virtualAccounts.filter(a => a.status === 'assigned').length}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-amber-500/10">
                                <Clock className="h-4 w-4 text-amber-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Available</p>
                                <p className="text-lg font-bold">{virtualAccounts.filter(a => a.status === 'available').length}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-blue-500/10">
                                <AlertCircle className="h-4 w-4 text-blue-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Requests</p>
                                <p className="text-lg font-bold">{rentedRequests?.length || 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <Cpu className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Accounts</h2>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        size="sm"
                        onClick={() => {
                            if (!isActive || !agg?.canConnectOwnAccounts || isAccountLimitReached) {
                                setPricingModalFeature({
                                    name: "Profile Connections",
                                    description: isAccountLimitReached
                                        ? "You have reached your current profile connection limit. Upgrade your plan to connect more profiles."
                                        : "Upgrade to a paid plan to connect your LinkedIn profile and start automation."
                                });
                                setShowPricingModal(true);
                                return;
                            }
                            connectOwnedAccount();
                        }}
                        disabled={isConnecting}
                        className="text-xs h-8"
                        data-testid="button-connect-account"
                    >
                        {isConnecting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                        Connect Account
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => window.open("https://mirrorprofiles.com/en/?ref=warmlike", "_blank")}
                        className="text-xs h-8"
                        data-testid="button-partner-accounts"
                    >
                        <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                        Partner Accounts
                    </Button>
                    <Button
                        size="sm"
                        onClick={() => setShowRentedRequestModal(true)}
                        className="text-xs h-8"
                        data-testid="button-request-virtual-account"
                    >
                        <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                        Request Page-Only Account
                    </Button>
                </div>
            </div>
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
                <TabsList className="h-9 p-1 bg-muted/50 border border-border/50 rounded-lg w-fit">
                    <TabsTrigger value="owned" className="text-xs font-medium px-3 h-7 data-[state=active]:bg-background data-[state=active]:shadow-sm" data-testid="tab-owned">
                        <UserCircle className="h-3.5 w-3.5 mr-1.5" />
                        Own/Partner Accounts
                    </TabsTrigger>
                    <TabsTrigger value="accounts" className="text-xs font-medium px-3 h-7 data-[state=active]:bg-background data-[state=active]:shadow-sm" data-testid="tab-accounts">
                        <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                        Page-Only Accounts
                    </TabsTrigger>
                    <TabsTrigger value="requests" className="text-xs font-medium px-3 h-7 data-[state=active]:bg-background data-[state=active]:shadow-sm" data-testid="tab-requests">
                        <Clock className="h-3.5 w-3.5 mr-1.5" />
                        Page-Only Account Requests
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="owned" className="m-0 focus-visible:outline-none">
                    <Card className="border shadow-sm">
                        {ownedAccounts.length > 0 ? (
                            <div className="relative overflow-x-auto">
                                <Table>
                                    <TableHeader className="bg-muted/50">
                                        <TableRow className="hover:bg-transparent">
                                            <TableHead className="text-xs h-9 pl-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Profile</TableHead>
                                            <TableHead className="text-xs h-9 font-semibold text-muted-foreground uppercase tracking-wider border-b">Status</TableHead>
                                            <TableHead className="text-xs h-9 text-right pr-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {ownedAccounts.map((account) => (
                                            <TableRow key={account.id} className="group text-sm hover:bg-muted/40 even:bg-muted/10 transition-colors" data-testid={`row-owned-account-${account.id}`}>
                                                <TableCell className="py-3 pl-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-8 w-8 rounded bg-muted flex items-center justify-center group-hover:bg-primary/5 transition-colors">
                                                            <span className="text-xs font-bold text-muted-foreground group-hover:text-primary">{account.displayName.charAt(0).toUpperCase()}</span>
                                                        </div>
                                                        <div>
                                                            <p className="font-medium text-xs">{account.displayName}</p>
                                                            {account.profileUrl && (
                                                                <p className="text-[10px] text-muted-foreground truncate max-w-[200px]">{account.profileUrl}</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="py-3">{getStatusBadge(account.status || 'unknown')}</TableCell>
                                                <TableCell className="py-3 pr-4 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {account.profileUrl && (
                                                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => window.open(account.profileUrl!, '_blank')} title="View Profile">
                                                                <ExternalLink className="h-3 w-3" />
                                                            </Button>
                                                        )}
                                                        <AlertDialog>
                                                            <AlertDialogTrigger asChild>
                                                                <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" title="Disconnect">
                                                                    <Trash2 className="h-3 w-3" />
                                                                </Button>
                                                            </AlertDialogTrigger>
                                                            <AlertDialogContent>
                                                                <AlertDialogHeader>
                                                                    <AlertDialogTitle>Disconnect Profile?</AlertDialogTitle>
                                                                    <AlertDialogDescription className="space-y-2">
                                                                        <p>Are you sure you want to disconnect <strong>{account.displayName}</strong>?</p>
                                                                        <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/30 rounded-md flex gap-2 text-left">
                                                                            <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                                                                            <p className="text-xs text-blue-800 dark:text-blue-200 font-medium">
                                                                                Your account will be disconnected from our platform, but your LinkedIn account itself remains unaffected.
                                                                            </p>
                                                                        </div>
                                                                        <p className="text-xs text-muted-foreground">You can reconnect it at any time.</p>
                                                                    </AlertDialogDescription>
                                                                </AlertDialogHeader>
                                                                <AlertDialogFooter>
                                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                                    <AlertDialogAction
                                                                        onClick={() => deleteAccountMutation.mutate(account.id)}
                                                                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                                                    >
                                                                        Disconnect Profile
                                                                    </AlertDialogAction>
                                                                </AlertDialogFooter>
                                                            </AlertDialogContent>
                                                        </AlertDialog>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : (
                            <div className="py-16">
                                <EmptyState icon={UserCircle} title="No Own/Partner Accounts" description="Connect your own LinkedIn account or rent a partner account to start Profile and Page campaigns." compact />
                            </div>
                        )}
                    </Card>
                </TabsContent>

                <TabsContent value="accounts" className="m-0 focus-visible:outline-none">
                    <Card className="border shadow-sm bg-background/50 backdrop-blur-sm overflow-hidden border-indigo-100 dark:border-indigo-900/30">
                        {virtualAccounts.length > 0 ? (
                            <div className="relative overflow-x-auto">
                                <Table>
                                    <TableHeader className="bg-indigo-50/10 border-b border-indigo-100 dark:border-indigo-900/30">
                                        <TableRow className="hover:bg-transparent">
                                            <TableHead className="pl-6 text-xs uppercase tracking-wider font-semibold text-indigo-900 dark:text-indigo-300 h-10 w-[250px]">Page-Only Account</TableHead>
                                            <TableHead className="text-xs uppercase tracking-wider font-semibold text-indigo-900 dark:text-indigo-300 h-10 w-[100px]">Status</TableHead>
                                            <TableHead className="text-xs uppercase tracking-wider font-semibold text-indigo-900 dark:text-indigo-300 h-10 w-[120px]">Assigned To</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {virtualAccounts.map(account => (
                                            <TableRow key={account.id} className="text-sm border-b border-indigo-50 dark:border-indigo-900/10 hover:bg-indigo-50/20 transition-colors last:border-0" data-testid={`row-virtual-account-${account.id}`}>
                                                <TableCell className="pl-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="h-9 w-9 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-indigo-700 dark:text-indigo-300 text-xs font-bold ring-2 ring-background">
                                                            {account.displayName?.charAt(0)?.toUpperCase() || '?'}
                                                        </div>
                                                        <div className="flex flex-col">
                                                            <span className="font-semibold text-sm text-foreground">{account.displayName}</span>
                                                            <span className="text-[10px] text-indigo-600/80 dark:text-indigo-400 font-medium uppercase tracking-wider flex items-center gap-1">
                                                                Page-Only Account
                                                            </span>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="py-4">{getStatusBadge(account.status || 'unknown')}</TableCell>
                                                <TableCell className="py-4">
                                                    {(() => {
                                                        // Find ALL campaigns using this page-only account (many-to-one relationship)
                                                        const linkedCampaigns = campaigns?.filter(c => c.virtualAccountId === account.id) || [];
                                                        if (linkedCampaigns.length > 0) {
                                                            return (
                                                                <div className="flex flex-col gap-1">
                                                                    {linkedCampaigns.slice(0, 2).map(campaign => (
                                                                        <div key={campaign.id} className="flex items-center gap-1.5 py-0.5 px-2 rounded-full border border-emerald-200/50 bg-emerald-50/50 dark:bg-emerald-900/30 dark:border-emerald-700/50 w-fit max-w-[200px]">
                                                                            <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                                                                            <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300 truncate">{campaign.name}</span>
                                                                        </div>
                                                                    ))}
                                                                    {linkedCampaigns.length > 2 && (
                                                                        <span className="text-[10px] text-muted-foreground">+{linkedCampaigns.length - 2} more</span>
                                                                    )}
                                                                </div>
                                                            );
                                                        }
                                                        return <span className="text-xs text-muted-foreground italic">Not assigned</span>;
                                                    })()}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : (
                            <div className="py-16">
                                <EmptyState icon={UserPlus} title="No Page-Only Accounts" description="Apply for a Page-Only Account to run ads without using your own account." compact />
                            </div>
                        )}
                    </Card>
                </TabsContent>

                <TabsContent value="requests" className="m-0 focus-visible:outline-none">
                    <Card className="border shadow-sm bg-background/50 backdrop-blur-sm overflow-hidden">
                        {rentedRequests && rentedRequests.length > 0 ? (
                            <Table>
                                <TableHeader className="bg-muted/30 border-b">
                                    <TableRow className="hover:bg-transparent">
                                        <TableHead className="pl-6 h-10 text-xs uppercase tracking-wider font-semibold">Campaign / Context</TableHead>
                                        <TableHead className="h-10 text-xs uppercase tracking-wider font-semibold">Status</TableHead>
                                        <TableHead className="h-10 text-xs uppercase tracking-wider font-semibold">Submitted On</TableHead>
                                        <TableHead className="pr-6 text-right h-10 text-xs uppercase tracking-wider font-semibold">Notes</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rentedRequests.map(request => (
                                        <TableRow key={request.id} className="text-sm border-b border-border/40 last:border-0 hover:bg-muted/10" data-testid={`row-request-${request.id}`}>
                                            <TableCell className="pl-6 py-4 font-medium text-xs">
                                                {campaigns?.find(c => c.id === request.campaignId)?.name || "General Application"}
                                            </TableCell>
                                            <TableCell className="py-4">{getStatusBadge(request.status)}</TableCell>
                                            <TableCell className="py-4 text-xs text-muted-foreground font-mono">
                                                {new Date(request.createdAt).toLocaleDateString()}
                                            </TableCell>
                                            <TableCell className="pr-6 text-right py-4 max-w-[200px] truncate text-xs text-muted-foreground">
                                                {request.notes || '-'}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <div className="py-16">
                                <EmptyState icon={Clock} title="No Pending Requests" description="Your Page-Only Account applications will appear here." compact />
                            </div>
                        )}
                    </Card>
                </TabsContent>
            </Tabs>
            <Dialog open={showAccountSetupModal} onOpenChange={(open) => !open && closeAccountSetupModal()}>
                <DialogContent className="max-w-lg p-0 max-h-[90vh] overflow-hidden flex flex-col">
                    <DialogHeader className="p-6 pb-4 border-b bg-muted/30 shrink-0">
                        <DialogTitle className="text-lg font-semibold flex items-center gap-2">
                            <ShieldCheck className="h-5 w-5 text-primary" />
                            Setup Page Admin
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Connect <strong>{selectedAccountForSetup?.displayName}</strong> to a company page for organization reactions.
                        </DialogDescription>
                        <div className="flex items-center gap-2 pt-3">
                            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${accountSetupStep === 'select' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>1. Select</span>
                            </div>
                            <ArrowRight className="h-3 w-3 text-muted-foreground" />
                            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${accountSetupStep === 'follow' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                                <Heart className="h-3.5 w-3.5" />
                                <span>2. Follow</span>
                            </div>
                            <ArrowRight className="h-3 w-3 text-muted-foreground" />
                            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${accountSetupStep === 'confirm' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>3. Confirm</span>
                            </div>
                        </div>
                    </DialogHeader>

                    <div className="p-6 space-y-4 overflow-y-auto flex-1">
                        {accountSetupStep === 'select' && (
                            <>
                                <div className="space-y-3">
                                    <Alert className="bg-blue-50 border-blue-200">
                                        <Info className="h-4 w-4 text-blue-600" />
                                        <AlertDescription className="text-xs text-blue-800">
                                            <strong>One account, multiple pages:</strong> You can set up this page-only account to react on as many company pages as you need. Adding a new page won't affect existing ones.
                                        </AlertDescription>
                                    </Alert>

                                    {(() => {
                                        const existingPages = selectedAccountForSetup ? (accountPagesMap[selectedAccountForSetup.id] || []).filter(p => p.adminVerified && p.page) : [];
                                        if (existingPages.length > 0) {
                                            return (
                                                <div className="p-3 rounded-lg border bg-muted/30">
                                                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Currently configured pages:</p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {existingPages.map(link => (
                                                            <Badge
                                                                key={link.id}
                                                                variant="outline"
                                                                className="text-[10px] bg-emerald-50/50 border-emerald-200/50 text-emerald-700"
                                                            >
                                                                <CheckCircle2 className="h-2.5 w-2.5 mr-1" />
                                                                {link.page?.pageName}
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                </div>
                                            );
                                        }
                                        return null;
                                    })()}

                                    <div>
                                        <label className="text-xs font-semibold text-foreground block mb-1.5">Select Company Page</label>
                                        <Select
                                            value={accountSetupPageId || ""}
                                            onValueChange={(value) => setAccountSetupPageId(value)}
                                        >
                                            <SelectTrigger className="h-10 text-sm" data-testid="select-page">
                                                <SelectValue placeholder="Choose a company page to add" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {pages?.map(page => (
                                                    <SelectItem key={page.id} value={page.id} className="text-sm">
                                                        <div className="flex items-center gap-2">
                                                            <div className="h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                                                                {page.pageName?.charAt(0) || '?'}
                                                            </div>
                                                            <span>{page.pageName}</span>
                                                        </div>
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <DialogFooter className="gap-2 pt-2">
                                    <Button type="button" variant="outline" size="sm" onClick={closeAccountSetupModal}>Cancel</Button>
                                    <Button
                                        size="sm"
                                        disabled={!accountSetupPageId}
                                        onClick={handleNextStep}
                                        data-testid="button-next-step-1"
                                    >
                                        Continue
                                        <ArrowRight className="h-4 w-4 ml-1.5" />
                                    </Button>
                                </DialogFooter>
                            </>
                        )}

                        {accountSetupStep === 'follow' && (
                            <>
                                <div className="space-y-4">
                                    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border">
                                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold text-primary shrink-0">
                                            {selectedAccountForSetup?.displayName?.charAt(0) || '?'}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium truncate">{selectedAccountForSetup?.displayName}</p>
                                            <p className="text-xs text-muted-foreground">will follow {pages?.find(p => p.id === accountSetupPageId)?.pageName}</p>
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
                                                disabled={setupAccountPageMutation.isPending}
                                                data-testid="button-follow-page"
                                            >
                                                {setupAccountPageMutation.isPending ? (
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
                                    <Button type="button" variant="outline" size="sm" onClick={() => setAccountSetupStep('select')}>Back</Button>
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

                        {accountSetupStep === 'confirm' && (
                            <>
                                <div className="space-y-4">
                                    <Alert className="bg-blue-50 border-blue-200">
                                        <Info className="h-4 w-4 text-blue-600" />
                                        <AlertDescription className="text-xs text-blue-800 space-y-2">
                                            <p><strong>Final step: Add admin access on LinkedIn</strong></p>
                                            <p>Open your company page settings on LinkedIn and add <strong>{selectedAccountForSetup?.displayName}</strong> as a page administrator.</p>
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
                                                {selectedAccountForSetup?.displayName?.charAt(0) || '?'}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium truncate">{selectedAccountForSetup?.displayName}</p>
                                            </div>
                                            <Button
                                                size="icon"
                                                variant="ghost"
                                                className="h-8 w-8 shrink-0"
                                                onClick={() => copyToClipboard(selectedAccountForSetup?.displayName || '')}
                                                title="Copy name"
                                            >
                                                <Copy className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>

                                    {selectedAccountForSetup?.profileUrl && (
                                        <Button
                                            variant="outline"
                                            className="w-full h-9 text-xs"
                                            onClick={() => window.open(selectedAccountForSetup.profileUrl!, '_blank')}
                                            data-testid="button-open-linkedin-profile"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5 mr-2" />
                                            Open Profile on LinkedIn
                                        </Button>
                                    )}

                                    <div className="flex items-start gap-3 p-3 rounded-lg border bg-muted/30 mt-2">
                                        <Checkbox
                                            id="admin-confirmed"
                                            checked={adminConfirmed}
                                            onCheckedChange={(checked) => setAdminConfirmed(checked === true)}
                                            className="mt-0.5"
                                            data-testid="checkbox-admin-confirmed"
                                        />
                                        <label htmlFor="admin-confirmed" className="text-xs text-foreground cursor-pointer leading-relaxed">
                                            I confirm that I have added <strong>{selectedAccountForSetup?.displayName}</strong> as an administrator on my LinkedIn company page settings.
                                        </label>
                                    </div>
                                </div>

                                <DialogFooter className="gap-2 pt-2">
                                    <Button type="button" variant="outline" size="sm" onClick={() => setAccountSetupStep('follow')}>Back</Button>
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
                                            "Confirm Admin Access"
                                        )}
                                    </Button>
                                </DialogFooter>
                            </>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
            <Dialog open={showRentedRequestModal} onOpenChange={setShowRentedRequestModal}>
                <DialogContent className="max-w-md p-6 max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-semibold">Apply for Page-Only Account</DialogTitle>
                        <DialogDescription className="text-xs">Apply for a Page-Only Account to manage your company page ads.</DialogDescription>
                    </DialogHeader>
                    <Form {...rentedRequestForm}>
                        <form onSubmit={rentedRequestForm.handleSubmit(data => {
                            if (!canRequestRented) {
                                setPricingModalFeature({
                                    name: "Page-Only Accounts",
                                    description: !agg?.canRequestRentedAccounts
                                        ? "Virtual accounts are available exclusively for Secure Page-Only Ads subscribers. Upgrade to access managed accounts."
                                        : "Upgrade to a paid plan to request managed page-only accounts for your campaigns."
                                });
                                setShowPricingModal(true);
                                return;
                            }
                            rentedRequestMutation.mutate(data);
                        })} className="space-y-4 pt-2">
                            <FormField name="feedId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Post Feed *</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || ""}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-feed">
                                                <SelectValue placeholder="Select a post feed" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {feeds?.map(feed => (
                                                <SelectItem key={feed.id} value={feed.id} className="text-xs">{feed.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10px] text-muted-foreground">Which posts should this page-only account target?</p>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField name="filterId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Advanced Filter (Optional)</FormLabel>
                                    <Select onValueChange={(value) => field.onChange(value || null)} value={field.value || undefined}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-filter">
                                                <SelectValue placeholder="No filter (react to all authors)" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {filterTemplates?.map(template => (
                                                <SelectItem key={template.id} value={template.id} className="text-xs">{template.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10px] text-muted-foreground">Filter which posts to react to based on author profile.</p>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField name="linkedinPageId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Company Page *</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || ""}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-linkedin-page">
                                                <SelectValue placeholder="Select a company page" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {pages?.map(page => (
                                                <SelectItem key={page.id} value={page.id} className="text-xs">{page.pageName}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10px] text-muted-foreground">Which page should react on behalf of?</p>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField name="campaignId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Associated Campaign (Optional)</FormLabel>
                                    <Select onValueChange={(value) => field.onChange(value || null)} value={field.value || undefined}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-campaign">
                                                <SelectValue placeholder="Select a campaign (optional)" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {organizationCampaigns.length > 0 ? (
                                                organizationCampaigns.map(c => (
                                                    <SelectItem key={c.id} value={c.id} className="text-xs">{c.name}</SelectItem>
                                                ))
                                            ) : (
                                                <div className="px-2 py-1.5 text-xs text-muted-foreground">No campaigns available</div>
                                            )}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10px] text-muted-foreground">Link this request to an existing campaign.</p>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField name="notes" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Notes (Optional)</FormLabel>
                                    <FormControl>
                                        <Textarea {...field} placeholder="Any additional details..." className="text-sm resize-none h-20" data-testid="input-notes" />
                                    </FormControl>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <DialogFooter className="gap-2">
                                <Button type="button" variant="outline" size="sm" onClick={() => setShowRentedRequestModal(false)}>Cancel</Button>
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={rentedRequestMutation.isPending}
                                    data-testid="button-submit-request"
                                    onClick={(e) => {
                                        // Proactive check before mutation - use server-calculated flag
                                        if (!canRequestRentedAccount) {
                                            e.preventDefault();
                                            setPricingModalFeature({
                                                name: "Account Slots",
                                                description: "You've reached your account limit. Upgrade your plan to request more managed accounts."
                                            });
                                            setShowPricingModal(true);
                                        }
                                    }}
                                >
                                    {rentedRequestMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : "Submit Request"}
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
        </div>
    );
}
