import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useState, useMemo, Fragment } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Users, Server, CheckCircle, XCircle, Plus, Shield, DollarSign, TrendingUp, Wallet,
  Trash2, ChevronDown, ExternalLink, Clock, Filter, Building2, LinkIcon, Search,
  Activity, BarChart3, Download, RefreshCw, AlertCircle, Eye, UserCog, Zap,
  CreditCard, Calendar, Mail, Globe, AlertTriangle, Check, Play, Pause
} from "lucide-react";
import { PlanManagement } from "@/components/Admin/PlanManagement";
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
import { format } from "date-fns";
import type { User, Affiliate, AffiliatePayout, Campaign, Filter as FilterType, LinkedinPage, Feed } from "@shared/schema";
import { getStatusBadgeVariant, getStatusLabel, getStatusBadgeClasses } from "@/lib/campaign-status";

interface AffiliateWithUser extends Affiliate {
  user?: { username: string; email: string };
}

interface AffiliateStats {
  totalAffiliates: number;
  totalReferrals: number;
  totalCommissions: string;
  pendingPayouts: string;
}

interface PayoutWithAffiliate extends AffiliatePayout {
  affiliate?: AffiliateWithUser;
}

// Extended admin stats interface
interface AdminStats {
  totalOwnedAccounts: number;
  totalRentedAccounts: number;
  totalUsers?: number;
  activeUsers?: number;
  totalCampaigns?: number;
  activeCampaigns?: number;
  totalSubscriptions?: number;
  activeSubscriptions?: number;
  monthlyRevenue?: number;
  totalReactions?: number;
}

// User with subscription info for admin view
interface AdminUser extends User {
  subscriptions?: Array<{ plan: string; status: string; quantity: number }>;
  campaignCount?: number;
  accountCount?: number;
  lastActive?: string;
}

// Campaign with user info for admin view
interface AdminCampaign extends Campaign {
  user?: { email: string; username?: string };
  account?: { displayName: string };
  reactionCount?: number;
  feed?: { name: string };
}

// Extended types for pending requests with campaign details
interface PendingRentedRequest {
  id: string;
  userId: string;
  campaignId: string | null;
  feedId: string | null;
  filterId: string | null;
  linkedinPageId: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  user?: { email: string; username?: string; firstName?: string };
  campaign?: Campaign & {
    filter?: FilterType;
    feed?: Feed;
  };
  page?: LinkedinPage;
  feed?: Feed;
  filter?: FilterType;
}

