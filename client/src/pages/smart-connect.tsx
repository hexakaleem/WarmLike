import { useQuery, useMutation } from "@tanstack/react-query";
import {
    Users,
    ExternalLink,
    UserPlus,
    Clock,
    TrendingUp,
    Eye,
    Shield,
    Filter,
    X,
    Plus,
    CheckCircle2,
    Zap,
    MessageSquare,
    Search,
    Crown
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useSubscription } from "@/hooks/use-subscription";
import { PricingModal } from "@/components/pricing-modal";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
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

export default function SmartConnect() {
    const { toast } = useToast();
    const [selectedAccountId, setSelectedAccountId] = useState<string>("");
    const [newKeyword, setNewKeyword] = useState("");
    const [keywords, setKeywords] = useState<string[]>([]);
    const [isFilteringEnabled, setIsFilteringEnabled] = useState(false);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [pricingModalFeature, setPricingModalFeature] = useState({ name: "", description: "" });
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

    useEffect(() => {
        if (accounts && selectedAccountId) {
            const account = accounts.find(a => a.id === selectedAccountId);
            if (account) {
                setKeywords(account.inboundFilteringKeywords || []);
                setIsFilteringEnabled(account.inboundFilteringEnabled || false);
            }
        }
    }, [selectedAccountId, accounts]);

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
            setPricingModalFeature({
                name: "Smart Connect Automation",
                description: "Upgrade to a paid plan to enable automated connection request acceptance based on your target keywords."
            });
            setShowPricingModal(true);
            return;
        }
        setIsFilteringEnabled(enabled);
        updateAccountMutation.mutate({ inboundFilteringEnabled: enabled });
        toast({
            title: enabled ? "Smart Connect enabled" : "Smart Connect disabled",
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
        const updatedKeywords = keywords.filter(k => k !== kw);
        setKeywords(updatedKeywords);
        updateAccountMutation.mutate({ inboundFilteringKeywords: updatedKeywords });
    };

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
            setPricingModalFeature({
                name: "Direct Connect",
                description: "Quickly connect with profile viewers who showed interest. Upgrade to use this automation feature."
            });
            setShowPricingModal(true);
            return;
        }
        sendInvitationMutation.mutate({
            profileUrl: viewer.profileUrl,
            name: viewer.name
        });
    };

    return (
        <div className="p-4 lg:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <Zap className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Smart Connect</h2>
                </div>

                <div className="flex items-center gap-2">
                    {accounts && accounts.length > 0 && (
                        <div className="flex items-center gap-2 bg-muted/30 p-1 rounded-lg border border-border/40">
                            <span className="text-[10px] font-bold text-muted-foreground px-2">ACCOUNT</span>
                            <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                                <SelectTrigger className="w-[160px] h-7 bg-transparent border-none shadow-none text-xs focus:ring-0">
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

            <div className="grid gap-4 md:grid-cols-3">
                <Card className="md:col-span-1 border shadow-sm">
                    <CardHeader className="p-4 pb-2 border-b bg-muted/10">
                        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                            Recent Interest
                            <Eye className="h-3 w-3" />
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4">
                        <div className="text-2xl font-bold">{viewers?.length || 0}</div>
                        <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                            <TrendingUp className="h-3 w-3 text-emerald-500" />
                            Profiles viewed your profile in last 90 days
                        </p>
                    </CardContent>
                </Card>

                <Card className="md:col-span-2 border shadow-sm">
                    <CardHeader className="p-4 pb-2 border-b bg-muted/10">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                                <Shield className="h-3.5 w-3.5" />
                                Accept + Connect Filter
                            </CardTitle>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-semibold text-muted-foreground uppercase">{isFilteringEnabled ? 'Active' : 'Disabled'}</span>
                                <Switch
                                    checked={isFilteringEnabled}
                                    onCheckedChange={handleToggleFiltering}
                                    className="scale-75"
                                />
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3">
                        <div className="space-y-2">
                            <Label className="text-[10px] font-bold uppercase text-muted-foreground tracking-widest">Headline Keywords</Label>
                            <div className="flex gap-2">
                                <Input
                                    placeholder="e.g. CEO, Recruiter, Founder..."
                                    className="h-8 text-xs"
                                    value={newKeyword}
                                    onChange={(e) => setNewKeyword(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && handleAddKeyword()}
                                />
                                <Button size="sm" onClick={handleAddKeyword} className="h-8 text-[10px] px-3">Add</Button>
                            </div>
                            <div className="flex flex-wrap gap-1 mt-2">
                                {keywords.map((kw, i) => (
                                    <Badge key={i} variant="secondary" className="text-[10px] h-5 gap-1 pl-2 pr-1 font-normal bg-primary/5 text-primary border-primary/10">
                                        {kw}
                                        <X className="h-3 w-3 cursor-pointer hover:text-destructive" onClick={() => handleRemoveKeyword(kw)} />
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Card className="border shadow-sm">
                <CardHeader className="p-4 border-b bg-muted/10">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <Users className="h-4 w-4 text-primary" />
                        Prospects Viewing You
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    {isLoadingViewers ? (
                        <div className="p-6 space-y-3">
                            <Skeleton className="h-12 w-full" />
                            <Skeleton className="h-12 w-full" />
                            <Skeleton className="h-12 w-full" />
                        </div>
                    ) : isPremiumRequired ? (
                        <div className="p-12 text-center text-sm italic text-muted-foreground">
                            LinkedIn Premium is required to see private viewer names.
                        </div>
                    ) : viewers && viewers.length > 0 ? (
                        <Table>
                            <TableHeader className="bg-muted/30">
                                <TableRow>
                                    <TableHead className="text-[10px] uppercase h-8 pl-4">Prospect</TableHead>
                                    <TableHead className="text-[10px] uppercase h-8">Headline</TableHead>
                                    <TableHead className="text-[10px] uppercase h-8">Time</TableHead>
                                    <TableHead className="text-[10px] uppercase h-8 text-right pr-4">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {viewers.map((viewer, idx) => (
                                    <TableRow key={idx} className="group hover:bg-muted/30">
                                        <TableCell className="py-2.5 pl-4">
                                            <div className="flex items-center gap-2">
                                                <Avatar className="h-7 w-7 border">
                                                    <AvatarImage src={viewer.avatarUrl || ""} />
                                                    <AvatarFallback className="text-[8px]">{viewer.name?.substring(0, 2)}</AvatarFallback>
                                                </Avatar>
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-semibold">{viewer.name}</span>
                                                    <span className="text-[9px] text-muted-foreground">{viewer.relationLevel}</span>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <span className="text-[11px] text-muted-foreground line-clamp-1">{viewer.headline}</span>
                                        </TableCell>
                                        <TableCell>
                                            <span className="text-[10px] text-muted-foreground">{viewer.timeAgo}</span>
                                        </TableCell>
                                        <TableCell className="text-right pr-4">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button size="icon" variant="ghost" className="h-7 w-7" asChild>
                                                    <a href={viewer.profileUrl} target="_blank" rel="noopener noreferrer">
                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                    </a>
                                                </Button>
                                                <Button size="sm" variant="outline" className="h-7 px-2.5 text-[10px] gap-1.5" onClick={() => handleConnect(viewer)}>
                                                    <UserPlus className="h-3 w-3" /> Connect
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <div className="p-12 text-center text-xs text-muted-foreground">No recent viewers detected.</div>
                    )}
                </CardContent>
            </Card>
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
