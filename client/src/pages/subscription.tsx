import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Check, Loader2, CheckCircle2, Mail, Shield, Settings, Download, ExternalLink, CreditCard, Receipt, Plus, Minus, XCircle, AlertTriangle, UserCircle, Building2, Crown, Zap, ArrowRight, ShieldCheck, Activity, Sparkles } from "lucide-react";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Subscription } from "@shared/schema";
import type { AggregatedEntitlements } from "@shared/subscription";
import { calculateProgressiveTotal, formatPriceCents, getVolumeDiscountMessage } from "@shared/subscription";
import { plans, planHierarchy } from "@/lib/plans";

interface Invoice {
  id: string;
  date: number;
  amount: number;
  currency: string;
  status: string;
  invoiceUrl: string | null;
  pdfUrl: string | null;
  description: string;
}

interface EntitlementsData {
  tier: string;
  isActive: boolean;
  aggregatedEntitlements: AggregatedEntitlements;
  subscriptions: { plan: string; quantity: number; status: string; isTrialSubscription: boolean }[];
  currentUsage: { campaigns: number; ownedAccounts: number; rentedAccounts: number; dailyReactions: number };
  canCreateCampaign: boolean;
  canConnectAccount: boolean;
  canRequestRentedAccount: boolean;
  canReact: boolean;
}

