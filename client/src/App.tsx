import { Switch, Route, Redirect, useLocation } from "wouter";
import * as React from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { ProtectedRoute } from "@/components/protected-route";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/landing";
import LandingAnimated from "@/pages/landing-animated";
import LandingStatic from "@/pages/landing-static";
import Login from "@/pages/login";
import ResetPassword from "@/pages/reset-password";
import Dashboard from "@/pages/dashboard";
import Targets from "@/pages/targets";
import PersonalAccounts from "@/pages/personal-accounts";
import VirtualAccounts from "@/pages/virtual-accounts";
import Subscription from "@/pages/subscription";
import Statistics from "@/pages/statistics";
import Settings from "@/pages/settings";
import Admin from "@/pages/admin";
import Referral from "@/pages/referral";
import Affiliate from "@/pages/affiliate";
import Privacy from "@/pages/privacy";
import Terms from "@/pages/terms";
import Feeds from "@/pages/feeds";
import ProfileCampaigns from "@/pages/profile-campaigns";
import PageCampaigns from "@/pages/page-campaigns";
import PagesManagement from "@/pages/pages";
import SmartConnect from "@/pages/smart-connect";
import AutoReply from "@/pages/auto-reply";
import Integrations from "@/pages/integrations";
import { User } from "@shared/schema";

