import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useSubscription } from "@/hooks/use-subscription";
import { UpgradeGate } from "@/components/upgrade-gate";
import { PricingModal } from "@/components/pricing-modal";
import { ReactionIcon } from "@/components/linkedin-reaction-icons";
import { Activity, Users, MessageSquare, BarChart3, RefreshCw, Layers, Zap, TrendingUp, History, Info, Clock, Calendar, ChevronLeft, ChevronRight, CheckCircle2, XCircle, ExternalLink } from "lucide-react";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { format, subDays, addDays, isToday, isFuture } from "date-fns";

interface ReactionStats {
  total: number;
  successful: number;
  failed: number;
  campaigns?: number;
}

interface ChartDataItem {
  date: string;
  count: number;
  successful?: number;
  failed?: number;
}

interface SummaryStats {
  totalReactions: number;
  successfulReactions: number;
  failedReactions: number;
  activeCampaigns: number;
  followers: number;
  visitors: number;
  leads: number;
  chartData: ChartDataItem[];
}

interface ReactionLog {
  id: string;
  campaignId: string;
  linkedinPostId: string;
  linkedinPostUrl?: string;
  reactionType: string;
  success: boolean;
  errorMessage?: string;
  reactedAt: string;
}

interface HourlyBreakdown {
  hour: number;
  count: number;
  successful: number;
  failed: number;
}

interface DailyReaction {
  id: string;
  campaignName: string;
  postUrl: string | null;
  reactionType: string;
  success: boolean;
  errorMessage: string | null;
  reactedAt: string;
}

interface DailyStats {
  date: string;
  summary: {
    total: number;
    successful: number;
    failed: number;
  };
  hourlyBreakdown: HourlyBreakdown[];
  reactions: DailyReaction[];
}

