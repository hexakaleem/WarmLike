import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertRentedAccountRequestSchema, type OwnedLinkedinAccount, type Campaign, type LinkedinPage, type VirtualAccountPool, type Feed, type Filter } from "@shared/schema";
import { z } from "zod";
import {
    Trash2, Loader2, Plus, CheckCircle2, AlertCircle, ExternalLink, Building2, UserPlus, Shield, Search,
    ArrowRight, UserCheck, Heart, ShieldCheck, Info, Copy, HelpCircle, Square, CheckSquare, Lock, Cpu
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getPageStatus, getPageStatusBadgeClasses, getPageStatusLabel } from "@/lib/campaign-status";

type ExtendedOwnedLinkedinAccount = OwnedLinkedinAccount & {
    setupStatus?: string | null;
    targetCompanyPageUrl?: string | null;
    targetPageUrn?: string | null;
    headline?: string | null;
};

type ExtendedLinkedinPage = LinkedinPage & {
    isVerified?: boolean;
};

const rentedAccountFormSchema = insertRentedAccountRequestSchema
    .omit({ userId: true })
    .extend({
        campaignId: z.string().optional().nullable(),
        feedId: z.string().min(1, "Please select a post feed"),
        filterId: z.string().optional().nullable(),
        linkedinPageId: z.string().min(1, "Please select a company page"),
    });

const addPageSchema = z.object({
    pageUrl: z.string().url("Must be a valid LinkedIn company page URL"),
    pageName: z.string().min(1, "Page name is required"),
    pageUrn: z.string().min(1, "Page URN is required").refine(
        (urn) => urn.startsWith("urn:li:"),
        "Invalid organization URN format"
    ),
});

type SetupStep = 'select' | 'follow' | 'confirm';