function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [showBanner, setShowBanner] = React.useState(true);
  const [showProspectBanner, setShowProspectBanner] = React.useState(true);
  const { data: user, isLoading } = useQuery<User>({
    queryKey: ["/api/auth/me"],
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

   if (!user) {
     return <Redirect to="/login" />;
   }

  // Page title/description map
  const getPageDetail = (path: string) => {
    if (path.startsWith("/dashboard")) return { title: "Dashboard", desc: "Warmlike for Your LinkedIn" };
    if (path.startsWith("/feeds")) return { title: "Post Feeds", desc: "Keywords relevant to your offer" };
    if (path.startsWith("/filters")) return { title: "Prospect Filters", desc: "Narrow down to your markets" };
    if (path.startsWith("/own-accounts")) return { title: "Profile Ads", desc: "Manage your own or partner LinkedIn profiles" };
    if (path.startsWith("/virtual-accounts")) return { title: "LinkedIn Accounts", desc: "Manage accounts for profile/page or page-only campaigns" };
    if (path.startsWith("/pages")) return { title: "Page Ads", desc: "Manage your LinkedIn company pages" };
    if (path.startsWith("/profile-campaigns")) return { title: "Profile Campaigns", desc: "Organic traffic for your profile" };
    if (path.startsWith("/page-campaigns")) return { title: "Page Campaigns", desc: "Traffic for Your Company Page" };
    if (path.startsWith("/statistics")) return { title: "Performance Data", desc: "Analyze performance and metrics" };
    if (path.startsWith("/smart-connect")) return { title: "Filtered Connect", desc: "Selective Outreach w/o SPAM" };
    if (path.startsWith("/auto-reply")) return { title: "Smart Reply", desc: "Follow-up Sequences" };
    if (path.startsWith("/integrations")) return { title: "Integrations", desc: "Connect external services" };
    if (path.startsWith("/subscription")) return { title: "Subscriptions", desc: "Manage your plan and invoices" };
    if (path.startsWith("/settings")) return { title: "Account Settings", desc: "Security and preferences" };
    if (path.startsWith("/affiliate")) return { title: "Affiliate Program", desc: "Earn rewards for referrals" };
    if (path.startsWith("/app-console-ops")) return { title: "Admin Console", desc: "System administration" };
    return { title: "WarmLike", desc: "Premium LinkedIn Automation" };
  };

  const { title, desc } = getPageDetail(location);

  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      {/* Skip Navigation for Accessibility */}
      <a href="#main-content" className="skip-nav">
        Skip to main content
      </a>
      <div className="flex h-screen w-full overflow-hidden bg-background">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          <header className="flex items-center justify-between px-4 lg:px-6 h-16 border-b border-border/40 bg-background/50 backdrop-blur-md sticky top-0 z-50">
            <div className="flex items-center gap-4">
              <SidebarTrigger className="h-9 w-9" data-testid="button-sidebar-toggle" />
              <div className="hidden sm:block">
                <h1 className="text-sm font-semibold tracking-tight">{title}</h1>
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-medium">{desc}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div id="header-actions" className="flex items-center gap-2" />
              <div className="h-4 w-[1px] bg-border/60 mx-1" />
              <ThemeToggle />
            </div>
          </header>
          {showBanner && location === "/feeds" && (
            <div className="bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200/50 dark:border-amber-900/30 px-4 py-2 flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
                <p className="text-[12px] font-medium leading-relaxed">Posts pull for warmliking them is limited to up to 100 posts per 15 minutes. If your post feed is more frequent, consider using less popular keywords or creating multiple post feeds for better coverage.</p>
              </div>
              <button
                onClick={() => setShowBanner(false)}
                className="text-amber-500 hover:text-amber-700 dark:hover:text-amber-400 transition-colors p-1"
                aria-label="Close notification"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
          {showProspectBanner && location === "/filters" && (
            <div className="bg-blue-50 dark:bg-blue-950/20 border-b border-blue-200/50 dark:border-blue-900/30 px-4 py-2 flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="flex items-center gap-2 text-blue-800 dark:text-blue-200">
                <p className="text-[12px] font-medium leading-relaxed">Prospect filters are applied to up to every 100 posts already pulled from the feed. If posts are frequent and some are not being pulled, narrowing your filters won't fix this. Consider using narrower filters for Filtered Connects while keeping your post feed targeting wide enough for warmliking.</p>
              </div>
              <button
                onClick={() => setShowProspectBanner(false)}
                className="text-blue-500 hover:text-blue-700 dark:hover:text-blue-400 transition-colors p-1"
                aria-label="Close notification"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
          <main id="main-content" className="flex-1 overflow-auto bg-slate-50/50 dark:bg-transparent" tabIndex={-1}>
            {children}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function Router() {
  return (
    <Switch>
      {/* Public routes */}
      <Route path="/" component={Landing} />
      <Route path="/how" component={LandingAnimated} />
      <Route path="/landing" component={LandingStatic} />
      <Route path="/login" component={Login} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route path="/ref/:code" component={Referral} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />

      {/* Dashboard - requires authentication only */}
      <Route path="/dashboard">
        <AuthenticatedLayout>
          <Dashboard />
        </AuthenticatedLayout>
      </Route>

      <Route path="/feeds">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <Feeds />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/filters">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <Targets />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/own-accounts">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <PersonalAccounts />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/virtual-accounts">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <VirtualAccounts />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/profile-campaigns">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <ProfileCampaigns />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/pages">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <PagesManagement />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/page-campaigns">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <PageCampaigns />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/smart-connect">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <SmartConnect />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/auto-reply">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <AutoReply />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route path="/integrations">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <Integrations />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      {/* Aliases and legacy routes */}
      <Route path="/campaigns" component={() => <Redirect to="/profile-campaigns" />} />
      <Route path="/targets" component={() => <Redirect to="/filters" />} />
      <Route path="/personal-accounts" component={() => <Redirect to="/own-accounts" />} />
      <Route path="/profile-ads" component={() => <Redirect to="/own-accounts" />} />
      <Route path="/page-ads" component={() => <Redirect to="/page-campaigns" />} />
      <Route path="/pages" component={() => <Redirect to="/page-campaigns" />} />
      <Route path="/accounts" component={() => <Redirect to="/own-accounts" />} />
      <Route path="/network" component={() => <Redirect to="/smart-connect" />} />

      {/* Subscription - accessible to all authenticated users */}
      <Route path="/subscription">
        <AuthenticatedLayout>
          <Subscription />
        </AuthenticatedLayout>
      </Route>

      {/* Statistics - requires active subscription */}
      <Route path="/statistics">
        <AuthenticatedLayout>
          <ProtectedRoute requireActive={false}>
            <Statistics />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      {/* Settings - accessible to all authenticated users */}
      <Route path="/settings">
        <AuthenticatedLayout>
          <Settings />
        </AuthenticatedLayout>
      </Route>

      {/* Affiliate - accessible to all authenticated users */}
      <Route path="/affiliate">
        <AuthenticatedLayout>
          <Affiliate />
        </AuthenticatedLayout>
      </Route>

      {/* Admin - requires admin access */}
      <Route path="/app-console-ops">
        <AuthenticatedLayout>
          <ProtectedRoute requireAdmin={true}>
            <Admin />
          </ProtectedRoute>
        </AuthenticatedLayout>
      </Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
