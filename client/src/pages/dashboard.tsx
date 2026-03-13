import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Zap, CheckCircle2, XCircle, Activity, TrendingUp,
  ExternalLink, CreditCard, UserCircle, ArrowRight, BarChart3,
  Play, Pause, FileText, Settings, ChevronRight, Building2,
  Sparkles, ChevronDown, Shield, Layers
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Link } from "wouter";
import { format } from "date-fns";
import { ReactionIcon } from "@/components/linkedin-reaction-icons";
import { SetupWizard } from "@/components/setup-wizard";
import { SetupGuideCard } from "@/components/setup-guide-card";
import { EmptyState } from "@/components/ui/empty-state";
import { getStatusBadgeVariant, getStatusLabel, getStatusBadgeClasses } from "@/lib/campaign-status";

type DashboardStats = {
  totalReactions: number;
  successfulReactions: number;
  failedReactions: number;
  activeCampaigns: number;
  chartData: Array<{ date: string; count: number }>;
  recentActivity: Array<{
    id: string;
    linkedinPostUrl: string | null;
    reactionType: string;
    success: boolean;
    reactedAt: Date;
    errorMessage: string | null;
  }>;
};

type Subscription = {
  id: string;
  plan: string;
  status: string;
  quantity?: number;
  currentPeriodEnd: string | null;
};

type OwnedLinkedinAccount = {
  id: string;
  displayName: string;
  accountType: string;
  status: string;
  maxUnits: number;
  usedUnits: number;
};

type Campaign = {
  id: string;
  name: string;
  status: string;
  reactionCount?: number;
};

type LinkedinPage = {
  id: string;
  pageName: string;
  isVerified?: boolean;
};

type EntitlementsData = {
  isAdmin?: boolean;
  aggregatedEntitlements?: {
    maxCampaigns: number;
    maxOwnedAccounts: number;
    maxRentedAccounts: number;
  };
  subscriptions?: Array<{ plan: string; quantity: number; status: string }>;
};

