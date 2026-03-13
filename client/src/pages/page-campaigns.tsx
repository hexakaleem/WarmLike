import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { insertCampaignSchema, type Campaign, type OwnedLinkedinAccount, type LinkedinPage, type Filter, type VirtualAccountPool, type PageAdminLink } from "@shared/schema";
import { Plus, Trash2, Edit, AlertTriangle, TrendingUp, BarChart3, Sparkles, UserPlus, Zap, Target, CheckCircle2, Clock, Play, Pause, Settings, XCircle, FileEdit, Building2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { UpgradeGate } from "@/components/upgrade-gate";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { Link } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { ReactionIcon } from "@/components/linkedin-reaction-icons";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CampaignWizard, type CampaignWizardValues } from "@/components/campaign-wizard";
import { CampaignSetupModal } from "@/components/campaign-setup-modal";
import { PricingModal } from "@/components/pricing-modal";
import { getStatusBadgeVariant, getStatusLabel, getCampaignProgress as getCampaignProgressUtil, type CampaignProgressInfo } from "@/lib/campaign-status";
import { z } from "zod";

const campaignFormSchema = insertCampaignSchema.omit({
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
    accountSource: z.enum(["owned", "virtual_rented"]).default("owned"),
    reactActorType: z.enum(["profile", "organization"]).default("organization"),
    reactAsPageId: z.string().nullable().optional(),
    reactAsActorUrn: z.string().nullable().optional().transform(val => !val || val === "" ? null : val),
    ownedLinkedinAccountId: z.string().nullable().optional(),
});

type CampaignFormValues = z.infer<typeof campaignFormSchema>;
type CampaignWithCount = Campaign & { reactionCount: number; pendingChanges?: any };

