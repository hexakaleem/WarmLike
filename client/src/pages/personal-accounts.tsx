import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { type OwnedLinkedinAccount } from "@shared/schema";
import {
    Trash2, Loader2, Plus, ExternalLink, UserCircle,
    CheckCircle2, Lock, UserPlus, AlertCircle, Users, Crown, AlertTriangle, ShieldCheck
} from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { UpgradeGate } from "@/components/upgrade-gate";
import { PricingModal } from "@/components/pricing-modal";
import { getAccountStatusLabel, getAccountStatusBadgeClasses } from "@/lib/campaign-status";

type ExtendedOwnedLinkedinAccount = OwnedLinkedinAccount & {
    usedUnits?: number;
    maxUnits?: number;
};

const SLOTS_PER_ACCOUNT = 4;

export default function PersonalAccounts() {
    const { toast } = useToast();
    const [isConnecting, setIsConnecting] = useState(false);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const { isActive, entitlements, subscription } = useSubscription();

    const { data: accounts, isLoading } = useQuery<ExtendedOwnedLinkedinAccount[]>({
        queryKey: ["/api/linkedin-accounts"],
    });

    const deleteAccountMutation = useMutation({
        mutationFn: (id: string) => apiRequest("DELETE", `/api/linkedin-accounts/${id}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
            toast({ title: "Profile disconnected" });
        },
        onError: (error: any) => {
            toast({ variant: "destructive", title: "Failed to disconnect", description: error.message });
        },
    });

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

    const ownedAccounts = accounts?.filter(a => a.accountType === 'owned') || [];
    const connectedCount = ownedAccounts.filter(a => a.status === 'active' || a.status === 'connected').length;
    const totalUnitsUsed = ownedAccounts.reduce((acc, a) => acc + (a.usedUnits || 0), 0);
    const totalUnitsMax = ownedAccounts.reduce((acc, a) => acc + (a.maxUnits || SLOTS_PER_ACCOUNT), 0);

    const getStatusBadge = (status: string) => {
        const label = getAccountStatusLabel(status);
        const colorClasses = getAccountStatusBadgeClasses(status);
        return <Badge variant="outline" className={`text-[10px] px-1.5 py-0 h-5 font-normal ${colorClasses}`}>{label}</Badge>;
    };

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
            {!isActive && (
                <UpgradeGate
                    feature="Profile Connections"
                    description="You can view and manage your existing profiles in free mode. Subscribe to connect new profiles and leverage full automation."
                    variant="banner"
                />
            )}
            {/* Summary Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-green-500/10">
                                <UserCircle className="h-4 w-4 text-green-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Profiles</p>
                                <p className="text-lg font-bold">{ownedAccounts.length}</p>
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
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Connected</p>
                                <p className="text-lg font-bold">{connectedCount}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-blue-500/10">
                                <Users className="h-4 w-4 text-blue-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Units Used</p>
                                <p className="text-lg font-bold">{totalUnitsUsed} / {totalUnitsMax}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border shadow-sm">
                    <CardContent className="p-3">
                        <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-md bg-purple-500/10">
                                <Lock className="h-4 w-4 text-purple-500" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Limit</p>
                                <p className="text-lg font-bold">{agg?.maxOwnedAccounts === -1 ? 'âˆž' : agg?.maxOwnedAccounts || 0}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
            {/* Section Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-2">
                <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded bg-primary/10 flex items-center justify-center">
                        <UserCircle className="h-4 w-4 text-primary" />
                    </div>
                    <h2 className="text-sm font-semibold">Profiles</h2>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => window.open("https://mirrorprofiles.com/en/?ref=warmlike", "_blank")}
                        className="text-xs h-8"
                    >
                        <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                        Partner Profiles
                    </Button>
                    <Button
                        size="sm"
                        onClick={() => {
                            if (!isActive || !agg?.canConnectOwnAccounts || isAccountLimitReached) {
                                setShowPricingModal(true);
                                return;
                            }
                            connectOwnedAccount();
                        }}
                        disabled={isConnecting}
                        className="text-xs h-8"
                    >
                        {isConnecting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                        Connect Profile
                    </Button>
                </div>
            </div>
            {/* Main Table */}
            {ownedAccounts.length > 0 ? (
                <Card className="border shadow-sm">
                    <CardContent className="p-0">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="text-xs h-9 pl-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Profile</TableHead>
                                    <TableHead className="text-xs h-9 font-semibold text-muted-foreground uppercase tracking-wider border-b">Status</TableHead>
                                    <TableHead className="text-xs h-9 font-semibold text-muted-foreground uppercase tracking-wider border-b">Capacity</TableHead>
                                    <TableHead className="text-xs h-9 text-right pr-4 font-semibold text-muted-foreground uppercase tracking-wider border-b">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {ownedAccounts.map((account) => (
                                    <TableRow key={account.id} className="group text-sm hover:bg-muted/40 even:bg-muted/10 transition-colors">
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
                                        <TableCell className="py-3">
                                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 font-normal">
                                                {account.usedUnits || 0} / {account.maxUnits || SLOTS_PER_ACCOUNT}
                                            </Badge>
                                        </TableCell>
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
                    </CardContent>
                </Card>
            ) : (
                <Card className="border-dashed border shadow-sm">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
                            <UserCircle className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <h3 className="text-sm font-medium mb-1">No Personal Profiles</h3>
                        <p className="text-xs text-muted-foreground max-w-[280px] mb-4">
                            Connect your LinkedIn profile to start using the engagement engine.
                        </p>
                        <Button
                            size="sm"
                            onClick={() => {
                                if (!isActive || !agg?.canConnectOwnAccounts || isAccountLimitReached) {
                                    setShowPricingModal(true);
                                    return;
                                }
                                connectOwnedAccount();
                            }}
                            disabled={isConnecting}
                            className="text-xs"
                        >
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Connect Your First Profile
                        </Button>
                    </CardContent>
                </Card>
            )}
            {!canConnectOwned && !isLoading && ownedAccounts.length > 0 && (
                <Alert className="bg-amber-50 border-amber-200 py-2">
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                    <AlertDescription className="text-xs text-amber-700">
                        You have reached the maximum number of connected profiles for your current plan.
                    </AlertDescription>
                </Alert>
            )}
            {showPricingModal && (
                <PricingModal
                    isOpen={showPricingModal}
                    onOpenChange={setShowPricingModal}
                    featureName="Profile Connections"
                    description={isAccountLimitReached
                        ? "You have reached your current profile connection limit. Upgrade your plan to connect more profiles."
                        : "Upgrade to a paid plan to connect your LinkedIn profile and start automation."
                    }
                />
            )}
        </div>
    );
}
