import { useQuery, useMutation } from "@tanstack/react-query";
import {
    Users,
    ExternalLink,
    UserPlus,
    Clock,
    ChevronRight,
    TrendingUp,
    Eye,
    Info,
    Shield,
    Filter,
    X,
    Plus,
    Settings2,
    CheckCircle2
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { UpgradeGate } from "@/components/upgrade-gate";
import { PricingModal } from "@/components/pricing-modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState, useEffect } from "react";
import type { OwnedLinkedinAccount } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface ProfileViewer {
    name: string;
    headline: string;
    profileUrl: string;
    avatarUrl: string | null;
    timeAgo: string;
    relationLevel: string;
}

export default function Network() {
    const { toast } = useToast();
    const [selectedAccountId, setSelectedAccountId] = useState<string>("");
    const [newKeyword, setNewKeyword] = useState("");
    const [keywords, setKeywords] = useState<string[]>([]);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [isFilteringEnabled, setIsFilteringEnabled] = useState(false);
    const { isActive } = useSubscription();

    // Fetch connected LinkedIn accounts
    const { data: accounts, isLoading: isLoadingAccounts } = useQuery<OwnedLinkedinAccount[]>({
        queryKey: ["/api/linkedin-accounts"],
    });

    // Pick first active account by default
    useEffect(() => {
        if (accounts && accounts.length > 0 && !selectedAccountId) {
            const active = accounts.find(a => a.status === 'active');
            if (active) {
                setSelectedAccountId(active.id);
                setKeywords(active.inboundFilteringKeywords || []);
                setIsFilteringEnabled(active.inboundFilteringEnabled || false);
            }
        }
    }, [accounts, selectedAccountId]);

    // Update settings when switching accounts
    useEffect(() => {
        if (accounts && selectedAccountId) {
            const account = accounts.find(a => a.id === selectedAccountId);
            if (account) {
                setKeywords(account.inboundFilteringKeywords || []);
                setIsFilteringEnabled(account.inboundFilteringEnabled || false);
            }
        }
    }, [selectedAccountId, accounts]);

    // Mutation for updating account settings
    const updateAccountMutation = useMutation({
        mutationFn: async (updates: Partial<OwnedLinkedinAccount>) => {
            const res = await apiRequest("PATCH", `/api/linkedin-accounts/${selectedAccountId}`, updates);
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
        },
        onError: (error: Error) => {
            toast({
                variant: "destructive",
                title: "Update failed",
                description: error.message
            });
        }
    });

    // Fetch profile viewers for selected account
    const {
        data: viewers,
        isLoading: isLoadingViewers,
        error: viewersError
    } = useQuery<ProfileViewer[]>({
        queryKey: ["/api/linkedin-network/profile-views", { linkedinAccountId: selectedAccountId }],
        enabled: !!selectedAccountId,
        retry: false
    });

    const isPremiumRequired = (viewersError as any)?.errorCode === "PREMIUM_REQUIRED";

    const handleToggleFiltering = (enabled: boolean) => {
        if (!isActive) {
            setShowPricingModal(true);
            return;
        }
        setIsFilteringEnabled(enabled);
        updateAccountMutation.mutate({ inboundFilteringEnabled: enabled });
        toast({
            title: enabled ? "Inbound filtering enabled" : "Inbound filtering disabled",
            description: enabled
                ? "We'll now auto-accept connection requests matching your keywords."
                : "Automated acceptance is paused."
        });
    };

    const handleAddKeyword = () => {
        if (!newKeyword.trim()) return;
        if (keywords.includes(newKeyword.trim())) {
            setNewKeyword("");
            return;
        }
        const updatedKeywords = [...keywords, newKeyword.trim()];
        setKeywords(updatedKeywords);
        setNewKeyword("");
        updateAccountMutation.mutate({ inboundFilteringKeywords: updatedKeywords });
    };

    const handleRemoveKeyword = (kw: string) => {
        const updatedKeywords = keywords.filter((k: string) => k !== kw);
        setKeywords(updatedKeywords);
        updateAccountMutation.mutate({ inboundFilteringKeywords: updatedKeywords });
    };

    // Mutation for sending invitations
    const sendInvitationMutation = useMutation({
        mutationFn: async ({ profileUrl, name }: { profileUrl: string; name: string }) => {
            const res = await apiRequest("POST", "/api/linkedin-network/invitations", {
                linkedinAccountId: selectedAccountId,
                profileUrl
            });
            return { data: await res.json(), name };
        },
        onSuccess: (data) => {
            toast({
                title: "Invitation Sent",
                description: `Successfully sent connection request to ${data.name}.`
            });
        },
        onError: (error: Error) => {
            toast({
                variant: "destructive",
                title: "Invitation Failed",
                description: error.message
            });
        }
    });

    const handleConnect = (viewer: ProfileViewer) => {
        if (!isActive) {
            setShowPricingModal(true);
            return;
        }
        sendInvitationMutation.mutate({
            profileUrl: viewer.profileUrl,
            name: viewer.name
        });
    };

    return (
        <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
            {!isActive && (
                <UpgradeGate
                    feature="Network Growth Automation"
                    description="Automatically grow your network and accept relevant connection requests. Upgrade to activate inbound filtering and connect with profile viewers."
                    variant="banner"
                />
            )}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text">Network Growth</h2>
                    <p className="text-muted-foreground mt-1 text-sm">
                        Track profile views and manage your inbound network automation.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    {accounts && accounts.length > 0 && (
                        <div className="flex items-center gap-3 bg-card/40 border border-border/50 p-1.5 rounded-lg shadow-sm">
                            <span className="text-xs font-semibold text-muted-foreground/80 px-2 uppercase tracking-wider">Account</span>
                            <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                                <SelectTrigger className="w-[180px] h-8 bg-background/50 border-none shadow-none focus:ring-0">
                                    <SelectValue placeholder="Select account" />
                                </SelectTrigger>
                                <SelectContent>
                                    {accounts.filter(a => a.status === 'active').map((account) => (
                                        <SelectItem key={account.id} value={account.id} className="text-xs">
                                            {account.displayName}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
                {/* Profile Views Card */}
                <Card className="md:col-span-1 bg-background/50 backdrop-blur-sm border-border/50 overflow-hidden relative group transition-all duration-300 hover:shadow-lg hover:shadow-primary/5">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">90-Day Views</CardTitle>
                        <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-500">
                            <Eye className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{viewers?.length || 0}</div>
                        <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                            <TrendingUp className="h-3 w-3 text-green-500" />
                            Recent visibility activity
                        </p>
                        <div className="absolute -bottom-2 -right-2 opacity-[0.03] group-hover:scale-110 transition-transform duration-500">
                            <Eye className="h-16 w-16" />
                        </div>
                    </CardContent>
                </Card>

                {/* Inbound Filtering Settings Card */}
                <Card className="md:col-span-2 bg-slate-900/[0.02] dark:bg-slate-50/[0.02] border-primary/10 shadow-sm">
                    <CardHeader className="pb-3 border-b border-border/40 bg-muted/5">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <div className="p-2 rounded-md bg-primary/10 text-primary">
                                    <Shield className="h-4.5 w-4.5" />
                                </div>
                                <div>
                                    <CardTitle className="text-sm font-semibold">Inbound Connection Filter</CardTitle>
                                    <CardDescription className="text-[11px]">Auto-accept requests matching specific bio/headline keywords</CardDescription>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 bg-background/50 p-1 rounded-full border border-border/50">
                                <span className="text-[10px] font-bold px-2 uppercase tracking-tighter text-muted-foreground">
                                    {isFilteringEnabled ? 'Active' : 'Paused'}
                                </span>
                                <Switch
                                    checked={isFilteringEnabled}
                                    onCheckedChange={handleToggleFiltering}
                                    className="scale-75 data-[state=checked]:bg-primary"
                                />
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="pt-4 space-y-4">
                        <div className="space-y-3">
                            <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                                <Filter className="h-3 w-3" />
                                Target Keywords
                            </Label>
                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <Input
                                        placeholder="e.g. Recruiter, CEO, Founder..."
                                        className="h-9 text-xs transition-all focus:ring-1 focus:ring-primary/20 pr-10"
                                        value={newKeyword}
                                        onChange={(e) => setNewKeyword(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && handleAddKeyword()}
                                    />
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        className="absolute right-0 top-0 h-9 w-9 text-muted-foreground hover:text-primary"
                                        onClick={handleAddKeyword}
                                    >
                                        <Plus className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5 min-h-[32px]">
                                {keywords.length > 0 ? (
                                    keywords.map((kw, i) => (
                                        <Badge
                                            key={i}
                                            variant="secondary"
                                            className="h-6 text-[11px] gap-1 px-2 pr-1 bg-primary/5 text-primary border-primary/10 hover:bg-primary/10 transition-colors"
                                        >
                                            {kw}
                                            <Button
                                                size="icon"
                                                variant="ghost"
                                                className="h-4 w-4 p-0 hover:bg-transparent hover:text-destructive"
                                                onClick={() => handleRemoveKeyword(kw)}
                                            >
                                                <X className="h-2.5 w-2.5" />
                                            </Button>
                                        </Badge>
                                    ))
                                ) : (
                                    <span className="text-[11px] text-muted-foreground/60 italic pl-1">No keywords added yet. Add keywords like 'Recruiter' or 'Hiring' to auto-accept.</span>
                                )}
                            </div>
                        </div>

                        {isFilteringEnabled && (
                            <div className="bg-green-500/5 border border-green-500/10 rounded-lg p-3 flex items-start gap-3">
                                <div className="mt-0.5">
                                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                                </div>
                                <div>
                                    <p className="text-[11px] font-medium text-green-700 dark:text-green-400">Automation Running</p>
                                    <p className="text-[10px] text-green-600/70 dark:text-green-500/50 leading-tight">
                                        We'll check for new inbound requests every 30 minutes and accept matches instantly.
                                    </p>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <div className="grid gap-6">
                <Card className="bg-background/50 backdrop-blur-sm border-border/50 shadow-sm overflow-hidden">
                    <CardHeader className="border-b border-border/40 bg-muted/5 px-6 py-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle className="text-lg font-semibold flex items-center gap-2">
                                    <Eye className="h-5 w-5 text-primary" />
                                    Recent Profile Viewers
                                </CardTitle>
                                <CardDescription className="text-xs">People who looked at your profile recently</CardDescription>
                            </div>
                            {viewers && viewers.length > 0 && !isPremiumRequired && (
                                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-[10px]">
                                    Showing {viewers.length} results
                                </Badge>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        {isLoadingViewers ? (
                            <div className="p-8 space-y-4">
                                {[1, 2, 3, 4, 5].map((i) => (
                                    <div key={i} className="flex items-center gap-4">
                                        <Skeleton className="h-10 w-10 rounded-full" />
                                        <div className="space-y-2 flex-1">
                                            <Skeleton className="h-3 w-1/4" />
                                            <Skeleton className="h-2 w-1/2" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : isPremiumRequired ? (
                            <div className="p-16 text-center bg-muted/5">
                                <div className="mx-auto w-16 h-16 bg-blue-500/10 rounded-full flex items-center justify-center mb-6 ring-8 ring-blue-500/5">
                                    <Shield className="h-8 w-8 text-blue-500" />
                                </div>
                                <h3 className="text-xl font-bold mb-3 tracking-tight">LinkedIn Premium Required</h3>
                                <p className="text-muted-foreground max-w-md mx-auto mb-8 text-sm leading-relaxed">
                                    LinkedIn restricts detailed profile viewer data to Premium members. Upgrade your LinkedIn account to see exactly who is looking at your profile.
                                </p>
                                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                                    <Button asChild className="bg-[#0a66c2] hover:bg-[#004182] h-10 px-6">
                                        <a href="https://www.linkedin.com/premium/products/" target="_blank" rel="noopener noreferrer">
                                            Upgrade on LinkedIn <ExternalLink className="ml-2 h-4 w-4" />
                                        </a>
                                    </Button>
                                    <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:bg-transparent">
                                        Why can't I see this?
                                    </Button>
                                </div>
                            </div>
                        ) : viewersError ? (
                            <div className="p-8">
                                <Alert variant="destructive" className="bg-destructive/5 border-destructive/20">
                                    <div className="flex items-center gap-2 mb-1">
                                        <AlertTitle className="text-sm font-bold">Connection Sync Error</AlertTitle>
                                    </div>
                                    <AlertDescription className="text-xs opacity-80">
                                        {(viewersError as any).message || "Failed to fetch profile viewers. This usually happens when the LinkedIn session expires. Try reconnecting your account."}
                                    </AlertDescription>
                                </Alert>
                            </div>
                        ) : viewers && viewers.length > 0 ? (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/10 hover:bg-muted/10 border-b border-border/40">
                                            <TableHead className="w-[300px] py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground/70">Viewer</TableHead>
                                            <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground/70">Headline</TableHead>
                                            <TableHead className="w-[150px] text-xs font-bold uppercase tracking-wider text-muted-foreground/70">Time</TableHead>
                                            <TableHead className="text-right pr-6 text-xs font-bold uppercase tracking-wider text-muted-foreground/70">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {viewers.map((viewer, idx) => (
                                            <TableRow key={idx} className="group hover:bg-muted/20 transition-all duration-200 border-b border-border/40 border-l-2 border-l-transparent hover:border-l-primary">
                                                <TableCell className="py-4">
                                                    <div className="flex items-center gap-3">
                                                        <Avatar className="h-10 w-10 border border-border/50 ring-2 ring-transparent group-hover:ring-primary/20 transition-all">
                                                            <AvatarImage src={viewer.avatarUrl || ""} />
                                                            <AvatarFallback className="bg-primary/5 text-primary text-[10px] font-bold">
                                                                {viewer.name?.substring(0, 2).toUpperCase() || "UN"}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <div className="flex flex-col min-w-0">
                                                            <span className="font-semibold text-sm line-clamp-1 group-hover:text-primary transition-colors">{viewer.name}</span>
                                                            <div className="flex items-center gap-1">
                                                                <Badge variant="secondary" className="text-[9px] h-4 px-1.5 font-medium bg-muted/60 text-muted-foreground">
                                                                    {viewer.relationLevel || "Out of network"}
                                                                </Badge>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <span className="text-xs text-muted-foreground line-clamp-2 leading-relaxed max-w-[400px]">
                                                        {viewer.headline}
                                                    </span>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground/80 bg-muted/40 w-fit px-2.5 py-1 rounded-full border border-border/30">
                                                        <Clock className="h-3 w-3" />
                                                        {viewer.timeAgo || "Recently"}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-right pr-6">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors" asChild>
                                                            <a href={viewer.profileUrl} target="_blank" rel="noopener noreferrer" title="View Profile">
                                                                <ExternalLink className="h-4 w-4" />
                                                            </a>
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            className="h-8 px-3 gap-2 border-border/60 hover:border-primary/40 hover:bg-primary/5 group/btn"
                                                            onClick={() => handleConnect(viewer)}
                                                            disabled={sendInvitationMutation.isPending}
                                                        >
                                                            <UserPlus className={`h-3.5 w-3.5 text-primary group-hover/btn:scale-110 transition-transform ${sendInvitationMutation.isPending ? 'animate-pulse' : ''}`} />
                                                            <span className="text-xs">{sendInvitationMutation.isPending ? 'Sending...' : 'Connect'}</span>
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : (
                            <div className="p-16 text-center text-muted-foreground bg-muted/5">
                                <Users className="h-10 w-10 mx-auto mb-4 opacity-10" />
                                <h4 className="text-sm font-semibold text-foreground/70">No viewers yet</h4>
                                <p className="text-[11px] mt-1 max-w-[200px] mx-auto">Increase your activity to get more profile visibility.</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
            {showPricingModal && (
                <PricingModal
                    isOpen={showPricingModal}
                    onOpenChange={setShowPricingModal}
                    featureName="Network Growth Automation"
                    description="Automatically grow your network and accept relevant connection requests. Upgrade to activate inbound filtering and connect with profile viewers."
                />
            )}
        </div>
    );
}