export default function AdminDashboard() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [showImportAccountModal, setShowImportAccountModal] = useState(false);
  const [importUnipileId, setImportUnipileId] = useState("");
  const [importNotes, setImportNotes] = useState("");
  const [importPreview, setImportPreview] = useState<{
    displayName: string;
    profileUrl: string | null;
    personUrn: string | null;
    headline: string | null;
    isLinkedIn: boolean;
    alreadyInPool: boolean;
    alreadyLinkedToUser: boolean;
    canAdd: boolean;
  } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [showApproveModal, setShowApproveModal] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [showPayoutModal, setShowPayoutModal] = useState<string | null>(null);
  const [payoutNotes, setPayoutNotes] = useState("");
  const [expandedRequests, setExpandedRequests] = useState<Set<string>>(new Set());

  // Pagination states for large tables
  const [affiliatesPage, setAffiliatesPage] = useState(1);
  const affiliatesPerPage = 25;

  // New states for enhanced admin features
  const [usersPage, setUsersPage] = useState(1);
  const usersPerPage = 20;
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "admin" | "subscribed" | "free">("all");

  const [campaignsPage, setCampaignsPage] = useState(1);
  const campaignsPerPage = 20;
  const [campaignSearch, setCampaignSearch] = useState("");
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<"all" | "active" | "paused" | "pending">("all");

  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [showUserModal, setShowUserModal] = useState(false);

  // Feed & Filter detail modal states
  const [showFeedDetailModal, setShowFeedDetailModal] = useState(false);
  const [selectedFeedDetail, setSelectedFeedDetail] = useState<Feed | null>(null);
  const [showFilterDetailModal, setShowFilterDetailModal] = useState(false);
  const [selectedFilterDetail, setSelectedFilterDetail] = useState<FilterType | null>(null);

  const toggleRequestExpanded = (requestId: string) => {
    setExpandedRequests(prev => {
      const newSet = new Set(prev);
      if (newSet.has(requestId)) {
        newSet.delete(requestId);
      } else {
        newSet.add(requestId);
      }
      return newSet;
    });
  };

  // Check if user is admin
  const { data: currentUser, isLoading: userLoading } = useQuery<User>({
    queryKey: ["/api/auth/me"],
  });

  useEffect(() => {
    if (!userLoading && currentUser && !currentUser.isAdmin) {
      toast({
        title: "Access Denied",
        description: "You do not have permission to access this page",
        variant: "destructive",
      });
      setLocation("/dashboard");
    }
  }, [currentUser, userLoading, setLocation, toast]);

  // Handle OAuth redirect after account connection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('connected') === 'true') {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      toast({
        title: "Success",
        description: "Page-only account connected successfully",
      });
      // Clean up URL
      window.history.replaceState({}, '', '/app-console-ops');
    } else if (params.get('error') === 'true') {
      toast({
        title: "Connection Failed",
        description: "Failed to connect page-only account",
        variant: "destructive",
      });
      // Clean up URL
      window.history.replaceState({}, '', '/app-console-ops');
    }
  }, [toast]);

  // Fetch admin stats
  const { data: stats, isLoading: statsLoading } = useQuery<AdminStats>({
    queryKey: ["/api/admin/stats"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch all users for admin management
  const { data: allUsers = [], isLoading: usersLoading } = useQuery<AdminUser[]>({
    queryKey: ["/api/admin/users"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch all campaigns for admin view
  const { data: allCampaigns = [], isLoading: campaignsLoading } = useQuery<AdminCampaign[]>({
    queryKey: ["/api/admin/campaigns"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch virtual accounts pool
  const { data: virtualAccounts = [] } = useQuery<any[]>({
    queryKey: ["/api/admin/virtual-accounts"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch virtual accounts pool
  const { data: rentedAccounts = [] } = useQuery<any[]>({
    queryKey: ["/api/admin/rented-accounts"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch pending rented requests
  const { data: pendingRentedRequests = [] } = useQuery<PendingRentedRequest[]>({
    queryKey: ["/api/admin/rented-account-requests"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch pending change requests - explicitly check currentUser exists and isAdmin
  const { data: pendingChangeRequests = [], refetch: refetchChangeRequests, isLoading: changeRequestsLoading, error: changeRequestsError } = useQuery<any[]>({
    queryKey: ["/api/admin/pending-campaign-change-requests"],
    enabled: !userLoading && currentUser?.isAdmin === true,
  });

  // Fetch affiliate stats
  const { data: affiliateStats } = useQuery<AffiliateStats>({
    queryKey: ["/api/admin/affiliate-stats"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch all affiliates
  const { data: affiliates = [] } = useQuery<AffiliateWithUser[]>({
    queryKey: ["/api/admin/affiliates"],
    enabled: currentUser?.isAdmin === true,
  });

  // Fetch pending payouts
  const { data: pendingPayouts = [] } = useQuery<PayoutWithAffiliate[]>({
    queryKey: ["/api/admin/affiliate-payouts/pending"],
    enabled: currentUser?.isAdmin === true,
  });

  // Add Virtual Account mutation
  const addAccountMutation = useMutation({
    mutationFn: async (data: any) => {
      return await apiRequest("POST", "/api/admin/rented-accounts", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/rented-accounts"] });
      setShowAddAccountModal(false);
      toast({
        title: "Success",
        description: "Page-Only Account added to pool",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Import account from external provider mutation
  const importFromProviderMutation = useMutation({
    mutationFn: async (data: { unipileAccountId: string; notes?: string }) => {
      return await apiRequest("POST", "/api/admin/virtual-accounts/from-external", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      setShowImportAccountModal(false);
      setImportUnipileId("");
      setImportNotes("");
      setImportPreview(null);
      toast({
        title: "Success",
        description: "Account imported and added to pool",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Preview external account before importing
  const previewProviderAccount = async () => {
    if (!importUnipileId.trim()) {
      toast({
        title: "Error",
        description: "Please enter an Account ID",
        variant: "destructive",
      });
      return;
    }

    setIsLoadingPreview(true);
    setImportPreview(null);

    try {
      const response = await fetch(`/api/admin/virtual-accounts/preview-external/${encodeURIComponent(importUnipileId.trim())}`, {
        credentials: "include",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to fetch account preview");
      }

      setImportPreview(data);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to preview account",
        variant: "destructive",
      });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  // Approve rented request mutation
  const approveRentedMutation = useMutation({
    mutationFn: async ({ requestId, accountId }: { requestId: string; accountId?: string }) => {
      // accountId is optional - if campaign already has virtualAccountId, backend will use that
      return await apiRequest("POST", `/api/admin/rented-account-requests/${requestId}/approve`, accountId ? { accountId } : {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/rented-account-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/virtual-accounts/assigned"] });
      setShowApproveModal(null);
      toast({
        title: "Success",
        description: "Request approved and page-only account assigned",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Reject rented request mutation
  const rejectRentedMutation = useMutation({
    mutationFn: async (requestId: string) => {
      return await apiRequest("POST", `/api/admin/rented-account-requests/${requestId}/reject`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/rented-account-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/virtual-accounts/assigned"] });
      toast({
        title: "Success",
        description: "Request rejected",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Approve change request mutation
  const approveChangeMutation = useMutation({
    mutationFn: async (changeRequestId: string) => {
      return await apiRequest("POST", "/api/admin/approve-change-request", { changeRequestId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-campaign-change-requests"] });
      toast({
        title: "Success",
        description: "Campaign changes approved",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Reject change request mutation
  const rejectChangeMutation = useMutation({
    mutationFn: async (changeRequestId: string) => {
      return await apiRequest("POST", "/api/admin/reject-change-request", { changeRequestId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-campaign-change-requests"] });
      toast({
        title: "Success",
        description: "Campaign changes rejected",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Process payout mutation
  const processPayoutMutation = useMutation({
    mutationFn: async ({ payoutId, notes }: { payoutId: string; notes: string }) => {
      return await apiRequest("POST", `/api/admin/affiliate-payouts/${payoutId}/process`, { notes });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/affiliate-payouts/pending"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/affiliate-stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/affiliates"] });
      setShowPayoutModal(null);
      setPayoutNotes("");
      toast({
        title: "Success",
        description: "Payout marked as processed",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Cancel payout mutation
  const cancelPayoutMutation = useMutation({
    mutationFn: async (payoutId: string) => {
      return await apiRequest("POST", `/api/admin/affiliate-payouts/${payoutId}/cancel`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/affiliate-payouts/pending"] });
      toast({
        title: "Success",
        description: "Payout request cancelled",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const releaseVirtualAccountMutation = useMutation({
    mutationFn: async (accountId: string) => {
      return await apiRequest("POST", `/api/admin/virtual-accounts/${accountId}/release`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/virtual-accounts/assigned"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({
        title: "Success",
        description: "Page-only account detached from campaign",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Unassign virtual account from user entirely (releases to pool)
  const unassignVirtualAccountMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const response = await apiRequest("POST", `/api/admin/virtual-accounts/${accountId}/unassign`, {});
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/virtual-accounts/assigned"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({
        title: "Success",
        description: `Page-only account unassigned from user${data.previousUser?.email ? ` (${data.previousUser.email})` : ''} and returned to pool`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteVirtualAccountMutation = useMutation({
    mutationFn: async (accountId: string) => {
      return await apiRequest("DELETE", `/api/admin/virtual-accounts/${accountId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/virtual-accounts"] });
      toast({
        title: "Success",
        description: "Page-only account deleted from pool",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Toggle user admin status mutation
  const toggleAdminMutation = useMutation({
    mutationFn: async ({ userId, isAdmin }: { userId: string; isAdmin: boolean }) => {
      return await apiRequest("PATCH", `/api/admin/users/${userId}`, { isAdmin });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({
        title: "Success",
        description: "User admin status updated",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Toggle campaign status mutation (pause/resume)
  const toggleCampaignStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      return await apiRequest("POST", `/api/admin/campaigns/${id}/toggle-status`, { status });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/campaigns"] });
      toast({
        title: "Success",
        description: `Campaign ${variables.status === "active" ? "resumed" : "paused"} successfully`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Filtered and paginated users
  const filteredUsers = useMemo(() => {
    let result = allUsers;

    // Apply search
    if (userSearch) {
      const search = userSearch.toLowerCase();
      result = result.filter(u =>
        u.email?.toLowerCase().includes(search) ||
        u.username?.toLowerCase().includes(search) ||
        u.firstName?.toLowerCase().includes(search) ||
        u.lastName?.toLowerCase().includes(search)
      );
    }

    // Apply filter
    if (userFilter === "admin") {
      result = result.filter(u => u.isAdmin);
    } else if (userFilter === "subscribed") {
      result = result.filter(u => (u.subscriptions || []).some(s => s.status === "active" || s.status === "trialing"));
    } else if (userFilter === "free") {
      result = result.filter(u => (u.subscriptions || []).every(s => s.status === "inactive"));
    }

    return result;
  }, [allUsers, userSearch, userFilter]);

  // Filtered and paginated campaigns
  const filteredCampaigns = useMemo(() => {
    let result = allCampaigns;

    // Apply search
    if (campaignSearch) {
      const search = campaignSearch.toLowerCase();
      result = result.filter(c =>
        c.name?.toLowerCase().includes(search) ||
        c.user?.email?.toLowerCase().includes(search)
      );
    }

    // Apply status filter
    if (campaignStatusFilter !== "all") {
      result = result.filter(c => c.status === campaignStatusFilter);
    }

    return result;
  }, [allCampaigns, campaignSearch, campaignStatusFilter]);

  // Export functions
  const exportToCSV = (data: any[], filename: string) => {
    if (data.length === 0) return;
    const headers = Object.keys(data[0]);
    const csvContent = [
      headers.join(','),
      ...data.map(row => headers.map(h => JSON.stringify(row[h] ?? '')).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (userLoading) {
    return <div className="p-8" data-testid="loading-admin">Loading...</div>;
  }

  if (!currentUser?.isAdmin) {
    return null;
  }

  // Include both 'available' AND 'assigned' accounts - assigned accounts can be reused across multiple campaigns (many-to-one)
  const availableVirtualAccounts = virtualAccounts.filter(acc => acc.status === 'available' || acc.status === 'assigned');

  return (
    <div className="container mx-auto p-6 space-y-6" data-testid="page-admin">
      <div className="flex items-center justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            queryClient.invalidateQueries({ queryKey: ["/api/admin"] });
            toast({ title: "Refreshed", description: "Data refreshed successfully" });
          }}
          className="gap-2"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="grid w-full grid-cols-7 max-w-4xl">
          <TabsTrigger value="overview" data-testid="tab-overview">
            <BarChart3 className="h-4 w-4 mr-2" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="users" data-testid="tab-users">
            <Users className="h-4 w-4 mr-2" />
            Users
          </TabsTrigger>
          <TabsTrigger value="campaigns" data-testid="tab-campaigns">
            <Zap className="h-4 w-4 mr-2" />
            Campaigns
          </TabsTrigger>
          <TabsTrigger value="accounts" data-testid="tab-accounts">
            <Server className="h-4 w-4 mr-2" />
            Accounts
          </TabsTrigger>
          <TabsTrigger value="affiliates" data-testid="tab-affiliates">
            <Wallet className="h-4 w-4 mr-2" />
            Affiliates
          </TabsTrigger>
          <TabsTrigger value="plans" data-testid="tab-plans">
            <Shield className="h-4 w-4 mr-2" />
            Plans
          </TabsTrigger>
        </TabsList>

        {/* Overview Tab - Platform Health Dashboard */}
        <TabsContent value="overview" className="space-y-6 mt-6">
          {/* Key Metrics Grid */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Users</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats?.totalUsers || allUsers.length}</div>
                <p className="text-xs text-muted-foreground">
                  {filteredUsers.filter(u => u.isAdmin).length} admins
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Active Campaigns</CardTitle>
                <Zap className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats?.activeCampaigns || allCampaigns.filter(c => c.status === 'active').length}
                </div>
                <p className="text-xs text-muted-foreground">
                  {allCampaigns.length} total campaigns
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Page-Only Accounts</CardTitle>
                <Server className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{virtualAccounts.length}</div>
                <p className="text-xs text-muted-foreground">
                  {availableVirtualAccounts.length} available
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Pending Requests</CardTitle>
                <AlertCircle className="h-4 w-4 text-orange-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-orange-500">
                  {pendingRentedRequests.length + pendingChangeRequests.length}
                </div>
                <p className="text-xs text-muted-foreground">
                  Require attention
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Quick Stats Row */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Subscription Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Active Subscriptions</span>
                    <Badge variant="default">{stats?.activeSubscriptions || 0}</Badge>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Trialing</span>
                    <Badge variant="secondary">
                      {allUsers.filter(u => (u.subscriptions || []).some(s => s.status === 'trialing')).length}
                    </Badge>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Free Users</span>
                    <Badge variant="outline">
                      {allUsers.filter(u => (u.subscriptions || []).every(s => s.status === 'inactive')).length}
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Profile & Engine Stats</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Personal Profiles</span>
                    <Badge variant="default">{stats?.totalOwnedAccounts || 0}</Badge>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Page-Only Accounts</span>
                    <Badge variant="secondary">{stats?.totalRentedAccounts || 0}</Badge>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Virtual Pool</span>
                    <Badge variant="outline">{virtualAccounts.length}</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Affiliate Program</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Total Affiliates</span>
                    <Badge variant="default">{affiliateStats?.totalAffiliates || 0}</Badge>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Total Referrals</span>
                    <Badge variant="secondary">{affiliateStats?.totalReferrals || 0}</Badge>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Pending Payouts</span>
                    <Badge variant="outline">${affiliateStats?.pendingPayouts || '0.00'}</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Recent Activity */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Activity className="h-4 w-4" />
                Recent Pending Items
              </CardTitle>
              <CardDescription>Items requiring admin attention</CardDescription>
            </CardHeader>
            <CardContent>
              {pendingRentedRequests.length === 0 && pendingChangeRequests.length === 0 && pendingPayouts.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500" />
                  <p>All caught up! No pending items.</p>
                </div>
              ) : (
                <ScrollArea className="h-[200px]">
                  <div className="space-y-2">
                    {pendingRentedRequests.slice(0, 5).map(req => (
                      <div key={req.id} className="flex items-center justify-between p-2 rounded-lg border">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">Rented Request</Badge>
                          <span className="text-sm">{req.user?.email}</span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {req.createdAt ? format(new Date(req.createdAt), 'MMM d') : '-'}
                        </span>
                      </div>
                    ))}
                    {pendingChangeRequests.slice(0, 5).map((req: any) => (
                      <div key={req.id} className="flex items-center justify-between p-2 rounded-lg border">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="text-xs">Change Request</Badge>
                          <span className="text-sm">{req.campaign?.name || 'Campaign'}</span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {req.createdAt ? format(new Date(req.createdAt), 'MMM d') : '-'}
                        </span>
                      </div>
                    ))}
                    {pendingPayouts.slice(0, 5).map(payout => (
                      <div key={payout.id} className="flex items-center justify-between p-2 rounded-lg border">
                        <div className="flex items-center gap-2">
                          <Badge className="text-xs bg-orange-500">Payout</Badge>
                          <span className="text-sm">${(payout.amount / 100).toFixed(2)}</span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {payout.affiliate?.user?.email}
                        </span>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Users Tab */}
        <TabsContent value="users" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>User Management</CardTitle>
                  <CardDescription>View and manage all platform users</CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => exportToCSV(filteredUsers.map(u => {
                    const subs = u.subscriptions || [];
                    const activeSubscription = subs.find(s => s.status === 'active');
                    const trialingSubscription = subs.find(s => s.status === 'trialing');
                    const status = activeSubscription ? 'active' : trialingSubscription ? 'trialing' : 'inactive';
                    const plan = activeSubscription ? activeSubscription.plan : 'free';
                    return {
                      email: u.email,
                      username: u.username,
                      isAdmin: u.isAdmin,
                      subscriptionStatus: status,
                      subscriptionTier: plan,
                      createdAt: u.createdAt
                    };
                  }), 'users')}
                  className="gap-2"
                >
                  <Download className="h-4 w-4" />
                  Export
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Search and Filters */}
              <div className="flex gap-4 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by email, username..."
                    value={userSearch}
                    onChange={(e) => { setUserSearch(e.target.value); setUsersPage(1); }}
                    className="pl-9"
                  />
                </div>
                <Select value={userFilter} onValueChange={(v: any) => { setUserFilter(v); setUsersPage(1); }}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue placeholder="Filter" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Users</SelectItem>
                    <SelectItem value="admin">Admins Only</SelectItem>
                    <SelectItem value="subscribed">Subscribed</SelectItem>
                    <SelectItem value="free">Free Users</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Users Table */}
              {usersLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Subscription</TableHead>
                        <TableHead>Joined</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredUsers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                            No users found
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredUsers
                          .slice((usersPage - 1) * usersPerPage, usersPage * usersPerPage)
                          .map(user => (
                            <TableRow key={user.id}>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                                    {user.email?.charAt(0).toUpperCase() || '?'}
                                  </div>
                                  <div>
                                    <p className="font-medium text-sm">{user.email}</p>
                                    <p className="text-xs text-muted-foreground">{user.username || 'No username'}</p>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex gap-1">
                                  {user.isAdmin && (
                                    <Badge variant="destructive" className="text-xs">Admin</Badge>
                                  )}
                                  {user.authProvider && user.authProvider !== 'local' && (
                                    <Badge variant="outline" className="text-xs capitalize">{user.authProvider}</Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                {(() => {
                                  const subs = user.subscriptions || [];
                                  const activeSubscription = subs.find(s => s.status === 'active');
                                  const trialingSubscription = subs.find(s => s.status === 'trialing');
                                  const status = activeSubscription ? 'active' : trialingSubscription ? 'trialing' : 'inactive';
                                  return (
                                    <>
                                      <Badge
                                        variant={status === 'active' ? 'default' :
                                          status === 'trialing' ? 'secondary' : 'outline'}
                                        className="text-xs"
                                      >
                                        {status === 'inactive' ? 'free' : status}
                                      </Badge>
                                      {activeSubscription && activeSubscription.plan !== 'free' && (
                                        <span className="text-xs text-muted-foreground ml-1">({activeSubscription.plan})</span>
                                      )}
                                    </>
                                  );
                                })()}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {user.createdAt ? format(new Date(user.createdAt), 'MMM d, yyyy') : '-'}
                              </TableCell>
                              <TableCell>
                                <div className="flex gap-2">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => { setSelectedUser(user); setShowUserModal(true); }}
                                  >
                                    <Eye className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant={user.isAdmin ? "destructive" : "outline"}
                                    size="sm"
                                    onClick={() => {
                                      if (user.id === currentUser?.id) {
                                        toast({ title: "Error", description: "Cannot modify your own admin status", variant: "destructive" });
                                        return;
                                      }
                                      toggleAdminMutation.mutate({ userId: user.id, isAdmin: !user.isAdmin });
                                    }}
                                    disabled={toggleAdminMutation.isPending || user.id === currentUser?.id}
                                  >
                                    <UserCog className="h-4 w-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))
                      )}
                    </TableBody>
                  </Table>

                  {/* Pagination */}
                  {filteredUsers.length > usersPerPage && (
                    <div className="flex items-center justify-between border-t pt-4">
                      <p className="text-sm text-muted-foreground">
                        Showing {Math.min((usersPage - 1) * usersPerPage + 1, filteredUsers.length)} to{' '}
                        {Math.min(usersPage * usersPerPage, filteredUsers.length)} of {filteredUsers.length}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setUsersPage(p => Math.max(1, p - 1))}
                          disabled={usersPage === 1}
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setUsersPage(p => p + 1)}
                          disabled={usersPage >= Math.ceil(filteredUsers.length / usersPerPage)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Campaigns Tab */}
        <TabsContent value="campaigns" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>All Campaigns</CardTitle>
                  <CardDescription>View and monitor all user campaigns</CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => exportToCSV(filteredCampaigns.map(c => ({
                    name: c.name,
                    status: c.status,
                    userEmail: c.user?.email,
                    reactionType: c.reactionType,
                    frequency: c.frequency,
                    createdAt: c.createdAt
                  })), 'campaigns')}
                  className="gap-2"
                >
                  <Download className="h-4 w-4" />
                  Export
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Search and Filters */}
              <div className="flex gap-4 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by name, user email..."
                    value={campaignSearch}
                    onChange={(e) => { setCampaignSearch(e.target.value); setCampaignsPage(1); }}
                    className="pl-9"
                  />
                </div>
                <Select value={campaignStatusFilter} onValueChange={(v: any) => { setCampaignStatusFilter(v); setCampaignsPage(1); }}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Campaigns Table */}
              {campaignsLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Campaign</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Reactions</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead className="w-[80px]">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredCampaigns.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                            No campaigns found
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredCampaigns
                          .slice((campaignsPage - 1) * campaignsPerPage, campaignsPage * campaignsPerPage)
                          .map(campaign => (
                            <TableRow key={campaign.id}>
                              <TableCell>
                                <div>
                                  <p className="font-medium text-sm">{campaign.name}</p>
                                  {campaign.feed?.name && (
                                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                                      <Globe className="h-3 w-3" />
                                      {campaign.feed.name}
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="text-sm">
                                {campaign.user?.email || 'Unknown'}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={getStatusBadgeVariant(campaign.status)}
                                  className={`text-xs ${getStatusBadgeClasses(campaign.status)}`}
                                >
                                  {getStatusLabel(campaign.status)}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className="flex gap-1">
                                  <Badge variant="outline" className="text-xs">
                                    {campaign.accountSource || 'owned'}
                                  </Badge>
                                  <Badge variant="secondary" className="text-xs capitalize">
                                    {campaign.reactionType}
                                  </Badge>
                                </div>
                              </TableCell>
                              <TableCell className="text-sm font-medium">
                                {campaign.reactionCount || 0}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {campaign.createdAt ? format(new Date(campaign.createdAt), 'MMM d, yyyy') : '-'}
                              </TableCell>
                              <TableCell>
                                {(campaign.status === 'active' || campaign.status === 'paused') && (
                                  <Button
                                    size="icon"
                                    variant={campaign.status === 'active' ? 'outline' : 'default'}
                                    onClick={() => {
                                      const newStatus = campaign.status === 'active' ? 'paused' : 'active';
                                      toggleCampaignStatusMutation.mutate({ id: campaign.id, status: newStatus });
                                    }}
                                    disabled={toggleCampaignStatusMutation.isPending}
                                    className="h-8 w-8"
                                    title={campaign.status === 'active' ? 'Pause campaign' : 'Resume campaign'}
                                  >
                                    {campaign.status === 'active' ? (
                                      <Pause className="h-4 w-4" />
                                    ) : (
                                      <Play className="h-4 w-4" />
                                    )}
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          ))
                      )}
                    </TableBody>
                  </Table>

                  {/* Pagination */}
                  {filteredCampaigns.length > campaignsPerPage && (
                    <div className="flex items-center justify-between border-t pt-4">
                      <p className="text-sm text-muted-foreground">
                        Showing {Math.min((campaignsPage - 1) * campaignsPerPage + 1, filteredCampaigns.length)} to{' '}
                        {Math.min(campaignsPage * campaignsPerPage, filteredCampaigns.length)} of {filteredCampaigns.length}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCampaignsPage(p => Math.max(1, p - 1))}
                          disabled={campaignsPage === 1}
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCampaignsPage(p => p + 1)}
                          disabled={campaignsPage >= Math.ceil(filteredCampaigns.length / campaignsPerPage)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="accounts" className="space-y-6 mt-6">
          {/* Stats Section */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card data-testid="card-stats-owned">
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Personal Profiles</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-owned-accounts">{stats?.totalOwnedAccounts || 0}</div>
              </CardContent>
            </Card>

            <Card data-testid="card-stats-rented">
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Page-Only Accounts</CardTitle>
                <Server className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-rented-accounts">{stats?.totalRentedAccounts || 0}</div>
              </CardContent>
            </Card>
          </div>

          {/* Page-Only Account Pool */}
          <Card data-testid="card-account-pool">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Page-Only Account Pool</CardTitle>
                  <CardDescription>Manage page-only accounts available for campaigns</CardDescription>
                </div>
                <div className="flex gap-2">
                  {/* Import from External Provider Button */}
                  <Dialog open={showImportAccountModal} onOpenChange={(open) => {
                    setShowImportAccountModal(open);
                    if (!open) {
                      setImportUnipileId("");
                      setImportNotes("");
                      setImportPreview(null);
                    }
                  }}>
                    <DialogTrigger asChild>
                      <Button size="sm" variant="outline" data-testid="button-import-account">
                        <Download className="h-4 w-4 mr-2" />
                        Import from Provider
                      </Button>
                    </DialogTrigger>
                    <DialogContent data-testid="modal-import-account">
                      <DialogHeader>
                        <DialogTitle>Import External Account</DialogTitle>
                        <DialogDescription>Add an existing external account to the virtual pool by entering its Account ID</DialogDescription>
                      </DialogHeader>
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-sm font-medium">External Account ID</label>
                          <Input
                            placeholder="Enter External Account ID..."
                            value={importUnipileId}
                            onChange={(e) => {
                              setImportUnipileId(e.target.value);
                              setImportPreview(null);
                            }}
                            data-testid="input-provider-id"
                          />
                          <p className="text-xs text-muted-foreground">
                            You can find this ID in the external provider dashboard.
                          </p>
                        </div>

                        <div className="space-y-2">
                          <label className="text-sm font-medium">Notes (Optional)</label>
                          <Input
                            placeholder="Add notes about this engine..."
                            value={importNotes}
                            onChange={(e) => setImportNotes(e.target.value)}
                            data-testid="input-import-notes"
                          />
                        </div>

                        <Button
                          onClick={previewProviderAccount}
                          variant="outline"
                          className="w-full"
                          disabled={isLoadingPreview || !importUnipileId.trim()}
                          data-testid="button-preview-account"
                        >
                          {isLoadingPreview ? (
                            <>
                              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                              Loading Preview...
                            </>
                          ) : (
                            <>
                              <Search className="h-4 w-4 mr-2" />
                              Preview Engine
                            </>
                          )}
                        </Button>

                        {importPreview && (
                          <div className="border rounded-lg p-4 space-y-3 bg-muted/50">
                            <div className="flex items-center gap-2">
                              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                                <Users className="h-5 w-5 text-primary" />
                              </div>
                              <div>
                                <p className="font-medium">{importPreview.displayName}</p>
                                {importPreview.headline && (
                                  <p className="text-xs text-muted-foreground">{importPreview.headline}</p>
                                )}
                              </div>
                            </div>

                            <div className="text-sm space-y-1">
                              {importPreview.profileUrl && (
                                <p><span className="text-muted-foreground">Profile:</span> <a href={importPreview.profileUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{importPreview.profileUrl}</a></p>
                              )}
                              {importPreview.personUrn && (
                                <p><span className="text-muted-foreground">Person URN:</span> {importPreview.personUrn}</p>
                              )}
                            </div>

                            {!importPreview.isLinkedIn && (
                              <div className="flex items-center gap-2 text-destructive text-sm">
                                <AlertTriangle className="h-4 w-4" />
                                <span>This is not a LinkedIn engine</span>
                              </div>
                            )}

                            {importPreview.alreadyInPool && (
                              <div className="flex items-center gap-2 text-amber-600 text-sm">
                                <AlertTriangle className="h-4 w-4" />
                                <span>This account is already in the virtual pool</span>
                              </div>
                            )}

                            {importPreview.alreadyLinkedToUser && (
                              <div className="flex items-center gap-2 text-amber-600 text-sm">
                                <AlertTriangle className="h-4 w-4" />
                                <span>This engine is already linked to a user</span>
                              </div>
                            )}

                            {importPreview.canAdd && (
                              <div className="flex items-center gap-2 text-green-600 text-sm">
                                <Check className="h-4 w-4" />
                                <span>Ready to add to pool</span>
                              </div>
                            )}
                          </div>
                        )}

                        <Button
                          onClick={() => {
                            importFromProviderMutation.mutate({
                              unipileAccountId: importUnipileId.trim(),
                              notes: importNotes.trim() || undefined,
                            });
                          }}
                          className="w-full"
                          disabled={!importPreview?.canAdd || importFromProviderMutation.isPending}
                          data-testid="button-import-submit"
                        >
                          {importFromProviderMutation.isPending ? (
                            <>
                              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                              Importing...
                            </>
                          ) : (
                            <>
                              <Download className="h-4 w-4 mr-2" />
                              Add to Pool
                            </>
                          )}
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>

                  {/* OAuth Connect Button */}
                  <Dialog open={showAddAccountModal} onOpenChange={setShowAddAccountModal}>
                    <DialogTrigger asChild>
                      <Button size="sm" data-testid="button-add-account">
                        <Plus className="h-4 w-4 mr-2" />
                        Connect New
                      </Button>
                    </DialogTrigger>
                    <DialogContent data-testid="modal-add-account">
                      <DialogHeader>
                        <DialogTitle>Connect New LinkedIn Engine</DialogTitle>
                        <DialogDescription>Connect a new LinkedIn engine via OAuth to add to the virtual pool</DialogDescription>
                      </DialogHeader>
                      <div className="space-y-4">
                        <p className="text-sm text-muted-foreground">
                          Click the button below to securely connect a LinkedIn account via OAuth.
                          The engine will be added to the virtual pool and can be assigned to campaigns.
                        </p>
                        <Button
                          onClick={async () => {
                            try {
                              const response = await apiRequest("POST", "/api/linkedin/auth-url", { accountType: "virtual" });
                              const data = await response.json();
                              if (data.url) {
                                window.location.href = data.url;
                              }
                            } catch (error: any) {
                              toast({
                                title: "Error",
                                description: error.message,
                                variant: "destructive",
                              });
                            }
                          }}
                          className="w-full"
                          data-testid="button-connect-account"
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Connect LinkedIn Account
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Display Name</TableHead>
                    <TableHead>Provider ID</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Assigned To</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {virtualAccounts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">
                        No page-only accounts in pool
                      </TableCell>
                    </TableRow>
                  ) : (
                    virtualAccounts.map((account) => (
                      <TableRow key={account.id} data-testid={`row-account-${account.id}`}>
                        <TableCell data-testid={`text-account-name-${account.id}`}>{account.displayName}</TableCell>
                        <TableCell data-testid={`text-provider-id-${account.id}`} className="text-xs text-muted-foreground">{account.unipileAccountId?.slice(0, 12) || "N/A"}...</TableCell>
                        <TableCell>
                          <Badge variant={account.status === "available" ? "default" : "secondary"} data-testid={`badge-status-${account.id}`}>
                            {account.status}
                          </Badge>
                        </TableCell>
                        <TableCell data-testid={`text-assigned-user-${account.id}`}>
                          {account.assignedUserId ? (
                            <div className="text-xs">
                              <span className="font-medium">User assigned</span>
                              {(() => {
                                // Count campaigns using this virtual account (many-to-one)
                                const campaignCount = allCampaigns?.filter(c => c.virtualAccountId === account.id).length || 0;
                                if (campaignCount > 0) {
                                  return <span className="text-muted-foreground ml-1">({campaignCount} campaign{campaignCount > 1 ? 's' : ''})</span>;
                                }
                                return null;
                              })()}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Available</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            {account.status === "assigned" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => releaseVirtualAccountMutation.mutate(account.id)}
                                  disabled={releaseVirtualAccountMutation.isPending}
                                  data-testid={`button-detach-${account.id}`}
                                  title="Detach from campaign only"
                                >
                                  Detach
                                </Button>
                                {account.assignedUserId && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      if (confirm(`Fully unassign this Page-Only Account from the user? This will detach from campaign and return to pool.`)) {
                                        unassignVirtualAccountMutation.mutate(account.id);
                                      }
                                    }}
                                    disabled={unassignVirtualAccountMutation.isPending}
                                    data-testid={`button-unassign-${account.id}`}
                                    title="Unassign from user and return to pool"
                                  >
                                    <LinkIcon className="h-3 w-3 mr-1" />
                                    Unassign
                                  </Button>
                                )}
                              </>
                            )}
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={deleteVirtualAccountMutation.isPending || account.status === "assigned"}
                                  data-testid={`button-delete-${account.id}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Delete Page-Only Account?</AlertDialogTitle>
                                  <AlertDialogDescription className="space-y-2">
                                    <p>Are you sure you want to delete <strong>{account.displayName}</strong> from the pool?</p>
                                    <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-md flex gap-2">
                                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                      <p className="text-xs text-amber-800 dark:text-amber-200 font-medium">
                                        This only removes the account from our local database. It will <strong>NOT</strong> be deleted from the external account provider.
                                      </p>
                                    </div>
                                    <p className="text-xs text-muted-foreground">This action cannot be undone within our platform.</p>
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => deleteVirtualAccountMutation.mutate(account.id)}
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  >
                                    Delete Account
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Pending Page-Only Account Requests */}
          <Card data-testid="card-rented-requests">
            <CardHeader>
              <CardTitle>New Page-Only Account Applications</CardTitle>
              <CardDescription>Approve or reject Page-Only Account requests - click row to view full campaign details</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"></TableHead>
                    <TableHead>User Email</TableHead>
                    <TableHead>Campaign</TableHead>
                    <TableHead>React As</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingRentedRequests.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground">
                        No pending requests
                      </TableCell>
                    </TableRow>
                  ) : (
                    pendingRentedRequests.map((request) => (
                      <Fragment key={request.id}>
                        <TableRow data-testid={`row-request-${request.id}`} className="cursor-pointer hover:bg-muted/50" onClick={() => toggleRequestExpanded(request.id)}>
                          <TableCell>
                            <ChevronDown className={`h-4 w-4 transition-transform ${expandedRequests.has(request.id) ? 'rotate-180' : ''}`} />
                          </TableCell>
                          <TableCell data-testid={`text-user-email-${request.id}`}>{request.user?.email || "Unknown"}</TableCell>
                          <TableCell data-testid={`text-campaign-${request.id}`}>
                            <div className="font-medium">{request.campaign?.name || "N/A"}</div>
                          </TableCell>
                          <TableCell>
                            {request.campaign?.reactActorType === 'organization' ? (
                              <Badge variant="outline" className="text-xs"><Building2 className="h-3 w-3 mr-1" />Company Page</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">Profile</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {request.createdAt ? new Date(request.createdAt).toLocaleDateString() : '-'}
                            </div>
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <div className="flex gap-2">
                              {/* If campaign already has a virtualAccountId, show simple approve button */}
                              {request.campaign?.virtualAccountId ? (
                                <Button
                                  size="sm"
                                  variant="default"
                                  onClick={() => approveRentedMutation.mutate({ requestId: request.id })}
                                  disabled={approveRentedMutation.isPending}
                                  data-testid={`button-approve-${request.id}`}
                                >
                                  <CheckCircle className="h-4 w-4 mr-1" />
                                  {approveRentedMutation.isPending ? "Approving..." : "Approve"}
                                </Button>
                              ) : (
                                <Dialog open={showApproveModal === request.id} onOpenChange={(open) => setShowApproveModal(open ? request.id : null)}>
                                  <DialogTrigger asChild>
                                    <Button size="sm" variant="default" data-testid={`button-approve-${request.id}`}>
                                      <CheckCircle className="h-4 w-4 mr-1" />
                                      Approve
                                    </Button>
                                  </DialogTrigger>
                                  <DialogContent data-testid={`modal-approve-${request.id}`}>
                                    <DialogHeader>
                                      <DialogTitle>Approve Request</DialogTitle>
                                      <DialogDescription>Select a Page-Only Account to assign</DialogDescription>
                                    </DialogHeader>
                                    <div className="space-y-4">
                                      <div>
                                        <Label>Select Engine</Label>
                                        <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                                          <SelectTrigger data-testid="select-account">
                                            <SelectValue placeholder="Choose engine..." />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {availableVirtualAccounts.length === 0 ? (
                                              <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                                                No page-only accounts available. Please add a Page-Only Account to the pool first.
                                              </div>
                                            ) : (
                                              availableVirtualAccounts.map((acc) => (
                                                <SelectItem key={acc.id} value={acc.id} data-testid={`option-account-${acc.id}`}>
                                                  {acc.displayName} ({acc.status})
                                                </SelectItem>
                                              ))
                                            )}
                                          </SelectContent>
                                        </Select>
                                      </div>
                                    </div>
                                    <DialogFooter>
                                      <Button
                                        onClick={() => {
                                          if (selectedAccountId) {
                                            approveRentedMutation.mutate({
                                              requestId: request.id,
                                              accountId: selectedAccountId,
                                            });
                                          }
                                        }}
                                        disabled={!selectedAccountId || approveRentedMutation.isPending}
                                        data-testid="button-confirm-approve"
                                      >
                                        {approveRentedMutation.isPending ? "Approving..." : "Confirm"}
                                      </Button>
                                    </DialogFooter>
                                  </DialogContent>
                                </Dialog>
                              )}
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => rejectRentedMutation.mutate(request.id)}
                                disabled={rejectRentedMutation.isPending}
                                data-testid={`button-reject-${request.id}`}
                              >
                                <XCircle className="h-4 w-4 mr-1" />
                                Reject
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        {/* Expanded campaign details */}
                        {expandedRequests.has(request.id) && (
                          <TableRow className="bg-muted/30">
                            <TableCell colSpan={6} className="py-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                {/* Left Column - Campaign Details */}
                                <div className="space-y-3">
                                  <div className="font-semibold text-base border-b pb-1">Campaign / Page Details</div>

                                  <div>
                                    <span className="text-muted-foreground">Campaign Name:</span>
                                    <span className="ml-2 font-medium">
                                      {request.campaign?.name || request.page?.pageName || 'N/A'}
                                    </span>
                                  </div>

                                  <div>
                                    <span className="text-muted-foreground flex items-center gap-1"><LinkIcon className="h-3 w-3" />Feed:</span>
                                    {(() => {
                                      const feed = request.feed || request.campaign?.feed;
                                      if (feed) {
                                        return (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedFeedDetail(feed);
                                              setShowFeedDetailModal(true);
                                            }}
                                            className="ml-2 text-blue-600 hover:underline font-medium inline-flex items-center gap-1"
                                          >
                                            {feed.name}
                                            <Eye className="h-3 w-3" />
                                          </button>
                                        );
                                      }
                                      if (request.page?.pageUrl) {
                                        return (
                                          <a
                                            href={request.page.pageUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="ml-2 text-blue-600 hover:underline flex items-center gap-1"
                                          >
                                            View Page
                                            <ExternalLink className="h-3 w-3" />
                                          </a>
                                        );
                                      }
                                      return <span className="ml-2 text-muted-foreground">Not set</span>;
                                    })()}
                                  </div>

                                  <div>
                                    <span className="text-muted-foreground">Reaction Type:</span>
                                    <Badge variant="secondary" className="ml-2">{request.campaign?.reactionType || (request.page ? 'Page Monitoring' : 'N/A')}</Badge>
                                  </div>

                                  <div>
                                    <span className="text-muted-foreground">Frequency:</span>
                                    <span className="ml-2">{request.campaign?.frequency ? `${request.campaign.frequency} minutes` : 'N/A'}</span>
                                  </div>

                                  <div>
                                    <span className="text-muted-foreground">Account Type:</span>
                                    <Badge variant="outline" className="ml-2">{request.campaign?.accountSource || (request.page ? 'page-only' : 'N/A')}</Badge>
                                  </div>
                                </div>

                                {/* Right Column - Page & Filter Details */}
                                <div className="space-y-3">
                                  <div className="font-semibold text-base border-b pb-1">Page & Filter Details</div>

                                  {request.page && (
                                    <div className="bg-background rounded p-2 border">
                                      <div className="flex items-center gap-2 mb-1">
                                        <Building2 className="h-4 w-4 text-blue-500" />
                                        <span className="font-medium">Company Page</span>
                                      </div>
                                      <div className="text-xs space-y-1 ml-6">
                                        <div>Name: {request.page.pageName}</div>
                                        {request.page.pageUrl && (
                                          <a
                                            href={request.page.pageUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-blue-600 hover:underline flex items-center gap-1"
                                          >
                                            View Page <ExternalLink className="h-3 w-3" />
                                          </a>
                                        )}
                                        <div>URN: <code className="bg-muted px-1 rounded text-xs">{request.page.pageUrn}</code></div>
                                      </div>
                                    </div>
                                  )}

                                  {/* Filter - clickable to open modal */}
                                  {(() => {
                                    const ft = request.filter || request.campaign?.filter;
                                    return ft ? (
                                      <div className="bg-background rounded p-2 border">
                                        <div className="flex items-center gap-2">
                                          <Filter className="h-4 w-4 text-green-500" />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedFilterDetail(ft);
                                              setShowFilterDetailModal(true);
                                            }}
                                            className="text-blue-600 hover:underline font-medium inline-flex items-center gap-1"
                                          >
                                            {ft.name}
                                            <Eye className="h-3 w-3" />
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="text-muted-foreground">No advanced filter applied</div>
                                    );
                                  })()}

                                  <div>
                                    <span className="text-muted-foreground">User Notes:</span>
                                    <div className="ml-2 mt-1 text-sm bg-background rounded p-2 border">
                                      {request.notes || 'No notes provided'}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Pending Campaign Change Requests */}
          <Card data-testid="card-change-requests">
            <CardHeader>
              <CardTitle>Pending Campaign Edits</CardTitle>
              <CardDescription>Review and approve campaign changes for page-only accounts (48hr grace period)</CardDescription>
            </CardHeader>
            <CardContent>
              {pendingChangeRequests.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500" />
                  <p>No pending campaign edits</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {pendingChangeRequests.map((request: any) => (
                    <Card key={request.id} className="border-l-4 border-l-orange-500" data-testid={`row-change-${request.id}`}>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <CardTitle className="text-base" data-testid={`text-change-campaign-${request.id}`}>
                              {request.campaign?.name || "Unknown Campaign"}
                            </CardTitle>
                            <CardDescription data-testid={`text-change-email-${request.id}`}>
                              {request.campaign?.user?.email || "Unknown User"} â€¢ Submitted {request.createdAt ? format(new Date(request.createdAt), 'MMM d, yyyy h:mm a') : '-'}
                            </CardDescription>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => approveChangeMutation.mutate(request.id)}
                              disabled={approveChangeMutation.isPending}
                              data-testid={`button-approve-change-${request.id}`}
                            >
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => rejectChangeMutation.mutate(request.id)}
                              disabled={rejectChangeMutation.isPending}
                              data-testid={`button-reject-change-${request.id}`}
                            >
                              <XCircle className="h-4 w-4 mr-1" />
                              Reject
                            </Button>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent data-testid={`text-changes-${request.id}`}>
                        <div className="space-y-3">
                          {/* Feed Change */}
                          {(request.pendingFeedId) && (
                            <div className="rounded-lg border p-3 bg-muted/30">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge variant="outline" className="text-xs">Feed</Badge>
                              </div>
                              <div className="grid gap-2 text-sm">
                                <div className="flex items-start gap-2">
                                  <span className="text-red-500 font-medium min-w-[50px]">OLD:</span>
                                  <span className="text-muted-foreground break-all">
                                    {request.campaign?.feed?.name || "(none)"}
                                  </span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="text-green-500 font-medium min-w-[50px]">NEW:</span>
                                  <span className="break-all font-bold">
                                    {request.pendingFeed?.name || "(none)"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Actor URN Change */}
                          {request.pendingReactAsActorUrn && (
                            <div className="rounded-lg border p-3 bg-muted/30">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge variant="outline" className="text-xs">React As Actor URN</Badge>
                              </div>
                              <div className="grid gap-2 text-sm">
                                <div className="flex items-start gap-2">
                                  <span className="text-red-500 font-medium min-w-[50px]">OLD:</span>
                                  <span className="text-muted-foreground break-all">{request.campaign?.reactAsActorUrn || "(self/profile)"}</span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="text-green-500 font-medium min-w-[50px]">NEW:</span>
                                  <span className="break-all font-bold">{request.pendingReactAsActorUrn}</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Advanced Filter Change */}
                          {(request.pendingFilterId || request.pendingFilter) && (
                            <div className="rounded-lg border p-3 bg-muted/30">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge variant="outline" className="text-xs">Advanced Filter</Badge>
                              </div>
                              <div className="grid gap-2 text-sm">
                                <div className="flex items-start gap-2">
                                  <span className="text-red-500 font-medium min-w-[50px]">OLD:</span>
                                  <span className="text-muted-foreground">{request.campaign?.filter?.name || request.campaign?.filterId || "(none)"}</span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="text-green-500 font-medium min-w-[50px]">NEW:</span>
                                  <span className="font-bold">{request.pendingFilter?.name || "(none)"}</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* LinkedIn Account Change */}
                          {request.pendinglinkedinAccountId && (
                            <div className="rounded-lg border p-3 bg-muted/30">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge variant="outline" className="text-xs">LinkedIn Account</Badge>
                              </div>
                              <div className="grid gap-2 text-sm">
                                <div className="flex items-start gap-2">
                                  <span className="text-red-500 font-medium min-w-[50px]">OLD:</span>
                                  <span className="text-muted-foreground">{request.campaign?.linkedinAccountId || "(none)"}</span>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="text-green-500 font-medium min-w-[50px]">NEW:</span>
                                  <span>{request.pendinglinkedinAccountId}</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Status Change */}
                          {request.pendingStatus && (
                            <div className="rounded-lg border p-3 bg-muted/30">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge variant="outline" className="text-xs">Status</Badge>
                              </div>
                              <div className="grid gap-2 text-sm">
                                <div className="flex items-start gap-2">
                                  <span className="text-red-500 font-medium min-w-[50px]">OLD:</span>
                                  <Badge variant="secondary" className="text-xs">{request.campaign?.status || "unknown"}</Badge>
                                </div>
                                <div className="flex items-start gap-2">
                                  <span className="text-green-500 font-medium min-w-[50px]">NEW:</span>
                                  <Badge variant="default" className="text-xs">{request.pendingStatus}</Badge>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="affiliates" className="space-y-6 mt-6">
          {/* Affiliate Stats */}
          <div className="grid gap-4 md:grid-cols-4">
            <Card data-testid="card-affiliate-total">
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Affiliates</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-affiliates">
                  {affiliateStats?.totalAffiliates || 0}
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-affiliate-referrals">
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Referrals</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-referrals">
                  {affiliateStats?.totalReferrals || 0}
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-affiliate-commissions">
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Commissions</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-commissions">
                  ${affiliateStats?.totalCommissions || "0.00"}
                </div>
              </CardContent>
            </Card>

            <Card data-testid="card-affiliate-pending">
              <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Pending Payouts</CardTitle>
                <Wallet className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-orange-500" data-testid="stat-pending-payouts">
                  ${affiliateStats?.pendingPayouts || "0.00"}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Pending Payouts */}
          <Card data-testid="card-pending-payouts">
            <CardHeader>
              <CardTitle>Pending Payout Requests</CardTitle>
              <CardDescription>Process affiliate payout requests via PayPal</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Affiliate</TableHead>
                    <TableHead>PayPal Email</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Requested</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingPayouts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">
                        No pending payout requests
                      </TableCell>
                    </TableRow>
                  ) : (
                    pendingPayouts.map((payout) => (
                      <TableRow key={payout.id} data-testid={`row-payout-${payout.id}`}>
                        <TableCell data-testid={`text-payout-affiliate-${payout.id}`}>
                          {payout.affiliate?.user?.email || "Unknown"}
                        </TableCell>
                        <TableCell data-testid={`text-payout-paypal-${payout.id}`}>
                          {payout.paypalEmail || "Not set"}
                        </TableCell>
                        <TableCell data-testid={`text-payout-amount-${payout.id}`}>
                          <span className="font-bold">${(payout.amount / 100).toFixed(2)}</span>
                        </TableCell>
                        <TableCell data-testid={`text-payout-date-${payout.id}`}>
                          {new Date(payout.createdAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Dialog open={showPayoutModal === payout.id} onOpenChange={(open) => {
                              setShowPayoutModal(open ? payout.id : null);
                              if (!open) setPayoutNotes("");
                            }}>
                              <DialogTrigger asChild>
                                <Button size="sm" variant="default" data-testid={`button-process-payout-${payout.id}`}>
                                  <CheckCircle className="h-4 w-4 mr-1" />
                                  Process
                                </Button>
                              </DialogTrigger>
                              <DialogContent data-testid={`modal-process-payout-${payout.id}`}>
                                <DialogHeader>
                                  <DialogTitle>Process Payout</DialogTitle>
                                  <DialogDescription>
                                    Confirm you have sent ${(payout.amount / 100).toFixed(2)} to {payout.paypalEmail}
                                  </DialogDescription>
                                </DialogHeader>
                                <div className="space-y-4">
                                  <div>
                                    <Label>Transaction Notes (Optional)</Label>
                                    <Input
                                      value={payoutNotes}
                                      onChange={(e) => setPayoutNotes(e.target.value)}
                                      placeholder="e.g., PayPal transaction ID"
                                      data-testid="input-payout-notes"
                                    />
                                  </div>
                                </div>
                                <DialogFooter>
                                  <Button
                                    onClick={() => processPayoutMutation.mutate({ payoutId: payout.id, notes: payoutNotes })}
                                    disabled={processPayoutMutation.isPending}
                                    data-testid="button-confirm-payout"
                                  >
                                    {processPayoutMutation.isPending ? "Processing..." : "Confirm Payout"}
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => cancelPayoutMutation.mutate(payout.id)}
                              disabled={cancelPayoutMutation.isPending}
                              data-testid={`button-cancel-payout-${payout.id}`}
                            >
                              <XCircle className="h-4 w-4 mr-1" />
                              Cancel
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* All Affiliates */}
          <Card data-testid="card-all-affiliates">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>All Affiliates</span>
                <Badge variant="secondary" className="text-xs">
                  {affiliates.length} total
                </Badge>
              </CardTitle>
              <CardDescription>Overview of all affiliate accounts and their earnings</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Referrals</TableHead>
                    <TableHead>Total Earned</TableHead>
                    <TableHead>Pending</TableHead>
                    <TableHead>Paid</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {affiliates.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground">
                        No affiliates yet
                      </TableCell>
                    </TableRow>
                  ) : (
                    affiliates
                      .slice((affiliatesPage - 1) * affiliatesPerPage, affiliatesPage * affiliatesPerPage)
                      .map((affiliate) => (
                        <TableRow key={affiliate.id} data-testid={`row-affiliate-${affiliate.id}`}>
                          <TableCell data-testid={`text-affiliate-user-${affiliate.id}`}>
                            {affiliate.user?.email || "Unknown"}
                          </TableCell>
                          <TableCell data-testid={`text-affiliate-code-${affiliate.id}`}>
                            <Badge variant="outline">{affiliate.affiliateCode}</Badge>
                          </TableCell>
                          <TableCell data-testid={`text-affiliate-referrals-${affiliate.id}`}>
                            {affiliate.totalReferrals}
                          </TableCell>
                          <TableCell data-testid={`text-affiliate-total-${affiliate.id}`}>
                            ${(affiliate.totalEarnings / 100).toFixed(2)}
                          </TableCell>
                          <TableCell data-testid={`text-affiliate-pending-${affiliate.id}`}>
                            <span className="text-orange-500">${(affiliate.pendingEarnings / 100).toFixed(2)}</span>
                          </TableCell>
                          <TableCell data-testid={`text-affiliate-paid-${affiliate.id}`}>
                            <span className="text-green-500">${(affiliate.paidEarnings / 100).toFixed(2)}</span>
                          </TableCell>
                        </TableRow>
                      ))
                  )}
                </TableBody>
              </Table>

              {/* Pagination Controls */}
              {affiliates.length > affiliatesPerPage && (
                <div className="flex items-center justify-between border-t pt-4">
                  <p className="text-sm text-muted-foreground">
                    Showing {Math.min((affiliatesPage - 1) * affiliatesPerPage + 1, affiliates.length)} to{' '}
                    {Math.min(affiliatesPage * affiliatesPerPage, affiliates.length)} of {affiliates.length} affiliates
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAffiliatesPage(p => Math.max(1, p - 1))}
                      disabled={affiliatesPage === 1}
                      data-testid="button-prev-page"
                    >
                      Previous
                    </Button>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: Math.ceil(affiliates.length / affiliatesPerPage) }, (_, i) => i + 1)
                        .filter(page => {
                          // Show first, last, and pages around current
                          const totalPages = Math.ceil(affiliates.length / affiliatesPerPage);
                          return page === 1 || page === totalPages || Math.abs(page - affiliatesPage) <= 1;
                        })
                        .map((page, idx, arr) => (
                          <div key={page} className="flex items-center">
                            {idx > 0 && arr[idx - 1] !== page - 1 && (
                              <span className="px-1 text-muted-foreground">...</span>
                            )}
                            <Button
                              variant={affiliatesPage === page ? "default" : "outline"}
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => setAffiliatesPage(page)}
                              data-testid={`button-page-${page}`}
                            >
                              {page}
                            </Button>
                          </div>
                        ))
                      }
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAffiliatesPage(p => Math.min(Math.ceil(affiliates.length / affiliatesPerPage), p + 1))}
                      disabled={affiliatesPage >= Math.ceil(affiliates.length / affiliatesPerPage)}
                      data-testid="button-next-page"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="plans" className="space-y-6 mt-6">
          <PlanManagement />
        </TabsContent>
      </Tabs>

      {/* User Detail Modal */}
      <Dialog open={showUserModal} onOpenChange={setShowUserModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCog className="h-5 w-5" />
              User Details
            </DialogTitle>
            <DialogDescription>
              View detailed information about this user
            </DialogDescription>
          </DialogHeader>
          {selectedUser && (
            <div className="space-y-4">
              {/* User Info */}
              <div className="flex items-center gap-4 p-4 rounded-lg bg-muted/50">
                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-lg font-bold">
                  {selectedUser.email?.charAt(0).toUpperCase() || '?'}
                </div>
                <div>
                  <p className="font-semibold">{selectedUser.email}</p>
                  <p className="text-sm text-muted-foreground">{selectedUser.username || 'No username'}</p>
                </div>
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <Label className="text-muted-foreground">User ID</Label>
                  <p className="font-mono text-xs">{selectedUser.id}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">Auth Provider</Label>
                  <p className="capitalize">{selectedUser.authProvider || 'local'}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">Subscription</Label>
                  {(() => {
                    const subs = selectedUser.subscriptions || [];
                    const activeSubscription = subs.find(s => s.status === 'active');
                    const trialingSubscription = subs.find(s => s.status === 'trialing');
                    const status = activeSubscription ? 'active' : trialingSubscription ? 'trialing' : 'inactive';
                    return (
                      <Badge variant={status === 'active' ? 'default' : status === 'trialing' ? 'secondary' : 'outline'}>
                        {status === 'inactive' ? 'free' : status}
                      </Badge>
                    );
                  })()}
                </div>
                <div>
                  <Label className="text-muted-foreground">Plan</Label>
                  {(() => {
                    const subs = selectedUser.subscriptions || [];
                    const activeSubscription = subs.find(s => s.status === 'active');
                    return <p>{activeSubscription ? activeSubscription.plan : 'free'}</p>;
                  })()}
                </div>
                <div>
                  <Label className="text-muted-foreground">Joined</Label>
                  <p>{selectedUser.createdAt ? format(new Date(selectedUser.createdAt), 'MMM d, yyyy') : '-'}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">Admin Status</Label>
                  <Badge variant={selectedUser.isAdmin ? 'destructive' : 'secondary'}>
                    {selectedUser.isAdmin ? 'Admin' : 'Regular User'}
                  </Badge>
                </div>
                {selectedUser.stripeCustomerId && (
                  <div className="col-span-2">
                    <Label className="text-muted-foreground">Stripe Customer</Label>
                    <p className="font-mono text-xs">{selectedUser.stripeCustomerId}</p>
                  </div>
                )}
                {selectedUser.referredByAffiliateId && (
                  <div className="col-span-2">
                    <Label className="text-muted-foreground">Referred By</Label>
                    <p className="font-mono text-xs">{selectedUser.referredByAffiliateId}</p>
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setShowUserModal(false)}>
                  Close
                </Button>
                <Button
                  variant={selectedUser.isAdmin ? "destructive" : "default"}
                  onClick={() => {
                    if (selectedUser.id === currentUser?.id) {
                      toast({ title: "Error", description: "Cannot modify your own admin status", variant: "destructive" });
                      return;
                    }
                    toggleAdminMutation.mutate({ userId: selectedUser.id, isAdmin: !selectedUser.isAdmin });
                    setShowUserModal(false);
                  }}
                  disabled={toggleAdminMutation.isPending || selectedUser.id === currentUser?.id}
                >
                  {selectedUser.isAdmin ? 'Remove Admin' : 'Make Admin'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Feed Detail Modal */}
      <Dialog open={showFeedDetailModal} onOpenChange={setShowFeedDetailModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LinkIcon className="h-5 w-5 text-blue-500" />
              Feed Details
            </DialogTitle>
          </DialogHeader>
          {selectedFeedDetail && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Name</span>
                  <span className="text-sm">{selectedFeedDetail.name}</span>
                </div>
                {selectedFeedDetail.url && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">URL</span>
                    <a
                      href={selectedFeedDetail.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-blue-600 hover:underline flex items-center gap-1"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>

              {(() => {
                const sp = selectedFeedDetail.searchParams as any;
                if (!sp) return null;
                return (
                  <div className="space-y-3 pt-3 border-t">
                    <div className="text-sm font-medium">Search Parameters</div>

                    {sp?.booleanQuery && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">Boolean Query</div>
                        <code className="block bg-muted p-2 rounded text-xs break-all">{String(sp.booleanQuery)}</code>
                      </div>
                    )}

                    {sp?.keywordGroups?.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-muted-foreground">
                          Keyword Groups <Badge variant="outline" className="ml-1 text-[10px]">{sp.groupsLogic || 'OR'}</Badge>
                        </div>
                        {sp.keywordGroups.map((group: any, idx: number) => (
                          <div key={idx} className="bg-muted/50 rounded p-2 text-xs">
                            <div className="flex items-center gap-2 mb-1">
                              <Badge variant="secondary" className="text-[10px]">Group {idx + 1}</Badge>
                              <Badge variant="outline" className="text-[10px]">{group.logic || 'OR'}</Badge>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {group.keywords?.map((kw: string, i: number) => (
                                <Badge key={i} variant="secondary" className="text-[10px]">{kw}</Badge>
                              ))}
                            </div>
                            {group.exclude?.length > 0 && (
                              <div className="mt-1 pt-1 border-t border-red-200">
                                <span className="text-[10px] text-red-600 font-medium">Exclude: </span>
                                {group.exclude.map((ex: string, i: number) => (
                                  <Badge key={i} variant="outline" className="text-[10px] border-red-200 text-red-600 ml-1">{ex}</Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {sp?.negativeKeywords?.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-red-600">Global Exclusions</div>
                        <div className="flex flex-wrap gap-1">
                          {sp.negativeKeywords.map((kw: string, i: number) => (
                            <Badge key={i} variant="outline" className="text-[10px] border-red-200 text-red-600">{kw}</Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <DialogFooter>
                <Button variant="outline" onClick={() => setShowFeedDetailModal(false)}>Close</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Filter Template Detail Modal */}
      <Dialog open={showFilterDetailModal} onOpenChange={setShowFilterDetailModal}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Filter className="h-5 w-5 text-green-500" />
              Filter Details
            </DialogTitle>
          </DialogHeader>
          {selectedFilterDetail && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b">
                <span className="text-lg font-medium">{selectedFilterDetail.name}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                {selectedFilterDetail.targetType && selectedFilterDetail.targetType !== 'both' && (
                  <div className="col-span-2">
                    <span className="font-medium text-muted-foreground">Target Type:</span>
                    <span className="ml-2">{selectedFilterDetail.targetType}</span>
                  </div>
                )}

                {(selectedFilterDetail.minFollowers || selectedFilterDetail.maxFollowers) && (
                  <div className="col-span-2">
                    <span className="font-medium text-muted-foreground">Follower Range:</span>
                    <span className="ml-2">{selectedFilterDetail.minFollowers || 0} - {selectedFilterDetail.maxFollowers || 'âˆž'}</span>
                  </div>
                )}
              </div>

              {([...(selectedFilterDetail.authorTitleKeywords || []), ...(selectedFilterDetail.authorPositionKeywords || [])].length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">Content Keywords</div>
                  <div className="flex flex-wrap gap-1">
                    {[...(selectedFilterDetail.authorTitleKeywords || []), ...(selectedFilterDetail.authorPositionKeywords || [])].map((kw, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">{kw}</Badge>
                    ))}
                  </div>
                </div>
              ))}

              {([...(selectedFilterDetail.negativeAuthorTitleKeywords || []), ...(selectedFilterDetail.negativeAuthorPositionKeywords || [])].length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-red-600">Negative Keywords</div>
                  <div className="flex flex-wrap gap-1">
                    {[...(selectedFilterDetail.negativeAuthorTitleKeywords || []), ...(selectedFilterDetail.negativeAuthorPositionKeywords || [])].map((kw, i) => (
                      <Badge key={i} variant="outline" className="text-xs border-red-200 text-red-600">{kw}</Badge>
                    ))}
                  </div>
                </div>
              ))}

              {selectedFilterDetail.authorLocations && selectedFilterDetail.authorLocations.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">Author Locations</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.authorLocations.map((loc, i) => (
                      <Badge key={i} variant="outline" className="text-xs">{loc}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedFilterDetail.authorTitleKeywords && selectedFilterDetail.authorTitleKeywords.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">Title Keywords</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.authorTitleKeywords.map((kw, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">{kw}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedFilterDetail.negativeAuthorTitleKeywords && selectedFilterDetail.negativeAuthorTitleKeywords.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-red-600">Negative Title Keywords</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.negativeAuthorTitleKeywords.map((kw, i) => (
                      <Badge key={i} variant="outline" className="text-xs border-red-200 text-red-600">{kw}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedFilterDetail.authorPositionKeywords && selectedFilterDetail.authorPositionKeywords.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">Position Keywords</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.authorPositionKeywords.map((kw, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">{kw}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedFilterDetail.negativeAuthorPositionKeywords && selectedFilterDetail.negativeAuthorPositionKeywords.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-red-600">Negative Position Keywords</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.negativeAuthorPositionKeywords.map((kw, i) => (
                      <Badge key={i} variant="outline" className="text-xs border-red-200 text-red-600">{kw}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedFilterDetail.industryKeywords && selectedFilterDetail.industryKeywords.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">Industries</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.industryKeywords.map((ind, i) => (
                      <Badge key={i} variant="outline" className="text-xs">{ind}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {selectedFilterDetail.badges && selectedFilterDetail.badges.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground">Badges</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedFilterDetail.badges.map((badge, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">{badge}</Badge>
                    ))}
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setShowFilterDetailModal(false)}>Close</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