export default function Dashboard() {
  const { data: stats, isLoading } = useQuery<DashboardStats>({
    queryKey: ["/api/stats/summary"],
  });

  const { data: subscriptionsList } = useQuery<Subscription[]>({
    queryKey: ["/api/subscriptions"],
  });

  const { data: accounts } = useQuery<OwnedLinkedinAccount[]>({
    queryKey: ["/api/linkedin-accounts"],
  });

  const { data: campaigns } = useQuery<Campaign[]>({
    queryKey: ["/api/campaigns"],
  });

  const { data: pages } = useQuery<LinkedinPage[]>({
    queryKey: ["/api/linkedin-pages"],
  });

  const { data: entitlements } = useQuery<EntitlementsData>({
    queryKey: ["/api/subscription/entitlements"],
  });

  const activeSubscriptions = subscriptionsList?.filter(s => s.status === 'active' || s.status === 'trialing').length || 0;
  const ownedAccounts = accounts?.filter(a => (a.status === 'connected' || a.status === 'active') && a.accountType === 'owned').length || 0;
  const rentedAccounts = accounts?.filter(a => (a.status === 'connected' || a.status === 'active') && a.accountType === 'rented').length || 0;
  const totalAccountsCount = ownedAccounts + rentedAccounts;

  const totalSlots = accounts?.filter(a => a.status === 'connected' || a.status === 'active')
    .reduce((sum, a) => sum + (a.maxUnits || 4), 0) || 0;
  const usedSlots = accounts?.filter(a => a.status === 'connected' || a.status === 'active')
    .reduce((sum, a) => sum + (a.usedUnits || 0), 0) || 0;

  const verifiedPages = pages?.filter(p => p.isVerified).length || 0;
  const totalPages = pages?.length || 0;

  const activeCampaigns = campaigns?.filter(c => c.status === 'active').length || 0;
  const totalCampaigns = campaigns?.length || 0;

  const hasAccount = totalAccountsCount > 0;
  const hasPage = totalPages > 0;
  const hasCampaign = totalCampaigns > 0;
  const completedStepsCount = [hasAccount, hasPage, hasCampaign].filter(Boolean).length;
  const isSetupIncomplete = completedStepsCount < 3;

  const [isGuideDismissed, setIsGuideDismissed] = useState(() => {
    return sessionStorage.getItem('warmLike_setupGuideDismissed') === 'true';
  });

  const handleDismissGuide = () => {
    sessionStorage.setItem('warmLike_setupGuideDismissed', 'true');
    setIsGuideDismissed(true);
  };

  const isNewUser = !hasAccount && !hasCampaign;
  const [showSetupWizard, setShowSetupWizard] = useState(false);

  useEffect(() => {
    // Disable auto-popup for now as per user request
    /*
    const isWizardDismissed = sessionStorage.getItem('warmLike_setupWizardDismissed') === 'true';
    if (isNewUser && !isLoading && !isWizardDismissed) {
      setShowSetupWizard(true);
    }
    */
  }, [isNewUser, isLoading]);

  const handleWizardOpenChange = (open: boolean) => {
    if (!open) {
      sessionStorage.setItem('warmLike_setupWizardDismissed', 'true');
    }
    setShowSetupWizard(open);
  };

  return (
    <>
      {/* Setup Wizard */}
      <SetupWizard open={showSetupWizard} onOpenChange={handleWizardOpenChange} />
      <div className="p-4 lg:p-6 space-y-4">
        {/* Controls */}
        <div className="flex items-center justify-end gap-2">
          {isSetupIncomplete && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-2 text-xs bg-primary/5 border-primary/20 text-primary hover:bg-primary/10"
              onClick={() => setShowSetupWizard(true)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Setup Guide ({Math.round((completedStepsCount / 3) * 100)}%)
            </Button>
          )}

          <Badge variant="outline" className="h-8 px-3 border-border/60 bg-card text-xs font-semibold gap-2">
            <Shield className={`h-3.5 w-3.5 ${entitlements?.isAdmin ? 'text-primary' : 'text-muted-foreground'}`} />
            {entitlements?.isAdmin ? 'Admin' : activeSubscriptions > 0 ? 'Premium Member' : 'Standard Tier'}
          </Badge>
        </div>

        {/* Onboarding Alert */}
        {isSetupIncomplete && !isGuideDismissed && (
          <SetupGuideCard
            completedSteps={completedStepsCount}
            hasAccount={hasAccount}
            hasPage={hasPage}
            hasCampaign={hasCampaign}
            onDismiss={handleDismissGuide}
          />
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="border shadow-sm interactive" interactive>
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-primary/10">
                  <CreditCard className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Pricing Plan</p>
                  <p className="text-lg font-bold">
                    {entitlements?.subscriptions?.[0]?.plan || 'Free Access'}
                    <span className="text-xs text-muted-foreground font-normal ml-1">
                      {activeSubscriptions > 0 ? 'Active' : 'Free'}
                    </span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border shadow-sm interactive" interactive>
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-blue-500/10">
                  <UserCircle className="h-4 w-4 text-blue-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Profiles \u0026 Accounts</p>
                  <p className="text-lg font-bold">
                    {totalAccountsCount}
                    <span className="text-xs text-muted-foreground font-normal ml-1">({usedSlots}/{totalSlots} units)</span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border shadow-sm interactive" interactive>
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-purple-500/10">
                  <Building2 className="h-4 w-4 text-purple-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Connected Pages</p>
                  <p className="text-lg font-bold">
                    {verifiedPages}
                    <span className="text-xs text-muted-foreground font-normal ml-1">/ {totalPages}</span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border shadow-sm interactive" interactive>
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-amber-500/10">
                  <Zap className="h-4 w-4 text-amber-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Campaigns</p>
                  <p className="text-lg font-bold">
                    {activeCampaigns}
                    <span className="text-xs text-muted-foreground font-normal ml-1">/ {totalCampaigns}</span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Charts area */}
          <div className="lg:col-span-2 space-y-8">
            <Card className="card-premium overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between border-b border-border/40 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 rounded-md bg-primary/10">
                    <Activity className="h-4 w-4 text-primary" />
                  </div>
                  <CardTitle className="text-base font-bold tracking-tight">Recent Execution Flow</CardTitle>
                </div>
                <Select defaultValue="7">
                  <SelectTrigger className="h-8 w-32 text-xs bg-muted/50 border-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent className="p-6">
                {isLoading ? (
                  <Skeleton className="h-[240px] w-full rounded-lg" />
                ) : stats?.chartData && stats.chartData.length > 0 ? (
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={stats.chartData}>
                        <defs>
                          <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <XAxis
                          dataKey="date"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(value) => format(new Date(value), "MMM d")}
                          stroke="hsl(var(--muted-foreground))"
                        />
                        <YAxis
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                          stroke="hsl(var(--muted-foreground))"
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "hsl(var(--card))",
                            borderColor: "hsl(var(--border))",
                            borderRadius: "12px",
                            fontSize: "12px",
                            boxShadow: "0 10px 15px -3px rgb(0 0 0 / 0.1)"
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="count"
                          stroke="hsl(var(--primary))"
                          strokeWidth={2.5}
                          fillOpacity={1}
                          fill="url(#colorCount)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState icon={Activity} title="No flow data yet" description="Initiate campaigns to track metrics" compact className="h-[240px]" />
                )}
              </CardContent>
            </Card>

            <Card className="card-premium">
              <CardHeader className="flex flex-row items-center justify-between border-b border-border/40 px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="p-1.5 rounded-md bg-amber-500/10">
                    <Zap className="h-4 w-4 text-amber-500" />
                  </div>
                  <CardTitle className="text-base font-bold tracking-tight">Active Campaigns</CardTitle>
                </div>
                <Link href="/campaigns">
                  <Button variant="ghost" size="sm" className="h-8 text-xs gap-2 text-muted-foreground hover:text-primary">
                    View All <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                {campaigns && campaigns.length > 0 ? (
                  <Table>
                    <TableHeader className="bg-muted/30">
                      <TableRow>
                        <TableHead className="py-3 font-semibold text-xs uppercase tracking-wider h-auto pl-6">Campaign</TableHead>
                        <TableHead className="py-3 font-semibold text-xs uppercase tracking-wider h-auto">Status</TableHead>
                        <TableHead className="py-3 font-semibold text-xs uppercase tracking-wider h-auto text-right pr-6">Activity</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campaigns.slice(0, 4).map((campaign) => (
                        <TableRow key={campaign.id} className="hover:bg-muted/40 transition-colors border-border/20">
                          <TableCell className="py-4 pl-6 font-medium text-sm">{campaign.name}</TableCell>
                          <TableCell className="py-4">
                            <Badge variant={getStatusBadgeVariant(campaign.status)} className={`text-[10px] font-bold ${getStatusBadgeClasses(campaign.status)}`}>
                              {getStatusLabel(campaign.status)}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-4 text-right pr-6 text-sm font-semibold text-muted-foreground">
                            {campaign.reactionCount || 0} <span className="text-[10px] font-normal uppercase ml-1">total</span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <EmptyState icon={Layers} title="Workspace Empty" description="Your active campaigns will appear here" compact />
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right sidebar area */}
          <div className="space-y-8">
            <Card className="card-premium">
              <CardHeader className="px-6 py-4 border-b border-border/40">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Quick Actions
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2">
                {/* Contextual Primary Action */}
                {!hasAccount && (
                  <Link href="/own-accounts" className="block">
                    <Button className="w-full justify-between h-11 bg-primary text-primary-foreground hover:bg-primary/90 group shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <UserCircle className="h-4 w-4" />
                        <span className="text-sm font-medium">Connect First Account</span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </Button>
                  </Link>
                )}
                {hasAccount && !hasPage && (
                  <Link href="/page-ads" className="block">
                    <Button className="w-full justify-between h-11 bg-primary text-primary-foreground hover:bg-primary/90 group shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <Building2 className="h-4 w-4" />
                        <span className="text-sm font-medium">Add Company Page</span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </Button>
                  </Link>
                )}
                {hasAccount && hasPage && verifiedPages < totalPages && (
                  <Link href="/page-ads" className="block">
                    <Button className="w-full justify-between h-11 bg-amber-500 text-white hover:bg-amber-600 group shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <Shield className="h-4 w-4" />
                        <span className="text-sm font-medium">Verify Page Admin</span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </Button>
                  </Link>
                )}
                {hasAccount && (hasPage ? verifiedPages === totalPages : true) && (
                  <Link href="/campaigns" className="block">
                    <Button variant={hasCampaign ? "outline" : "default"} className={`w-full justify-between h-11 group ${!hasCampaign ? "shadow-sm" : "border-border/40 hover:border-primary/50 hover:bg-primary/5"}`}>
                      <div className="flex items-center gap-2.5">
                        <Play className={`h-4 w-4 ${hasCampaign ? "text-primary" : ""}`} />
                        <span className="text-sm font-medium">New Campaign</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                    </Button>
                  </Link>
                )}

                {/* Secondary Actions */}
                {hasAccount && (
                  <Link href="/own-accounts" className="block">
                    <Button variant="outline" className="w-full justify-between h-11 border-border/40 hover:border-blue-500/50 hover:bg-blue-50/10 group">
                      <div className="flex items-center gap-2.5">
                        <UserCircle className="h-4 w-4 text-blue-500" />
                        <span className="text-sm font-medium">Manage Profiles</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                    </Button>
                  </Link>
                )}
                <Link href="/statistics" className="block">
                  <Button variant="outline" className="w-full justify-between h-11 border-border/40 hover:border-purple-500/50 hover:bg-purple-50/10 group">
                    <div className="flex items-center gap-2.5">
                      <BarChart3 className="h-4 w-4 text-purple-500" />
                      <span className="text-sm font-medium">Full Analytics</span>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <Card className="card-premium">
              <CardHeader className="px-6 py-4 border-b border-border/40">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <History className="h-4 w-4 text-primary" />
                  Recent Actions
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ScrollArea className="h-[300px]">
                  {isLoading ? (
                    <div className="p-4 space-y-3">
                      {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 w-full" />)}
                    </div>
                  ) : stats?.recentActivity && stats.recentActivity.length > 0 ? (
                    <div className="p-2">
                      {stats.recentActivity.slice(0, 8).map((activity) => (
                        <div key={activity.id} className="flex items-center justify-between p-3 rounded-lg hover:bg-muted/40 transition-colors">
                          <div className="flex items-center gap-3">
                            <div className="p-1.5 rounded-lg bg-card border border-border/40">
                              <ReactionIcon type={activity.reactionType} className="h-3.5 w-3.5" />
                            </div>
                            <div className="flex flex-col">
                              <span className="text-xs font-semibold capitalize">{activity.reactionType}</span>
                              <span className="text-[10px] text-muted-foreground">{format(new Date(activity.reactedAt), 'HH:mm:ss')}</span>
                            </div>
                          </div>
                          {activity.success ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-destructive" />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 text-center text-muted-foreground text-xs italic">
                      No recent actions detected
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>


          </div>
        </div>
      </div>
    </>
  );
}

function History(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}

