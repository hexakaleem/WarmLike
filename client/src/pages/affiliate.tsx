import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Gift, Copy, Check, Users, DollarSign, TrendingUp, RefreshCw, ExternalLink, Activity, Wallet, CreditCard, Link as LinkIcon, AlertCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect } from "react";
import type { Affiliate, Referral, AffiliateCommission } from "@shared/schema";

interface AffiliateData {
  affiliate: Affiliate | null;
  mlmRates: Record<1 | 2 | 3, number>;
  referrals: Referral[];
  commissions: AffiliateCommission[];
  payouts: any[];
}

export default function AffiliatePage() {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [affiliateCodeInput, setAffiliateCodeInput] = useState("");
  const [paypalEmail, setPaypalEmail] = useState("");

  const { data: affiliateData, isLoading, refetch } = useQuery<AffiliateData>({
    queryKey: ["/api/affiliate"],
  });

  useEffect(() => {
    if (affiliateData?.affiliate?.affiliateCode) {
      setAffiliateCodeInput(affiliateData.affiliate.affiliateCode);
    }
    if (affiliateData?.affiliate?.paypalEmail) {
      setPaypalEmail(affiliateData.affiliate.paypalEmail);
    }
  }, [affiliateData]);

  const createAffiliateMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/affiliate", {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate"] });
      toast({
        title: "Welcome to the Affiliate Program!",
        description: "Your referral link is now ready to share.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to join affiliate program",
      });
    },
  });

  const updateAffiliateCodeMutation = useMutation({
    mutationFn: async (code: string) => {
      return apiRequest("PATCH", "/api/affiliate/code", { affiliateCode: code });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate"] });
      toast({
        title: "Referral code updated",
        description: "Your new referral code is now active.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to update referral code",
      });
    },
  });

  const updatePaypalMutation = useMutation({
    mutationFn: async (email: string) => {
      return apiRequest("PATCH", "/api/affiliate/paypal", { paypalEmail: email });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate"] });
      toast({
        title: "PayPal email updated",
        description: "Your payout email has been saved.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to update PayPal email",
      });
    },
  });

  const requestPayoutMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/affiliate/request-payout", {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate"] });
      toast({
        title: "Payout requested",
        description: "Your payout request has been submitted for processing.",
      });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message || "Failed to request payout",
      });
    },
  });

  const copyLink = () => {
    if (affiliateData?.affiliate?.affiliateCode) {
      const link = `https://warmlike.com/ref/${affiliateData.affiliate.affiliateCode}`;
      navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({
        title: "Link copied!",
        description: "Share this link to earn commissions.",
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-lg text-muted-foreground">Loading affiliate program...</div>
      </div>
    );
  }

  const isAffiliate = !!affiliateData?.affiliate;

  return (
    <div className="p-4 lg:p-6 space-y-4">
      {!isAffiliate ? (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold tracking-tight">Affiliate Program</h2>
            <p className="text-sm text-muted-foreground">Earn lifetime commissions with our 3-tier referral system.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="border shadow-sm">
              <CardHeader className="p-4 pb-2">
                <div className="flex items-center gap-2 mb-1">
                  <div className="p-1.5 rounded-md bg-amber-500/10">
                    <Gift className="h-4 w-4 text-amber-600" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-600">Level 1</span>
                </div>
                <div className="text-2xl font-bold">15%</div>
                <CardDescription className="text-xs">Direct referrals</CardDescription>
              </CardHeader>
            </Card>
            <Card className="border shadow-sm">
              <CardHeader className="p-4 pb-2">
                <div className="flex items-center gap-2 mb-1">
                  <div className="p-1.5 rounded-md bg-blue-500/10">
                    <Users className="h-4 w-4 text-blue-600" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-600">Level 2</span>
                </div>
                <div className="text-2xl font-bold">10%</div>
                <CardDescription className="text-xs">Second generation</CardDescription>
              </CardHeader>
            </Card>
            <Card className="border shadow-sm">
              <CardHeader className="p-4 pb-2">
                <div className="flex items-center gap-2 mb-1">
                  <div className="p-1.5 rounded-md bg-zinc-500/10">
                    <TrendingUp className="h-4 w-4 text-zinc-600" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-600">Level 3</span>
                </div>
                <div className="text-2xl font-bold">5%</div>
                <CardDescription className="text-xs">Third generation</CardDescription>
              </CardHeader>
            </Card>
          </div>

          <div className="flex justify-center pt-4">
            <Button
              size="sm"
              onClick={() => createAffiliateMutation.mutate()}
              disabled={createAffiliateMutation.isPending}
              className="text-xs h-9 font-bold px-6"
              data-testid="button-join-affiliate"
            >
              {createAffiliateMutation.isPending ? "Joining..." : "Activate Affiliate Account"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* KPI Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-emerald-500/10">
                    <Wallet className="h-4 w-4 text-emerald-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Total Earned</p>
                    <p className="text-lg font-bold">${((affiliateData?.affiliate?.totalEarnings || 0) / 100).toFixed(2)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-amber-500/10">
                    <Activity className="h-4 w-4 text-amber-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Pending</p>
                    <p className="text-lg font-bold">${((affiliateData?.affiliate?.pendingEarnings || 0) / 100).toFixed(2)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border shadow-sm interactive" interactive>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-md bg-blue-500/10">
                    <Users className="h-4 w-4 text-blue-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Referrals</p>
                    <p className="text-lg font-bold">{affiliateData?.affiliate?.totalReferrals || 0}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Settings Column */}
            <div className="space-y-4">
              {/* Referral Link */}
              <Card className="border shadow-sm">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-base font-medium flex items-center gap-2">
                    <LinkIcon className="h-4 w-4 text-primary" />
                    Referral Link
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3">
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={`https://warmlike.com/ref/${affiliateData?.affiliate?.affiliateCode}`}
                      className="h-8 text-xs font-mono bg-muted/50"
                    />
                    <Button onClick={copyLink} size="sm" variant="outline" className="h-8 w-8 px-0 shrink-0">
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Custom Code</label>
                    <div className="flex gap-2">
                      <Input
                        value={affiliateCodeInput}
                        onChange={(e) => setAffiliateCodeInput(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))}
                        placeholder="yourcode"
                        maxLength={20}
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        onClick={() => updateAffiliateCodeMutation.mutate(affiliateCodeInput)}
                        disabled={updateAffiliateCodeMutation.isPending || affiliateCodeInput === affiliateData?.affiliate?.affiliateCode}
                        className="h-8 text-xs"
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Payout Settings */}
              <Card className="border shadow-sm">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-base font-medium flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-primary" />
                    Payouts
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">PayPal Email</label>
                    <div className="flex gap-2">
                      <Input
                        type="email"
                        value={paypalEmail}
                        onChange={(e) => setPaypalEmail(e.target.value)}
                        placeholder="your@paypal.com"
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        onClick={() => updatePaypalMutation.mutate(paypalEmail)}
                        disabled={updatePaypalMutation.isPending || paypalEmail === (affiliateData?.affiliate?.paypalEmail || "")}
                        className="h-8 text-xs"
                      >
                        Save
                      </Button>
                    </div>
                  </div>

                  {(affiliateData?.affiliate?.pendingEarnings || 0) >= 2500 && affiliateData?.affiliate?.paypalEmail ? (
                    <Button
                      onClick={() => requestPayoutMutation.mutate()}
                      disabled={requestPayoutMutation.isPending}
                      className="w-full h-8 text-xs"
                    >
                      {requestPayoutMutation.isPending ? "Requesting..." : `Request Payout ($${((affiliateData?.affiliate?.pendingEarnings || 0) / 100).toFixed(2)})`}
                    </Button>
                  ) : (
                    <div className="flex items-center gap-2 p-2 rounded bg-muted/30 text-xs text-muted-foreground">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Min. payout $25.00</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* History Column */}
            <div className="lg:col-span-2">
              <Card className="border shadow-sm h-full">
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-medium">Commission History</CardTitle>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => refetch()}
                      className="h-8 w-8 text-muted-foreground"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {affiliateData?.commissions && affiliateData.commissions.length > 0 ? (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent border-border/50">
                          <TableHead className="h-9 text-xs pl-4">Amount</TableHead>
                          <TableHead className="h-9 text-xs">Rate</TableHead>
                          <TableHead className="h-9 text-xs">Status</TableHead>
                          <TableHead className="h-9 text-xs text-right pr-4">Date</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {affiliateData.commissions.slice(0, 10).map((commission) => (
                          <TableRow key={commission.id} className="hover:bg-muted/40 even:bg-muted/10 border-border/50">
                            <TableCell className="py-2.5 text-xs font-semibold pl-4">
                              ${(commission.commissionAmount / 100).toFixed(2)}
                            </TableCell>
                            <TableCell className="py-2.5 text-xs text-muted-foreground">
                              {commission.commissionRate}
                            </TableCell>
                            <TableCell className="py-2.5">
                              <Badge variant={commission.status === "paid" ? "default" : "secondary"} className="h-5 px-1.5 py-0 text-[10px]">
                                {commission.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-2.5 text-xs text-muted-foreground text-right pr-4">
                              {new Date(commission.createdAt).toLocaleDateString()}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <div className="p-8 text-center text-muted-foreground text-xs">
                      No commissions yet. Share your link to start earning!
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