export default function Subscription() {
  const { toast } = useToast();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [loadingPortal, setLoadingPortal] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({ owned: 1, rented: 1, onetime: 1 });

  const { data: subscription, isLoading } = useQuery<Subscription | null>({
    queryKey: ["/api/subscription"],
  });

  const { data: user } = useQuery<{ id: string; trialRedeemed?: boolean }>({
    queryKey: ["/api/auth/me"],
  });

  const { data: entitlements } = useQuery<EntitlementsData>({
    queryKey: ["/api/subscription/entitlements"],
  });

  const { data: subscriptionsList } = useQuery<Subscription[]>({
    queryKey: ["/api/subscriptions"],
  });

  const { data: billingData, isLoading: billingLoading } = useQuery<{ invoices: Invoice[] }>({
    queryKey: ["/api/payments/stripe/billing-history"],
    enabled: !!subscription,
  });

  const isSubscribed = entitlements?.isActive ?? false;
  const currentPlan = subscription?.plan || "free";
  const currentPlanLevel = planHierarchy[currentPlan] || 0;

  // Check trial eligibility: only for owned plan, only if no paid history and never redeemed
  const hasAnyPaidSubscription = entitlements?.subscriptions?.some(s =>
    s.status === 'active' || s.status === 'trialing' || s.status === 'cancelled' || s.status === 'canceled'
  ) ?? false;
  const trialEligible = !hasAnyPaidSubscription && !(user?.trialRedeemed);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("success") === "true") {
      toast({
        title: "Payment Successful!",
        description: "Your subscription has been activated. Refreshing your subscription status...",
        duration: 5000,
      });

      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/payments/stripe/billing-history"] });

      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("cancelled") === "true") {
      toast({
        variant: "destructive",
        title: "Payment Cancelled",
        description: "Your payment was cancelled. You can try again anytime.",
        duration: 5000,
      });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("error") === "true") {
      toast({
        variant: "destructive",
        title: "Payment Error",
        description: "There was an error processing your payment. Please try again or contact support.",
        duration: 5000,
      });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [toast]);

  const handleSubscribe = async (plan: string) => {
    setLoadingPlan(plan);
    try {
      const quantity = quantities[plan] || 1;
      const response = await apiRequest("POST", "/api/payments/stripe/create-checkout-session", { plan, quantity });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: "Failed to create checkout session" }));
        throw new Error(errorData.message || "Stripe is not configured or unavailable");
      }

      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error("No checkout URL received from Stripe");
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Checkout Failed",
        description: error.message || "An unexpected error occurred. Please try again.",
        duration: 6000,
      });
    } finally {
      setLoadingPlan(null);
    }
  };

  const handleManageSubscription = async () => {
    setLoadingPortal(true);
    try {
      const response = await apiRequest("POST", "/api/payments/stripe/create-portal-session", {});

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: "Failed to open subscription portal" }));
        throw new Error(errorData.message);
      }

      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error("No portal URL received");
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Portal Error",
        description: error.message || "Failed to open subscription management portal.",
        duration: 6000,
      });
    } finally {
      setLoadingPortal(false);
    }
  };

  const handleCancelSubscription = async (subscriptionId: string, immediate: boolean = false) => {
    setCancellingId(subscriptionId);
    try {
      const response = await apiRequest("POST", `/api/subscriptions/${subscriptionId}/cancel`, { immediate });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: "Failed to cancel subscription" }));
        throw new Error(errorData.message);
      }

      const data = await response.json();

      toast({
        title: immediate ? "Subscription Cancelled" : "Cancellation Scheduled",
        description: data.message,
        duration: 5000,
      });

      // Refresh all subscription data
      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
      queryClient.invalidateQueries({ queryKey: ["/api/subscriptions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/subscription/entitlements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
    } catch (error: any) {
      const isRetryable = error.retryable ?? true;
      toast({
        variant: "destructive",
        title: "Cancellation Failed",
        description: isRetryable
          ? `${error.message || "Failed to cancel subscription."} Please try again.`
          : `${error.message || "Failed to cancel subscription."} Please contact support.`,
        duration: 8000,
      });
    } finally {
      setCancellingId(null);
    }
  };

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amount / 100);
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp * 1000).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const getButtonState = (planId: string) => {
    const planLevel = planHierarchy[planId] || 0;

    if (planId === currentPlan) {
      return { text: "Current Plan", disabled: true, variant: "secondary" as const };
    }

    if (planLevel > currentPlanLevel) {
      return { text: "Upgrade", disabled: false, variant: "default" as const };
    }

    if (planLevel < currentPlanLevel) {
      return { text: "Downgrade", disabled: false, variant: "outline" as const };
    }

    return { text: "Subscribe", disabled: false, variant: "default" as const };
  };

  const getCurrentPlanDetails = () => {
    return plans.find(p => p.id === currentPlan) || plans[0];
  };


  return (
    <div className="p-4 lg:p-6 space-y-4">
      {/* Controls */}
      {isSubscribed && (
        <div className="flex items-center justify-end">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-2 text-xs"
            onClick={handleManageSubscription}
            disabled={loadingPortal}
          >
            {loadingPortal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Settings className="h-3.5 w-3.5" />
            )}
            Manage Billing
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 rounded-2xl w-full" />
            ))}
          </div>
          <Skeleton className="h-96 rounded-2xl w-full" />
        </div>
      ) : isSubscribed && subscription ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Personal Profiles */}
            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-blue-500/10">
                    <Building2 className="h-4 w-4 text-blue-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Personal Profiles</p>
                    <p className="text-lg font-bold">
                      {entitlements?.currentUsage?.ownedAccounts || 0}
                      <span className="text-xs text-muted-foreground font-normal ml-1">/ {entitlements?.aggregatedEntitlements?.maxOwnedAccounts || 0}</span>
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* page-only accounts */}
            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-purple-500/10">
                    <UserCircle className="h-4 w-4 text-purple-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">page-only accounts</p>
                    <p className="text-lg font-bold">
                      {entitlements?.currentUsage?.rentedAccounts || 0}
                      <span className="text-xs text-muted-foreground font-normal ml-1">/ {entitlements?.aggregatedEntitlements?.maxRentedAccounts || 0}</span>
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Campaign Slots */}
            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-amber-500/10">
                    <Zap className="h-4 w-4 text-amber-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Campaign Limit</p>
                    <p className="text-lg font-bold">
                      {entitlements?.currentUsage?.campaigns || 0}
                      <span className="text-xs text-muted-foreground font-normal ml-1">/ {entitlements?.aggregatedEntitlements?.maxCampaigns || 0}</span>
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Daily Reactions */}
            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-blue-500/10">
                    <Activity className="h-4 w-4 text-blue-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Daily Reactions</p>
                    <p className="text-lg font-bold">
                      {entitlements?.currentUsage?.dailyReactions || 0}
                      <span className="text-xs text-muted-foreground font-normal ml-1">/ {entitlements?.aggregatedEntitlements?.maxDailyReactions || 0}</span>
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Total Limits/Capacity */}
            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-emerald-500/10">
                    <Activity className="h-4 w-4 text-emerald-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Total Capacity</p>
                    <p className="text-lg font-bold">
                      {(entitlements?.aggregatedEntitlements?.maxOwnedAccounts || 0) + (entitlements?.aggregatedEntitlements?.maxRentedAccounts || 0)}
                      <span className="text-xs text-muted-foreground font-normal ml-1">accounts</span>
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Active Subscriptions */}
            <div className="space-y-3">
              <Card className="border shadow-sm">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-background">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="text-xs h-9 pl-4">Plan</TableHead>
                        <TableHead className="text-xs h-9">Qty</TableHead>
                        <TableHead className="text-xs h-9">Status</TableHead>
                        <TableHead className="text-xs h-9 text-right pr-4">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {subscriptionsList && subscriptionsList.filter(s => s.status === 'active' || s.status === 'trialing').length > 0 ? (
                        subscriptionsList
                          .filter(s => s.status === 'active' || s.status === 'trialing')
                          .map((sub) => {
                            const planDetails = plans.find(p => p.id === sub.plan);
                            return (
                              <TableRow key={sub.id} className="text-sm hover:bg-muted/40 even:bg-muted/10 transition-colors [&>td]:py-2.5 [&>td]:align-middle">
                                <TableCell className="pl-4">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-medium text-xs">{planDetails?.name || sub.plan}</span>
                                    <span className="text-[10px] text-muted-foreground">{planDetails?.price || "N/A"} / {planDetails?.period || "mo"}</span>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <span className="text-xs px-1.5 py-0.5 rounded bg-muted">{sub.quantity || 1}x</span>
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1.5">
                                    <Badge variant={sub.status === 'active' ? 'default' : 'secondary'} className="text-[10px] px-1.5 py-0 h-5">
                                      {sub.status}
                                    </Badge>
                                    {sub.isTrialSubscription && <Badge className="text-[10px]px-1.5 py-0 h-5 bg-amber-500/10 text-amber-600 border-amber-200">Trial</Badge>}
                                    {sub.cancelAtPeriodEnd && <Badge className="text-[10px] px-1.5 py-0 h-5 bg-destructive/10 text-destructive border-destructive/20">Cancelling</Badge>}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right pr-4">
                                  {!sub.cancelAtPeriodEnd && (
                                    <AlertDialog>
                                      <AlertDialogTrigger asChild>
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          className="h-8 text-[10px] font-bold uppercase tracking-widest border-destructive/20 text-destructive hover:bg-destructive/5 hover:border-destructive/30"
                                          disabled={cancellingId === sub.id}
                                        >
                                          {cancellingId === sub.id ? (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                          ) : (
                                            "Terminate"
                                          )}
                                        </Button>
                                      </AlertDialogTrigger>
                                      <AlertDialogContent className="card-premium border-border/40">
                                        <AlertDialogHeader>
                                          <AlertDialogTitle className="text-xl font-bold tracking-tight flex items-center gap-2">
                                            <AlertTriangle className="h-5 w-5 text-destructive" />
                                            Confirm Termination
                                          </AlertDialogTitle>
                                          <AlertDialogDescription className="text-sm leading-relaxed">
                                            You are about to terminate the <span className="font-bold text-foreground">{planDetails?.name} x{sub.quantity}</span> engine.
                                            This action will impact your operational capacity.
                                          </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <div className="grid grid-cols-1 gap-3 py-4">
                                          <div className="p-3 rounded-xl bg-muted/30 border border-border/40">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Standard Option</p>
                                            <p className="text-xs font-medium">Keep access until the end of the current billing cycle. Recommended for seamless transition.</p>
                                          </div>
                                          <div className="p-3 rounded-xl bg-destructive/5 border border-destructive/10">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-destructive mb-1">Immediate Protocol</p>
                                            <p className="text-xs font-medium text-destructive/80">Revoke all access immediately. All linked identities and campaigns will be suspended.</p>
                                          </div>
                                        </div>
                                        <AlertDialogFooter>
                                          <AlertDialogCancel className="h-10 text-xs font-bold uppercase tracking-widest">Keep Active</AlertDialogCancel>
                                          <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                                            <AlertDialogAction
                                              onClick={() => handleCancelSubscription(sub.id, false)}
                                              className="bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 text-xs font-bold uppercase tracking-widest flex-1 px-4"
                                            >
                                              End of Period
                                            </AlertDialogAction>
                                            <AlertDialogAction
                                              onClick={() => handleCancelSubscription(sub.id, true)}
                                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 h-10 text-xs font-bold uppercase tracking-widest flex-1 px-4"
                                            >
                                              Immediate
                                            </AlertDialogAction>
                                          </div>
                                        </AlertDialogFooter>
                                      </AlertDialogContent>
                                    </AlertDialog>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })
                      ) : (
                        <TableRow>
                          <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                            <div className="flex flex-col items-center gap-2">
                              <Plus className="h-8 w-8 opacity-20" />
                              <span className="text-xs font-semibold">No operational engines active.</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            </div>

            {/* Billing History */}
            <div className="space-y-3">
              <Card className="border shadow-sm">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-background">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="text-xs h-9 pl-4">Date</TableHead>
                        <TableHead className="text-xs h-9">Amount</TableHead>
                        <TableHead className="text-xs h-9">Status</TableHead>
                        <TableHead className="text-xs h-9 text-right pr-4">Docs</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {billingLoading ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-12 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" /></TableCell>
                        </TableRow>
                      ) : billingData?.invoices && billingData.invoices.length > 0 ? (
                        billingData.invoices.map((invoice) => (
                          <TableRow key={invoice.id} className="text-sm hover:bg-muted/40 even:bg-muted/10 transition-colors [&>td]:py-2.5 [&>td]:align-middle">
                            <TableCell className="pl-4">
                              <div className="flex flex-col">
                                <span className="text-xs font-medium">{formatDate(invoice.date)}</span>
                                <span className="text-[10px] text-muted-foreground truncate max-w-[120px]">{invoice.description}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <span className="text-xs font-semibold">{formatCurrency(invoice.amount, invoice.currency)}</span>
                            </TableCell>
                            <TableCell>
                              <Badge variant={invoice.status === "paid" ? "default" : "secondary"} className="text-[10px] px-1.5 py-0 h-5">
                                {invoice.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right pr-4">
                              <div className="flex items-center justify-end gap-1">
                                {invoice.invoiceUrl && (
                                  <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                                    <a href={invoice.invoiceUrl} target="_blank" rel="noopener noreferrer">
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  </Button>
                                )}
                                {invoice.pdfUrl && (
                                  <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                                    <a href={invoice.pdfUrl} target="_blank" rel="noopener noreferrer">
                                      <Download className="h-3.5 w-3.5" />
                                    </a>
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                            <div className="flex flex-col items-center gap-2">
                              <Receipt className="h-8 w-8 opacity-20" />
                              <span className="text-xs font-semibold">No transactions logged yet.</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            </div>
          </div>



          {/* Volume Discount Info */}
          <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border border-primary/20 rounded-2xl p-4 flex items-center gap-4 mb-2">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
              <Sparkles className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                ðŸ’° Volume Discounts Active
              </h4>
              <p className="text-xs text-muted-foreground font-medium">
                5% off per extra subscription (min $25/mo for Personal, $50/mo for Virtual) &rArr; +5% per EACH extra subscription
              </p>
            </div>
          </div>

          {/* Plan Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {plans.filter(p => !p.isCustom).map((plan) => {
              const existingSub = entitlements?.subscriptions?.find(
                (s: { plan: string; status: string }) => s.plan === plan.id && (s.status === 'active' || s.status === 'trialing')
              );
              const existingQty = existingSub?.quantity || 0;
              const quantity = quantities[plan.id] || 1;
              const progressivePricing = calculateProgressiveTotal(plan.id, quantity, existingQty);

              return (
                <div key={plan.id} className="flex flex-col">
                  <div className="flex justify-center">
                    <Badge variant="default" className={`text-sm px-4 py-2 text-white rounded-b-none min-w-[130px] justify-center ${plan.id === 'rented' ? 'bg-[#16a34a] hover:bg-[#16a34a]' : plan.id === 'onetime' ? 'bg-[#dc2626] hover:bg-[#dc2626]' : 'bg-[#0d87f2] hover:bg-[#0d87f2]'}`}>
                      <Shield className="h-3 w-3 mr-1" />
                      {plan.safetyLabel}
                    </Badge>
                  </div>
                  <Card className={`flex flex-col flex-1 border-2 ${plan.id === 'rented' ? 'border-[#16a34a]' : plan.id === 'onetime' ? 'border-[#dc2626]' : 'border-[#0d87f2]'}`}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-xl">{plan.name}</CardTitle>
                        {existingQty > 0 && (
                          <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20 font-bold text-xs">
                            {existingQty} Active
                          </Badge>
                        )}
                      </div>
                      <CardDescription>{plan.description}</CardDescription>
                      <div className="mt-4">
                        <span className="text-4xl font-bold">
                          {plan.id === "onetime"
                            ? `$${(quantities[plan.id] || 1) * 499}`
                            : formatPriceCents(progressivePricing.totalCents)}
                        </span>
                        <span className="text-muted-foreground">/{plan.period}</span>
                      </div>
                    </CardHeader>
                    <CardContent className="flex-1 space-y-4">
                      <ul className="space-y-3">
                        {plan.features.map((feature, index) => (
                          <li key={index} className="flex items-start gap-2 text-sm">
                            <Check className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                    <CardFooter className="flex flex-col gap-3 mt-auto">
                      <div className="w-full flex items-center justify-between py-2 border-t border-border/40">
                        <span className="text-sm font-medium text-muted-foreground">Quantity</span>
                        <div className="flex items-center gap-3">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded hover:bg-muted border border-border/40"
                            onClick={() => setQuantities(q => ({ ...q, [plan.id]: Math.max(1, (q[plan.id] || 1) - 1) }))}
                            disabled={quantities[plan.id] <= 1}
                          >
                            <Minus className="h-4 w-4" />
                          </Button>
                          <span className="w-8 text-center text-lg font-bold">{quantities[plan.id] || 1}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded hover:bg-muted border border-border/40"
                            onClick={() => setQuantities(q => ({ ...q, [plan.id]: (q[plan.id] || 1) + 1 }))}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="w-full flex items-center justify-between">
                        <span className="text-sm font-medium text-muted-foreground">TOTAL</span>
                        <span className="text-lg font-bold">
                          {plan.id === "onetime"
                            ? `$${(quantities[plan.id] || 1) * 499}`
                            : `${formatPriceCents(progressivePricing.totalCents)}/mo`}
                        </span>
                      </div>

                      <Button
                        className="w-full text-white [&_svg]:text-white"
                        onClick={() => handleSubscribe(plan.id)}
                        disabled={loadingPlan !== null}
                      >
                        {loadingPlan === plan.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          existingQty > 0 ? `Add ${quantities[plan.id] || 1} More` :
                            plan.id === "onetime" ? "Buy Now" : "Subscribe Now"
                        )}
                      </Button>
                    </CardFooter>
                  </Card>
                </div>
              );
            })}

            {/* Custom Plan Card */}
            <div className="flex flex-col lg:col-span-3">
              <div className="flex justify-center">
                <Badge variant="default" className="text-sm px-4 py-2 text-white rounded-b-none bg-[#ca8a04] hover:bg-[#ca8a04]">
                  <Shield className="h-3 w-3 mr-1" />
                  Your Unlimited ROI!
                </Badge>
              </div>
              <Card className="flex flex-col flex-1 border-2 border-[#ca8a04]">
                <CardHeader>
                  <CardTitle className="text-xl">Custom Plan</CardTitle>
                  <CardDescription>Need more campaigns, custom automations, or advanced solutions for LinkedIn organic growth? Contact us for a tailored plan designed to fit your specific business goals and industry needs. Stand out with your own creative approach, without spam or any outbound outreach.</CardDescription>
                  <div className="mt-4">
                    <span className="text-4xl font-bold">Your Price</span>
                    <span className="text-muted-foreground">/Your KPI</span>
                  </div>
                </CardHeader>
                <CardContent className="flex-1">
                  <ul className="space-y-3 lg:grid lg:grid-cols-3 lg:gap-x-8 lg:gap-y-3 lg:space-y-0">
                    {plans.find(p => p.isCustom)?.features.map((feature, index) => (
                      <li key={index} className="flex items-start gap-2 text-sm">
                        <Check className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter className="flex flex-col gap-2 mt-auto">
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() => window.open('mai' + 'lto:' + 'human' + '@' + 'warmlike' + '.com?subject=Custom%20Enterprise%20Plan%20Inquiry', '_blank')}
                  >
                    <Mail className="h-4 w-4 mr-2" />
                    Contact Us
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-12">
          <div className="text-center space-y-2 max-w-2xl mx-auto">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Scale Your <span className="text-primary">LinkedIn</span> Influence
            </h2>
            <p className="text-sm text-muted-foreground">
              Choose your operational engine and initialize your growth sequence.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-6 pb-8">
            {plans.filter(p => !p.isCustom).map((plan) => {
              const quantity = quantities[plan.id] || 1;
              const progressivePricing = calculateProgressiveTotal(plan.id, quantity, 0);

              return (
                <div key={plan.id} className="flex flex-col">
                  <div className="flex justify-center">
                    <Badge variant="default" className={`text-sm px-4 py-2 text-white rounded-b-none min-w-[130px] justify-center ${plan.id === 'rented' ? 'bg-[#16a34a] hover:bg-[#16a34a]' : plan.id === 'onetime' ? 'bg-[#dc2626] hover:bg-[#dc2626]' : 'bg-[#0d87f2] hover:bg-[#0d87f2]'}`}>
                      <Shield className="h-3 w-3 mr-1" />
                      {plan.safetyLabel}
                    </Badge>
                  </div>
                  <Card className={`flex flex-col flex-1 border-2 ${plan.id === 'rented' ? 'border-[#16a34a]' : plan.id === 'onetime' ? 'border-[#dc2626]' : 'border-[#0d87f2]'}`}>
                    <CardHeader>
                      <CardTitle className="text-xl">{plan.name}</CardTitle>
                      <CardDescription>{plan.description}</CardDescription>
                      <div className="mt-4">
                        <span className="text-4xl font-bold">
                          {plan.id === "onetime"
                            ? `$${(quantities[plan.id] || 1) * 499}`
                            : formatPriceCents(progressivePricing.totalCents)}
                        </span>
                        <span className="text-muted-foreground">/{plan.period}</span>
                      </div>
                    </CardHeader>
                    <CardContent className="flex-1 space-y-4">
                      <ul className="space-y-3">
                        {plan.features.map((feature, index) => (
                          <li key={index} className="flex items-start gap-2 text-sm">
                            <Check className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                    <CardFooter className="flex flex-col gap-3 mt-auto">
                      <div className="w-full flex items-center justify-between py-2 border-t border-border/40">
                        <span className="text-sm font-medium text-muted-foreground">Quantity</span>
                        <div className="flex items-center gap-3">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded hover:bg-muted border border-border/40"
                            onClick={() => setQuantities(q => ({ ...q, [plan.id]: Math.max(1, (q[plan.id] || 1) - 1) }))}
                            disabled={quantities[plan.id] <= 1}
                          >
                            <Minus className="h-4 w-4" />
                          </Button>
                          <span className="w-8 text-center text-lg font-bold">{quantities[plan.id] || 1}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded hover:bg-muted border border-border/40"
                            onClick={() => setQuantities(q => ({ ...q, [plan.id]: (q[plan.id] || 1) + 1 }))}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="w-full flex items-center justify-between">
                        <span className="text-sm font-medium text-muted-foreground">TOTAL</span>
                        <span className="text-lg font-bold">
                          {plan.id === "onetime"
                            ? `$${(quantities[plan.id] || 1) * 499}`
                            : `${formatPriceCents(progressivePricing.totalCents)}/mo`}
                        </span>
                      </div>

                      <Button
                        className="w-full text-white [&_svg]:text-white"
                        onClick={() => handleSubscribe(plan.id)}
                        disabled={loadingPlan !== null}
                      >
                        {loadingPlan === plan.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          plan.id === "owned" && trialEligible ? "Start 14-Day Free Trial" :
                            plan.id === "rented" ? "Subscribe Now" :
                              plan.id === "onetime" ? "Buy Now" : "Subscribe Now"
                        )}
                      </Button>
                      <p className={`text-xs text-muted-foreground text-center h-4 ${plan.hasTrial && trialEligible ? '' : 'invisible'}`}>
                        Cancel anytime. Credit card required.
                      </p>
                    </CardFooter>
                  </Card>
                </div>
              );
            })}

            {/* Custom Plan Card */}
            <div className="flex flex-col lg:col-span-3">
              <div className="flex justify-center">
                <Badge variant="default" className="text-sm px-4 py-2 text-white rounded-b-none bg-[#ca8a04] hover:bg-[#ca8a04]">
                  <Shield className="h-3 w-3 mr-1" />
                  Your Unlimited ROI!
                </Badge>
              </div>
              <Card className="flex flex-col flex-1 border-2 border-[#ca8a04]">
                <CardHeader>
                  <CardTitle className="text-xl">Custom Plan</CardTitle>
                  <CardDescription>Need more campaigns, custom automations, or advanced solutions for LinkedIn organic growth? Contact us for a tailored plan designed to fit your specific business goals and industry needs. Stand out with your own creative approach, without spam or any outbound outreach.</CardDescription>
                  <div className="mt-4">
                    <span className="text-4xl font-bold">Your Price</span>
                    <span className="text-muted-foreground">/Your KPI</span>
                  </div>
                </CardHeader>
                <CardContent className="flex-1">
                  <ul className="space-y-3 lg:grid lg:grid-cols-3 lg:gap-x-8 lg:gap-y-3 lg:space-y-0">
                    {plans.find(p => p.isCustom)?.features.map((feature, index) => (
                      <li key={index} className="flex items-start gap-2 text-sm">
                        <Check className="h-4 w-4 mt-0.5 text-primary flex-shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter className="flex flex-col gap-2 mt-auto">
                  <Button
                    className="w-full"
                    variant="outline"
                    onClick={() => window.open('mai' + 'lto:' + 'human' + '@' + 'warmlike' + '.com?subject=Custom%20Enterprise%20Plan%20Inquiry', '_blank')}
                  >
                    <Mail className="h-4 w-4 mr-2" />
                    Contact Us
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