export default function PageCampaigns() {
    const { toast } = useToast();
    const [showWizard, setShowWizard] = useState(false);
    const [wizardMode, setWizardMode] = useState<"create" | "edit">("create");
    const [wizardInitialData, setWizardInitialData] = useState<Partial<CampaignWizardValues> | undefined>(undefined);
    const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
    const [setupModalCampaign, setSetupModalCampaign] = useState<Campaign | null>(null);
    const [showPricingModal, setShowPricingModal] = useState(false);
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

    const { data: feeds } = useQuery<any[]>({
        queryKey: ["/api/feeds"],
    });

    const { data: allPageAdminLinks } = useQuery<PageAdminLink[]>({
        queryKey: ["/api/page-admin-links"],
    });

    // Fetch virtual accounts assigned to the user
    const { data: virtualAccounts } = useQuery<VirtualAccountPool[]>({
        queryKey: ["/api/virtual-accounts/assigned"],
    });

    const filteredCampaigns = campaigns?.filter(c => c.reactActorType === 'organization') || [];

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

    const createMutation = useMutation({
        mutationFn: (data: CampaignWizardValues) =>
            apiRequest("POST", "/api/campaigns", data).then(res => res.json()),
        onSuccess: (response: any) => {
            queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
            toast({ title: "Campaign created successfully" });
            setShowWizard(false);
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
        mutationFn: ({ id, data }: { id: string; data: Partial<CampaignWizardValues> }) =>
            apiRequest("PATCH", `/api/campaigns/${id}`, data).then(res => res.json()),
        onSuccess: (response: any) => {
            queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
            if (response?.status === 202 || response?.message?.includes("submitted for review")) {
                toast({
                    title: "Changes submitted for review",
                    description: "Your changes will be applied after admin approval.",
                });
            } else {
                toast({ title: "Campaign updated successfully" });
            }
            setShowWizard(false);
            setEditingCampaignId(null);
        },
        onError: (error: any) => {
            toast({
                variant: "destructive",
                title: "Failed to update campaign",
                description: error.message,
            });
        },
    });

    const startCreating = () => {
        setWizardMode("create");
        setWizardInitialData({
            reactActorType: "organization",
            businessGoal: "company",
            accountSource: "virtual_rented",
        });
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
            filterId: campaign.filterId,
            status: campaign.status,
            accountSource: (campaign.accountSource as "owned" | "virtual_rented") || "owned",
            approvalStatus: campaign.approvalStatus,
            businessGoal: "company",
        });
        setShowWizard(true);
    };

    const handleWizardSubmit = (data: CampaignWizardValues) => {
        if (wizardMode === "edit" && editingCampaignId) {
            updateMutation.mutate({ id: editingCampaignId, data });
        } else {
            createMutation.mutate(data);
        }
    };

    const toggleStatus = (campaign: Campaign) => {
        const newStatus = campaign.status === "active" ? "paused" : "active";

        // Soft gate: cannot activate if not active
        if (newStatus === "active" && !isActive) {
            setShowPricingModal(true);
            return;
        }

        toggleStatusMutation.mutate({ id: campaign.id, status: newStatus });
    };

    // Using centralized status utilities from @/lib/campaign-status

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

    const activeCount = filteredCampaigns.filter(c => c.status === 'active').length;
    const totalCount = filteredCampaigns.length;

    return (
        <div className="p-4 lg:p-6 space-y-4">
            {!isActive && (
                <UpgradeGate
                    feature="Page Campaign Activation"
                    description="You can create and manage campaign drafts in free mode. Subscribe to start your campaigns and reach organic growth for your brand."
                    variant="banner"
                />
            )}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-blue-500/10">
                                <Building2 className="h-4 w-4 text-blue-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Campaigns</p>
                                <p className="text-lg font-bold">{totalCount}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-emerald-500/10">
                                <Zap className="h-4 w-4 text-primary" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Active</p>
                                <p className="text-lg font-bold text-primary">{activeCount}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-2">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <Building2 className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Campaigns List</h2>
                </div>
                <Button size="sm" onClick={startCreating} className="text-xs h-8">
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    New Page Campaign
                </Button>
            </div>
            {isLoading ? (
                <div className="space-y-3">
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                </div>
            ) : filteredCampaigns.length === 0 ? (
                <Card className="border-dashed border shadow-sm">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
                            <Building2 className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <h3 className="text-sm font-medium mb-1">No Page Campaigns</h3>
                        <p className="text-xs text-muted-foreground max-w-[280px] mb-4">WarmLike as your dedicated or brand page to boost sales as well as build authority and visibility.</p>
                        <Button size="sm" onClick={startCreating} className="text-xs">
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Launch First Campaign
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <Card className="border shadow-sm">
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="text-xs h-10 pl-4 font-semibold uppercase border-b">Campaign</TableHead>
                                    <TableHead className="text-xs h-10 font-semibold uppercase border-b">Company Page</TableHead>
                                    <TableHead className="text-xs h-10 font-semibold uppercase border-b">Status</TableHead>
                                    <TableHead className="text-xs h-10 font-semibold uppercase border-b">Reactions</TableHead>
                                    <TableHead className="text-xs h-10 text-right pr-4 font-semibold uppercase border-b">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredCampaigns.map((campaign) => {
                                    const progress = getCampaignProgress(campaign);
                                    const page = linkedinPages?.find(p => p.id === campaign.reactAsPageId || p.pageUrn === campaign.reactAsActorUrn);

                                    return (
                                        <TableRow key={campaign.id} className="group hover:bg-muted/40 transition-colors">
                                            <TableCell className="py-3 pl-4">
                                                <div className="flex flex-col">
                                                    <span className="font-medium text-xs">{campaign.name}</span>
                                                    <span className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                                                        <Clock className="h-3 w-3" /> Every {campaign.frequency} min
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                                                    <span className="text-xs font-medium">{page?.pageName || "N/A"}</span>
                                                    {page?.isVerified && (
                                                        <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col gap-1">
                                                    <Badge variant={getStatusBadgeVariant(campaign.status)} className="text-[10px] h-5 w-fit font-normal">
                                                        {getStatusLabel(campaign.status)}
                                                    </Badge>
                                                    {progress && (
                                                        <div
                                                            className={`text-[9px] px-1.5 py-0.5 rounded border ${progress.color} flex items-center gap-1 ${progress.clickable ? 'cursor-pointer hover-elevate' : ''}`}
                                                            onClick={progress.clickable ? (e) => {
                                                                e.stopPropagation();
                                                                setSetupModalCampaign(campaign);
                                                            } : undefined}
                                                            data-testid={`button-progress-${campaign.id}`}
                                                        >
                                                            <progress.icon className="h-2.5 w-2.5" />
                                                            {progress.label}
                                                        </div>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-1.5">
                                                    <div className="h-6 w-6 rounded bg-primary/10 flex items-center justify-center shrink-0">
                                                        <ReactionIcon type={campaign.reactionType || 'like'} className="h-3.5 w-3.5" />
                                                    </div>
                                                    <span className="text-xs font-semibold">{campaign.reactionCount || 0}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="pr-4 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <TooltipProvider>
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => toggleStatus(campaign)}>
                                                                    {campaign.status === 'active' ? <Pause className="h-3.5 w-3.5 text-amber-500" /> : <Play className="h-3.5 w-3.5 text-emerald-500" />}
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent><p className="text-xs">{campaign.status === 'active' ? 'Pause' : 'Start'}</p></TooltipContent>
                                                        </Tooltip>
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => startEditingWizard(campaign)}>
                                                                    <Edit className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent><p className="text-xs">Edit</p></TooltipContent>
                                                        </Tooltip>
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive hover:bg-destructive/10" onClick={() => {
                                                                    if (confirm("Are you sure you want to delete this campaign?")) {
                                                                        deleteMutation.mutate(campaign.id);
                                                                    }
                                                                }}>
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent><p className="text-xs">Delete</p></TooltipContent>
                                                        </Tooltip>
                                                    </TooltipProvider>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}
            {showWizard && (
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
                    accounts={accounts || []}
                    linkedinPages={linkedinPages || []}
                    filterTemplates={filterTemplates || []}
                    entitlements={{
                        ...entitlements,
                        canRequestRentedAccount: subscription?.canRequestRentedAccount,
                        hasReachedRentedLimit: subscription?.aggregatedEntitlements?.hasReachedRentedLimit,
                        pendingRentedRequests: subscription?.currentUsage?.pendingRentedRequests,
                        maxRentedAccounts: subscription?.aggregatedEntitlements?.maxRentedAccounts,
                    }}
                    feeds={feeds || []}
                />
            )}
            {setupModalCampaign && (
                <CampaignSetupModal
                    campaign={setupModalCampaign}
                    open={!!setupModalCampaign}
                    onOpenChange={(open) => {
                        if (!open) setSetupModalCampaign(null);
                    }}
                />
            )}
            {showPricingModal && (
                <PricingModal
                    isOpen={showPricingModal}
                    onOpenChange={setShowPricingModal}
                    featureName="Page Campaign Activation"
                    description="Upgrade to a paid plan to start your LinkedIn page campaigns and reach organic growth for your brand."
                />
            )}
        </div>
    );
}