export default function Statistics() {
  const [dateRange, setDateRange] = useState("30");
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [showPricingModal, setShowPricingModal] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isActive } = useSubscription();

  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!isActive) {
        setShowPricingModal(true);
        throw new Error("Subscription required");
      }
      await apiRequest("POST", "/api/stats/sync");
    },
    onSuccess: () => {
      toast({
        title: "Synchronization complete",
        description: "Your LinkedIn statistics and leads have been updated.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/stats/summary"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Sync failed",
        description: error.message,
        variant: "destructive",
      });
    }
  });

  const { data: logs, isLoading: isLoadingLogs } = useQuery<ReactionLog[]>({
    queryKey: ["/api/reaction-logs"],
  });

  const { data: stats } = useQuery<ReactionStats>({
    queryKey: ["/api/reaction-logs/stats", { days: dateRange }],
  });

  const { data: chartStats, isLoading: isLoadingChart } = useQuery<SummaryStats>({
    queryKey: ["/api/stats/summary", { days: dateRange }],
  });

  const { data: dailyStats, isLoading: isLoadingDaily } = useQuery<DailyStats>({
    queryKey: ["/api/stats/daily", selectedDateStr],
    queryFn: async () => {
      const res = await fetch(`/api/stats/daily/${selectedDateStr}`);
      if (!res.ok) throw new Error("Failed to fetch daily stats");
      return res.json();
    },
  });

  const transformedChartData = chartStats?.chartData?.map((item: any) => ({
    date: item.date,
    reactions: item.count,
  })) || [];

  const totalReactions = stats?.total || 0;
  const successfulReactions = stats?.successful || 0;
  const successRate = totalReactions ? Math.round((successfulReactions / totalReactions) * 100) : 0;
  const recentLogs = logs?.slice(0, 10) || [];

  return (
    <div className="p-4 lg:p-6 space-y-4">
      {!isActive && (
        <UpgradeGate
          feature="Advanced Analytics"
          description="You can view your basic performance metrics in free mode. Subscribe for real-time synchronization and deeper campaign insights."
          variant="banner"
        />
      )}
      {/* Controls */}
      <div className="flex items-center justify-end gap-2">
        <Select value={dateRange} onValueChange={setDateRange}>
          <SelectTrigger className="w-32 h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="14">Last 14 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>

        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-2 text-xs"
          onClick={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
          {syncMutation.isPending ? 'Syncing...' : 'Sync'}
        </Button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Campaigns */}
        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-emerald-500/10">
                <Layers className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Active Campaigns</p>
                <p className="text-lg font-bold">{chartStats?.activeCampaigns || 0}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Reactions */}
        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-blue-500/10">
                <Zap className="h-4 w-4 text-blue-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Total Reactions</p>
                <p className="text-lg font-bold">
                  {successfulReactions}
                  <span className="text-xs text-muted-foreground font-normal ml-1">/ {totalReactions}</span>
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Followers */}
        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-indigo-500/10">
                <Users className="h-4 w-4 text-indigo-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Page Followers</p>
                <p className="text-lg font-bold">{(chartStats?.followers || 0).toLocaleString()}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Visitors */}
        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-orange-500/10">
                <TrendingUp className="h-4 w-4 text-orange-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Page Visitors</p>
                <p className="text-lg font-bold">{(chartStats?.visitors || 0).toLocaleString()}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Leads */}
        <Card className="border shadow-sm interactive" interactive>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-amber-500/10">
                <MessageSquare className="h-4 w-4 text-amber-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">New Leads</p>
                <p className="text-lg font-bold">{chartStats?.leads || 0}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts & Activity Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Reaction Chart */}
        <Card className="lg:col-span-2 border shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base font-medium">Reaction Activity</CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            {isLoadingChart ? (
              <Skeleton className="h-[300px] w-full rounded-lg" />
            ) : transformedChartData.length > 0 ? (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={transformedChartData}>
                    <defs>
                      <linearGradient id="colorReactions" x1="0" y1="0" x2="0" y2="1">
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
                      allowDecimals={false}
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
                      dataKey="reactions"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorReactions)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground border-2 border-dashed border-border/50 rounded-xl">
                <div className="text-center">
                  <BarChart3 className="h-10 w-10 mx-auto opacity-20 mb-3" />
                  <p>No activity recorded in this period</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Stats / Info */}
        <div className="space-y-6">
          <Card className="border shadow-sm">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-base font-medium flex items-center gap-2">
                <Info className="h-4 w-4 text-primary" />
                Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-3">
              <div className="flex justify-between items-center py-2 border-b border-border/20">
                <span className="text-xs text-muted-foreground">Total Successes</span>
                <span className="text-sm font-semibold text-primary">{successfulReactions.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-border/20">
                <span className="text-xs text-muted-foreground">Failed Attempts</span>
                <span className="text-sm font-semibold text-destructive">{(totalReactions - successfulReactions).toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center py-2">
                <span className="text-xs text-muted-foreground">Success Rate</span>
                <span className="text-sm font-semibold text-blue-600">{successRate}%</span>
              </div>
            </CardContent>
          </Card>


        </div>
      </div>

      {/* Daily Breakdown Section */}
      <Card className="border shadow-sm">
        <CardHeader className="p-4 pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Daily Breakdown
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => setSelectedDate(subDays(selectedDate, 1))}
                data-testid="button-prev-day"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-muted/50 rounded-md min-w-[140px] justify-center">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-sm font-medium" data-testid="text-selected-date">
                  {isToday(selectedDate) ? "Today" : format(selectedDate, "MMM d, yyyy")}
                </span>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                disabled={isFuture(addDays(selectedDate, 1))}
                data-testid="button-next-day"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          {isLoadingDaily ? (
            <Skeleton className="h-[200px] w-full rounded-lg" />
          ) : dailyStats ? (
            <div className="space-y-4">
              {/* Summary Stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-muted/30 rounded-lg text-center">
                  <p className="text-2xl font-bold text-primary" data-testid="text-daily-total">{dailyStats.summary.total}</p>
                  <p className="text-xs text-muted-foreground">Total Reactions</p>
                </div>
                <div className="p-3 bg-emerald-500/10 rounded-lg text-center">
                  <p className="text-2xl font-bold text-emerald-600" data-testid="text-daily-successful">{dailyStats.summary.successful}</p>
                  <p className="text-xs text-muted-foreground">Successful</p>
                </div>
                <div className="p-3 bg-destructive/10 rounded-lg text-center">
                  <p className="text-2xl font-bold text-destructive" data-testid="text-daily-failed">{dailyStats.summary.failed}</p>
                  <p className="text-xs text-muted-foreground">Failed</p>
                </div>
              </div>

              {/* Hourly Chart */}
              {dailyStats.hourlyBreakdown.some(h => h.count > 0) ? (
                <div className="h-[180px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyStats.hourlyBreakdown}>
                      <XAxis
                        dataKey="hour"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(h) => `${h}:00`}
                        stroke="hsl(var(--muted-foreground))"
                        interval={2}
                      />
                      <YAxis
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                        stroke="hsl(var(--muted-foreground))"
                        allowDecimals={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: "8px",
                          fontSize: "11px",
                        }}
                        labelFormatter={(h) => `${h}:00 - ${h}:59`}
                        formatter={(value: number, name: string) => [value, name === 'successful' ? 'Successful' : 'Failed']}
                      />
                      <Bar dataKey="successful" stackId="a" fill="hsl(var(--primary))" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="failed" stackId="a" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[180px] flex items-center justify-center text-muted-foreground border-2 border-dashed border-border/50 rounded-xl">
                  <div className="text-center">
                    <Clock className="h-8 w-8 mx-auto opacity-20 mb-2" />
                    <p className="text-sm">No reactions on this day</p>
                  </div>
                </div>
              )}

              {/* Reaction Details Table */}
              {dailyStats.reactions.length > 0 && (
                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/30">
                      <TableRow>
                        <TableHead className="text-xs h-9 pl-4">Time</TableHead>
                        <TableHead className="text-xs h-9">Campaign</TableHead>
                        <TableHead className="text-xs h-9">Type</TableHead>
                        <TableHead className="text-xs h-9">Status</TableHead>
                        <TableHead className="text-xs h-9 text-right pr-4">Post</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dailyStats.reactions.slice(0, 20).map((reaction) => (
                        <TableRow key={reaction.id} className="text-sm hover:bg-muted/40 transition-colors [&>td]:py-2 [&>td]:align-middle">
                          <TableCell className="pl-4 text-xs text-muted-foreground">
                            {format(new Date(reaction.reactedAt), "HH:mm:ss")}
                          </TableCell>
                          <TableCell className="text-xs font-medium max-w-[150px] truncate">
                            {reaction.campaignName}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <ReactionIcon type={reaction.reactionType} className="h-3 w-3" />
                              <span className="text-xs capitalize">{reaction.reactionType}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            {reaction.success ? (
                              <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-200 text-[10px] px-1.5 py-0 h-5 gap-1">
                                <CheckCircle2 className="h-2.5 w-2.5" />
                                Success
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20 text-[10px] px-1.5 py-0 h-5 gap-1" title={reaction.errorMessage || undefined}>
                                <XCircle className="h-2.5 w-2.5" />
                                Failed
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right pr-4">
                            {reaction.postUrl ? (
                              <a
                                href={reaction.postUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                data-testid={`link-post-${reaction.id}`}
                              >
                                View <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {dailyStats.reactions.length > 20 && (
                    <div className="p-2 text-center text-xs text-muted-foreground bg-muted/20 border-t">
                      Showing 20 of {dailyStats.reactions.length} reactions
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="h-[200px] flex items-center justify-center text-muted-foreground">
              <p className="text-sm">Select a date to view breakdown</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Activity Table */}
      <Card className="border shadow-sm">
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-base font-medium">Recent Activity</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoadingLogs ? (
            <div className="p-6 space-y-4">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : recentLogs.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-background">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-xs h-9 pl-4">Type</TableHead>
                    <TableHead className="text-xs h-9">Post</TableHead>
                    <TableHead className="text-xs h-9">Status</TableHead>
                    <TableHead className="text-xs h-9 text-right pr-4">Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentLogs.map((log) => (
                    <TableRow key={log.id} className="text-sm hover:bg-muted/40 even:bg-muted/10 transition-colors [&>td]:py-2.5 [&>td]:align-middle">
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-2">
                          <ReactionIcon type={log.reactionType} className="h-3.5 w-3.5" />
                          <span className="text-xs capitalize">{log.reactionType}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <a
                          href={`https://www.linkedin.com/feed/update/${log.linkedinPostId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary hover:underline truncate max-w-[180px] inline-block"
                          title={log.linkedinPostId}
                        >
                          {log.linkedinPostId}
                        </a>
                      </TableCell>
                      <TableCell>
                        {log.success ? (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-200 text-[10px] px-1.5 py-0 h-5">
                            Success
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20 text-[10px] px-1.5 py-0 h-5">
                            Failed
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground pr-4">
                        {format(new Date(log.reactedAt), "MMM d, HH:mm")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="p-12 text-center text-muted-foreground border-t border-border/20">
              <History className="h-10 w-10 mx-auto opacity-10 mb-2" />
              <p className="text-sm">No recent activity detected.</p>
            </div>
          )}
        </CardContent>
      </Card>
      {showPricingModal && (
        <PricingModal
          isOpen={showPricingModal}
          onOpenChange={setShowPricingModal}
          featureName="Advanced Analytics"
          description="View your performance and reaction history. Upgrade for real-time synchronization and deeper insights."
        />
      )}
    </div>
  );
}
