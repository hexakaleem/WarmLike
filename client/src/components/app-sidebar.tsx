import {
  LayoutDashboard,
  Zap,
  CreditCard,
  BarChart3,
  Settings,
  LogOut,
  Filter,
  Gift,
  Users,
  ChevronRight,
  User as UserIcon,
  AlertTriangle,
  Building2,
  Rss,
  PlayCircle,
  ShieldCheck,
  MessageSquare,
  Cpu,
  UserPlus,
  Webhook,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Link, useLocation } from "wouter";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import type { User } from "@shared/schema";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import warmlike_logo from "@assets/warmlike-logo.png";

const navGroups = [
  {
    label: "",
    items: [
      {
        title: "Dashboard",
        url: "/dashboard",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    label: "BOOSTS",
    items: [
      {
        title: "Profile Campaigns",
        url: "/profile-campaigns",
        icon: Zap,
      },
      {
        title: "Page Campaigns",
        url: "/page-campaigns",
        icon: PlayCircle,
      },
    ],
  },
  {
    label: "Targets",
    items: [
      {
        title: "Post Feeds",
        url: "/feeds",
        icon: Rss,
      },
      {
        title: "Prospect Filters",
        url: "/filters",
        icon: Filter,
      },
    ],
  },
  {
    label: "Assets",
    items: [
      {
        title: "Profile Ads",
        url: "/own-accounts",
        icon: UserIcon,
      },
      {
        title: "Page Ads",
        url: "/pages",
        icon: Building2,
      },
      {
        title: "LinkedIn Accounts",
        url: "/virtual-accounts",
        icon: Cpu,
      },
    ],
  },
  {
    label: "EXTRAS",
    items: [
      {
        title: "Performance",
        url: "/statistics",
        icon: BarChart3,
      },
      {
        title: "Filtered Connect",
        url: "/smart-connect",
        icon: Users,
      },
      {
        title: "Smart Reply",
        url: "/auto-reply",
        icon: MessageSquare,
      },
      {
        title: "Integrations",
        url: "/integrations",
        icon: Webhook,
      },
    ],
  },
  {
    label: "Billing",
    items: [
      {
        title: "Subscriptions",
        url: "/subscription",
        icon: CreditCard,
      },
      {
        title: "Affiliate",
        url: "/affiliate",
        icon: Gift,
      },
    ],
  },
];

export function AppSidebar() {
  const [location] = useLocation();
  const { toast } = useToast();

  useEffect(() => {
    const timer = setTimeout(() => {
      const activeItem = document.querySelector('[data-sidebar-active="true"]');
      if (activeItem) {
        activeItem.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [location]);

  const { data: currentUser } = useQuery<User>({
    queryKey: ["/api/auth/me"],
  });

  const { data: accounts } = useQuery<any[]>({
    queryKey: ["/api/linkedin-accounts"],
  });

  const { data: pages } = useQuery<any[]>({
    queryKey: ["/api/linkedin-pages"],
  });

  const { data: campaigns } = useQuery<any[]>({
    queryKey: ["/api/campaigns"],
  });

  const { data: targets } = useQuery<any[]>({
    queryKey: ["/api/filters"],
  });

  const getWarning = (url: string) => {
    if (url === "/filters" && targets?.length === 0) {
      return "No target rules defined yet";
    }
    if (url === "/own-accounts" && accounts?.filter(a => a.accountType === 'owned').length === 0) {
      return "No personal profile connected";
    }
    if (url === "/virtual-accounts") {
      const hasPendingVirtualSetup = accounts?.some(a => a.accountType === 'rented' && a.setupStatus !== 'completed');
      if (hasPendingVirtualSetup) return "Page-only account setup incomplete";
    }
    if (url === "/page-ads") {
      const hasUnverifiedPages = pages?.some(p => !p.isVerified);
      if (hasUnverifiedPages) return "One or more pages require verification";
    }
    if (url === "/campaigns") {
      const hasPendingApproval = campaigns?.some(c => c.status === 'pending_approval' || c.approvalStatus === 'pending');
      if (hasPendingApproval) return "Campaigns awaiting admin approval";
    }
    return null;
  };

  const handleLogout = async () => {
    try {
      await apiRequest("POST", "/api/auth/logout");
      queryClient.clear();
      window.location.href = "/login";
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Logout failed",
        description: error.message,
      });
    }
  };

  const isActive = (url: string) => {
    if (url === "/personal-accounts") {
      return location === "/personal-accounts" || location === "/profile-ads" || location === "/connections" || location === "/accounts";
    }
    if (url === "/virtual-accounts") {
      return location === "/virtual-accounts";
    }
    if (url === "/page-ads") {
      return location === "/page-ads" || location === "/pages";
    }
    if (url === "/targets") {
      return location === "/targets" || location === "/filters";
    }
    return location === url;
  };

  return (
    <Sidebar className="border-r border-border/50 sidebar-gradient" data-testid="sidebar">
      <div className="p-6">
        <div className="flex items-center gap-1 px-2 mt-[-10px] mb-[-10px] pt-[-5px] pb-[-5px] pl-[0px] pr-[0px] ml-[-8px] mr-[-8px]">
          <img src={warmlike_logo} alt="" className="h-10 w-10 rounded-full ml-[0px] mr-[0px] mt-[-4px] mb-[0px]" />
          <span className="text-xl font-bold text-[#0a6cc2] pt-[0px] pb-[0px] ml-[-9px] mr-[-9px]">armLike</span>
        </div>
      </div>
      <SidebarContent className="px-4 gap-[12px]">
        {navGroups.map((group, idx) => (
          <SidebarGroup key={group.label || idx} className="p-0">
            {group.label && (
              <SidebarGroupLabel className="text-[11px] font-semibold text-muted-foreground/60 uppercase tracking-widest px-3 mb-1 mt-[-3px]">
                {group.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu className="gap-px">
                {group.items.map((item) => {
                  const active = isActive(item.url);
                  return (
                    <SidebarMenuItem key={item.title} data-sidebar-active={active ? "true" : "false"}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        className={`group relative h-[34px] px-3 rounded-lg transition-all duration-200 ease-out ${active
                          ? "bg-primary/10 text-primary font-medium"
                          : "text-foreground/80 hover:bg-muted/50 hover:text-foreground hover:pl-4"
                          }`}
                      >
                        <Link href={item.url}>
                          <item.icon className={`h-4 w-4 transition-colors duration-200 ${active ? "text-primary" : "text-foreground/70 group-hover:text-foreground"}`} />
                          <span className="text-[13px]">{item.title}</span>
                          {getWarning(item.url) && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <AlertTriangle className="ml-auto h-3.5 w-3.5 text-amber-500 animate-pulse shrink-0" />
                              </TooltipTrigger>
                              <TooltipContent side="right" className="text-[10px] bg-amber-500 text-white border-none">
                                {getWarning(item.url)}
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {active && !getWarning(item.url) && (
                            <div className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="p-4 mt-auto">
        <div className="bg-card/40 border border-border/50 rounded-xl p-3 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Avatar className="h-9 w-9 border border-border">
              <AvatarFallback className="bg-primary/5 text-primary text-xs font-bold">
                {currentUser?.username?.substring(0, 2).toUpperCase() || <UserIcon className="h-4 w-4" />}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col min-w-0 ml-[8px] mr-[8px]">
              <span className="text-sm font-semibold truncate leading-none mb-1">
                {currentUser?.username || "Account"}
              </span>
              <span className="text-[11px] text-muted-foreground truncate">
                {currentUser?.email || "Manage account"}
              </span>
            </div>
            <Link href="/settings" className="ml-auto text-muted-foreground hover:text-foreground transition-colors">
              <Settings className="h-4 w-4" />
            </Link>
          </div>

          <Button
            variant="ghost"
            className="w-full justify-start gap-3 h-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all duration-200 rounded-lg group/logout"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
            <span className="text-xs font-medium ml-[11px] mr-[11px]">Log out</span>
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