export default function PagesManagement() {
    const { toast } = useToast();
    const { entitlements, subscription, isActive } = useSubscription();
    const [, setLocation] = useLocation();

    const [showAddPageModal, setShowAddPageModal] = useState(false);
    const [showPageSetupModal, setShowPageSetupModal] = useState(false);
    const [showRentedRequestModal, setShowRentedRequestModal] = useState(false);
    const [isConnecting, setIsConnecting] = useState(false);
    const [selectedPageForSetup, setSelectedPageForSetup] = useState<ExtendedLinkedinPage | null>(null);
    const [pageToDelete, setPageToDelete] = useState<ExtendedLinkedinPage | null>(null);

    const [setupStep, setSetupStep] = useState<SetupStep>('select');
    const [selectedAccountId, setSelectedAccountId] = useState<string>("");
    const [followCompleted, setFollowCompleted] = useState(false);
    const [adminConfirmed, setAdminConfirmed] = useState(false);

    const { data: accounts, isLoading: accountsLoading } = useQuery<ExtendedOwnedLinkedinAccount[]>({
        queryKey: ["/api/linkedin-accounts"],
    });

    // Fetch page-only accounts from the pool assigned to this user
    const { data: virtualAccounts = [] } = useQuery<VirtualAccountPool[]>({
        queryKey: ["/api/virtual-accounts/assigned"],
    });

    const { data: feeds } = useQuery<Feed[]>({
        queryKey: ["/api/feeds"],
    });

    const { data: filterTemplates } = useQuery<Filter[]>({
        queryKey: ["/api/filters"],
    });

    const { data: pages, isLoading: pagesLoading } = useQuery<ExtendedLinkedinPage[]>({
        queryKey: ["/api/linkedin-pages"],
    });

    const { data: campaigns } = useQuery<Campaign[]>({
        queryKey: ["/api/campaigns"],
    });

    // Fetch admin links for all pages
    const pageIds = pages?.map(p => p.id) || [];
    const { data: adminLinksMap } = useQuery<Record<string, Array<{ id: string; linkedinAccountId: string | null; virtualAccountId: string | null; isVirtual: boolean; adminVerified: boolean }>>>({
        queryKey: ["/api/linkedin-pages/admin-links", pageIds.join(',')],
        enabled: pageIds.length > 0,
        queryFn: async () => {
            const allLinks: Record<string, Array<any>> = {};
            for (const pageId of pageIds) {
                try {
                    const res = await fetch(`/api/linkedin-pages/${pageId}/admin-links`, { credentials: 'include' });
                    if (res.ok) {
                        const links = await res.json();
                        allLinks[pageId] = links.filter((l: any) => l.adminVerified);
                    }
                } catch (e) {
                    // Ignore errors for individual pages
                }
            }
            return allLinks;
        },
    });

    const addPageForm = useForm<z.infer<typeof addPageSchema>>({
        resolver: zodResolver(addPageSchema),
        defaultValues: { pageUrl: "", pageName: "", pageUrn: "" },
    });

    const rentedRequestForm = useForm<z.infer<typeof rentedAccountFormSchema>>({
        resolver: zodResolver(rentedAccountFormSchema),
        defaultValues: { campaignId: "", notes: "", feedId: "", filterId: "", linkedinPageId: "" },
    });

    const submitRentedRequestMutation = useMutation({
        mutationFn: async (data: z.infer<typeof rentedAccountFormSchema>) => {
            const res = await apiRequest("POST", "/api/rented-account-requests", data);
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/rented-account-requests"] });
            toast({ title: "Request Submitted", description: "Your page-only account request has been submitted for review." });
            setShowRentedRequestModal(false);
            rentedRequestForm.reset();
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Request failed", description: error.message });
        },
    });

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

    const deletePageMutation = useMutation({
        mutationFn: (id: string) => apiRequest("DELETE", `/api/linkedin-pages/${id}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
            toast({ title: "Page removed" });
            setPageToDelete(null);
        }
    });

    const lookupPageMutation = useMutation({
        mutationFn: async (url: string) => {
            const res = await apiRequest("POST", "/api/linkedin-pages/lookup", { companyUrl: url });
            return res.json();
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

    const forceFollowMutation = useMutation({
        mutationFn: async ({ pageId, accountId }: { pageId: string; accountId: string }) => {
            const res = await apiRequest("POST", `/api/linkedin-pages/${pageId}/force-follow`, { accountId });
            return res.json();
        },
        onSuccess: () => {
            setFollowCompleted(true);
            toast({ title: "Page followed successfully", description: "The account is now following your company page." });
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Failed to follow page", description: error.message });
        }
    });

    const verifyAdminMutation = useMutation({
        mutationFn: async ({ pageId, accountId }: { pageId: string; accountId: string }) => {
            const account = accounts?.find(a => a.id === accountId);
            const payload = account?.accountType === 'rented'
                ? { virtualAccountId: accountId }
                : { accountId };

            const res = await apiRequest("POST", `/api/linkedin-pages/${pageId}/verify-admin`, payload);
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
            queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages/admin-links"] });
            toast({ title: "Admin access verified", description: "Your page is now fully set up and ready to use." });
            closeSetupModal();
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Verification failed", description: error.message });
        }
    });

    const openPageSetupModal = (page: ExtendedLinkedinPage) => {
        setSelectedPageForSetup(page);
        setShowPageSetupModal(true);
        setSetupStep('select');
        setSelectedAccountId("");
        setFollowCompleted(false);
    };

    const closeSetupModal = () => {
        setShowPageSetupModal(false);
        setSelectedPageForSetup(null);
        setSetupStep('select');
        setSelectedAccountId("");
        setFollowCompleted(false);
        setAdminConfirmed(false);
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        toast({ title: "Copied to clipboard" });
    };

    const handleNextStep = () => {
        if (setupStep === 'select') {
            if (!selectedAccountId) {
                toast({ variant: "destructive", title: "Please select an account", description: "You must select a LinkedIn account to continue." });
                return;
            }
            setSetupStep('follow');
        } else if (setupStep === 'follow') {
            if (!followCompleted) {
                toast({ variant: "destructive", title: "Follow required", description: "Please follow the company page before continuing." });
                return;
            }
            setSetupStep('confirm');
        }
    };

    const handleFollowPage = () => {
        if (selectedPageForSetup && selectedAccountId) {
            forceFollowMutation.mutate({ pageId: selectedPageForSetup.id, accountId: selectedAccountId });
        }
    };

    const handleConfirmAdmin = () => {
        if (selectedPageForSetup && selectedAccountId) {
            verifyAdminMutation.mutate({ pageId: selectedPageForSetup.id, accountId: selectedAccountId });
        }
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

    const agg = subscription?.aggregatedEntitlements;
    const isAccountLimitReached = agg?.hasReachedAccountLimit || false;
    const canConnectOwned = isActive && agg?.canConnectOwnAccounts && !isAccountLimitReached;

    const selectedAccount = accounts?.find(a => a.id === selectedAccountId);
    const verifiedPages = pages?.filter(p => p.isVerified).length || 0;
    const totalFollowers = pages?.reduce((sum, p) => sum + (p.followersCount || 0), 0) || 0;
    const totalVisitors = pages?.reduce((sum, p) => sum + (p.visitorsCount || 0), 0) || 0;

    const isLoading = accountsLoading || pagesLoading;

    if (isLoading) {
        return (
            <div className="p-4 lg:p-6 space-y-4">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-24 w-full" />
            </div>
        );
    }

    return (
        <div className="p-4 lg:p-6 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-indigo-500/10">
                                <Building2 className="h-4 w-4 text-indigo-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Pages</p>
                                <p className="text-lg font-bold">{pages?.length || 0}</p>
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
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Verified</p>
                                <p className="text-lg font-bold">{verifiedPages}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-amber-500/10">
                                <AlertCircle className="h-4 w-4 text-amber-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Pending</p>
                                <p className="text-lg font-bold">{(pages?.length || 0) - verifiedPages}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-blue-500/10">
                                <UserPlus className="h-4 w-4 text-blue-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Followers</p>
                                <p className="text-lg font-bold">{totalFollowers.toLocaleString()}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-purple-500/10">
                                <Heart className="h-4 w-4 text-purple-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Visitors</p>
                                <p className="text-lg font-bold">{totalVisitors.toLocaleString()}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <Building2 className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Pages</h2>
                </div>
                <div className="flex items-center gap-2">
                    <Button size="sm" onClick={() => setShowAddPageModal(true)} className="text-xs h-8" data-testid="button-add-page">
                        <Plus className="h-3.5 w-3.5 mr-1.5" />
                        Add Company Page
                    </Button>
                    <Button
                        size="sm"
                        onClick={() => setLocation("/virtual-accounts")}
                        className="text-xs h-8"
                        data-testid="button-page-ads-assets"
                    >
                        <Cpu className="h-3.5 w-3.5 mr-1.5" />
                        Page Ads assets
                    </Button>
                </div>
            </div>
            <Card className="border shadow-sm">
                <CardContent className="p-0">
                    {pages && pages.length > 0 ? (
                        <div className="relative overflow-x-auto">
                            <Table>
                                <TableHeader className="bg-muted/30 border-b">
                                    <TableRow className="hover:bg-transparent">
                                        <TableHead className="w-[250px] text-xs uppercase tracking-wider font-semibold pl-6 h-10">Company Page</TableHead>
                                        <TableHead className="w-[120px] text-xs uppercase tracking-wider font-semibold h-10">Status</TableHead>
                                        <TableHead className="w-[100px] text-xs uppercase tracking-wider font-semibold h-10">Followers</TableHead>
                                        <TableHead className="w-[100px] text-xs uppercase tracking-wider font-semibold h-10">Visitors</TableHead>
                                        <TableHead className="text-xs uppercase tracking-wider font-semibold h-10">Admin Account</TableHead>
                                        <TableHead className="w-[100px] text-right text-xs uppercase tracking-wider font-semibold pr-6 h-10">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {pages.map(page => (
                                        <TableRow key={page.id} className="text-sm group hover:bg-muted/30 transition-colors border-b border-border/40 last:border-0" data-testid={`row-page-${page.id}`}>
                                            <TableCell className="pl-6 py-3">
                                                <div className="flex flex-col gap-0.5">
                                                    <span className="font-semibold text-sm text-foreground">{page.pageName}</span>
                                                    <span className="text-[11px] text-muted-foreground truncate max-w-[280px] font-mono opacity-80">{page.pageUrl}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="py-3">
                                                {(() => {
                                                    const pageStatus = getPageStatus(page);
                                                    return pageStatus === 'verified' ? (
                                                        <Badge
                                                            variant="default"
                                                            className={`text-[10px] px-2 h-5 font-medium border ${getPageStatusBadgeClasses(pageStatus)} shadow-none`}
                                                        >
                                                            <CheckCircle2 className="h-3 w-3 mr-1.5" />{getPageStatusLabel(pageStatus)}
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant="outline"
                                                            className={`${getPageStatusBadgeClasses(pageStatus)} text-[10px] h-5 px-1.5 font-medium cursor-pointer hover:bg-amber-100/50 transition-colors`}
                                                            onClick={() => openPageSetupModal(page)}
                                                        >
                                                            <AlertCircle className="h-3 w-3 mr-1.5" />{getPageStatusLabel(pageStatus)}
                                                        </Badge>
                                                    );
                                                })()}
                                            </TableCell>
                                            <TableCell className="py-3">
                                                <span className="text-sm font-medium">
                                                    {(page.followersCount || 0).toLocaleString()}
                                                </span>
                                            </TableCell>
                                            <TableCell className="py-3">
                                                <span className="text-sm font-medium">
                                                    {(page.visitorsCount || 0).toLocaleString()}
                                                </span>
                                            </TableCell>
                                            <TableCell className="py-3">
                                                {(() => {
                                                    const pageAdminLinks = adminLinksMap?.[page.id] || [];
                                                    if (pageAdminLinks.length === 0) {
                                                        return <span className="text-[10px] text-muted-foreground">No admin assigned</span>;
                                                    }
                                                    return (
                                                        <div className="flex flex-wrap gap-1">
                                                            {pageAdminLinks.slice(0, 3).map((link) => {
                                                                const adminAccount = link.isVirtual
                                                                    ? virtualAccounts?.find(a => a.id === link.virtualAccountId)
                                                                    : accounts?.find(a => a.id === link.linkedinAccountId);
                                                                const displayName = adminAccount?.displayName || 'Unknown';
                                                                return (
                                                                    <div key={link.id} className="flex items-center gap-1 text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">
                                                                        <div className="h-4 w-4 rounded-full bg-indigo-200 text-[8px] flex items-center justify-center font-bold text-indigo-800">
                                                                            {displayName.charAt(0)}
                                                                        </div>
                                                                        <span className="font-medium truncate max-w-[100px] text-[10px]">{displayName}</span>
                                                                        {link.isVirtual && <Badge variant="secondary" className="text-[8px] h-3 px-1">V</Badge>}
                                                                    </div>
                                                                );
                                                            })}
                                                            {pageAdminLinks.length > 3 && (
                                                                <span className="text-[10px] text-muted-foreground self-center">+{pageAdminLinks.length - 3} more</span>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </TableCell>
                                            <TableCell className="pr-6 text-right py-3">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-8 text-xs font-medium"
                                                        onClick={() => openPageSetupModal(page)}
                                                        data-testid={page.isVerified ? `button-add-admin-${page.id}` : `button-setup-page-${page.id}`}
                                                    >
                                                        {page.isVerified ? 'Add Admin' : 'Setup'}
                                                    </Button>
                                                    {page.pageUrl && (
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                            onClick={() => window.open(page.pageUrl!, '_blank')}
                                                            title="Open on LinkedIn"
                                                            data-testid={`button-open-page-${page.id}`}
                                                        >
                                                            <ExternalLink className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100"
                                                        onClick={() => setPageToDelete(page)}
                                                        data-testid={`button-delete-page-${page.id}`}
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    ) : (
                        <div className="py-16">
                            <EmptyState 
                                icon={Building2} 
                                title="No Pages Added" 
                                description="Add your dedicated LinkedIn company page to start configuring Page campaigns." 
                                compact 
                                action={{
                                    label: "Add Your First Page",
                                    onClick: () => setShowAddPageModal(true),
                                    variant: "default",
                                    className: "bg-emerald-600 hover:bg-emerald-700 border-emerald-700 text-white",
                                    icon: Plus
                                }}
                            />
                        </div>
                    )}
                </CardContent>
            </Card>
            <Dialog open={showAddPageModal} onOpenChange={setShowAddPageModal}>
                <DialogContent className="max-w-md p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-semibold">Add Company Page</DialogTitle>
                        <DialogDescription className="text-xs">
                            Enter the details of the LinkedIn Company Page you want to manage.
                        </DialogDescription>
                    </DialogHeader>
                    <Form {...addPageForm}>
                        <form onSubmit={addPageForm.handleSubmit(data => addPageMutation.mutate(data))} className="space-y-4 pt-2">
                            <FormField name="pageName" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Page Name</FormLabel>
                                    <FormControl><Input {...field} placeholder="e.g. Acme Inc." className="h-9 text-sm" data-testid="input-page-name" /></FormControl>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField name="pageUrl" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Page URL</FormLabel>
                                    <div className="flex gap-2">
                                        <FormControl><Input {...field} placeholder="https://linkedin.com/company/..." className="h-9 text-sm flex-1" data-testid="input-page-url" /></FormControl>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-9 shrink-0"
                                            onClick={() => lookupPageMutation.mutate(addPageForm.getValues("pageUrl"))}
                                            disabled={lookupPageMutation.isPending}
                                            data-testid="button-lookup-page"
                                        >
                                            {lookupPageMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                                        </Button>
                                    </div>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField name="pageUrn" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Page URN</FormLabel>
                                    <FormControl><Input {...field} placeholder="urn:li:organization:..." className="h-9 text-sm font-mono" data-testid="input-page-urn" /></FormControl>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <DialogFooter className="gap-2">
                                <Button type="button" variant="outline" size="sm" onClick={() => setShowAddPageModal(false)}>Cancel</Button>
                                <Button type="submit" size="sm" disabled={addPageMutation.isPending} data-testid="button-submit-add-page">
                                    {addPageMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : "Add Page"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>
            <Dialog open={showPageSetupModal} onOpenChange={(open) => !open && closeSetupModal()}>
                <DialogContent className="max-w-lg p-0 overflow-hidden">
                    <DialogHeader className="p-6 pb-4 border-b bg-muted/30">
                        <DialogTitle className="text-lg font-semibold flex items-center gap-2">
                            <ShieldCheck className="h-5 w-5 text-primary" />
                            Setup Page Admin
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Connect <strong>{selectedPageForSetup?.pageName}</strong> to an account for organization reactions.
                        </DialogDescription>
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
                    </DialogHeader>

                    <div className="p-6 space-y-4">
                        {setupStep === 'select' && (
                            <>
                                <div className="space-y-3">
                                    <div>
                                        <label className="text-xs font-semibold text-foreground block mb-1.5">Select LinkedIn Account</label>
                                        <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                                            <SelectTrigger className="h-10 text-sm" data-testid="select-admin-account">
                                                <SelectValue placeholder="Choose an account to manage this page" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {accounts?.filter(a => a.status === 'active' || a.status === 'connected').map(account => (
                                                    <SelectItem key={account.id} value={account.id} className="text-sm">
                                                        <div className="flex items-center gap-2">
                                                            <div className="h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                                                                {account.displayName?.charAt(0) || '?'}
                                                            </div>
                                                            <span>{account.displayName}</span>
                                                            <Badge variant="outline" className="text-[9px] h-4 ml-1">{account.accountType}</Badge>
                                                        </div>
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <Alert className="bg-blue-50 border-blue-200">
                                        <Info className="h-4 w-4 text-blue-600" />
                                        <AlertDescription className="text-xs text-blue-800">
                                            <strong>Why select an account?</strong> This account will be used to verify you have admin access to the company page. Choose an account that is already a page administrator on LinkedIn.
                                        </AlertDescription>
                                    </Alert>
                                </div>

                                <DialogFooter className="gap-2 pt-2">
                                    <Button type="button" variant="outline" size="sm" onClick={closeSetupModal}>Cancel</Button>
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
                                            <p className="text-xs text-muted-foreground">will follow {selectedPageForSetup?.pageName}</p>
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

                                    {selectedPageForSetup?.pageUrl && (
                                        <Button
                                            variant="outline"
                                            className="w-full h-9 text-xs"
                                            onClick={() => window.open(selectedPageForSetup.pageUrl!, '_blank')}
                                            data-testid="button-open-linkedin-page"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5 mr-2" />
                                            Open Company Page on LinkedIn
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
            <AlertDialog open={!!pageToDelete} onOpenChange={(open) => !open && setPageToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remove Company Page</AlertDialogTitle>
                        <AlertDialogDescription className="text-xs space-y-2">
                            <p>Are you sure you want to remove <strong>{pageToDelete?.pageName}</strong>?</p>
                            <ul className="list-disc pl-4 space-y-1 text-amber-600">
                                <li>Campaigns using this page will lose their page association.</li>
                                <li>You will need to re-add and verify the page to use it again.</li>
                            </ul>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => pageToDelete && deletePageMutation.mutate(pageToDelete.id)}
                        >
                            {deletePageMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : "Remove Page"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Dialog open={showRentedRequestModal} onOpenChange={setShowRentedRequestModal}>
                <DialogContent className="max-w-md p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-semibold flex items-center gap-2">
                            <UserPlus className="h-5 w-5 text-primary" />
                            Request Page-Only Account
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Submit a request for a managed page-only account to run campaigns without using your own LinkedIn profile.
                        </DialogDescription>
                    </DialogHeader>
                    <Form {...rentedRequestForm}>
                        <form onSubmit={rentedRequestForm.handleSubmit(data => submitRentedRequestMutation.mutate(data))} className="space-y-4 pt-2">
                            <FormField control={rentedRequestForm.control} name="linkedinPageId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Company Page</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || ""}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-page">
                                                <SelectValue placeholder="Select a company page" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {pages?.map(page => (
                                                <SelectItem key={page.id} value={page.id}>{page.pageName}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField control={rentedRequestForm.control} name="feedId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Post Feed</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || ""}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-feed">
                                                <SelectValue placeholder="Select a post feed" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            {feeds?.map(feed => (
                                                <SelectItem key={feed.id} value={feed.id}>{feed.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField control={rentedRequestForm.control} name="filterId" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Filter (Optional)</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || ""}>
                                        <FormControl>
                                            <SelectTrigger className="h-9 text-sm" data-testid="select-filter">
                                                <SelectValue placeholder="No filter" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="">No filter</SelectItem>
                                            {filterTemplates?.map(template => (
                                                <SelectItem key={template.id} value={template.id}>{template.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <FormField control={rentedRequestForm.control} name="notes" render={({ field }) => (
                                <FormItem className="space-y-1">
                                    <FormLabel className="text-xs font-semibold">Additional Notes (Optional)</FormLabel>
                                    <FormControl>
                                        <Textarea
                                            {...field}
                                            value={field.value || ""}
                                            placeholder="Any additional context or requirements..."
                                            className="resize-none text-sm min-h-[80px]"
                                            data-testid="textarea-notes"
                                        />
                                    </FormControl>
                                    <FormMessage className="text-[10px]" />
                                </FormItem>
                            )} />
                            <DialogFooter className="gap-2">
                                <Button type="button" variant="outline" size="sm" onClick={() => setShowRentedRequestModal(false)}>Cancel</Button>
                                <Button type="submit" size="sm" disabled={submitRentedRequestMutation.isPending} data-testid="button-submit-request">
                                    {submitRentedRequestMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : "Submit Request"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
