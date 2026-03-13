import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { User, Bell } from "lucide-react";

export default function Settings() {
  const { data: user, isLoading } = useQuery<{
    id: number;
    username: string;
    email: string;
    subscriptionTier: string | null;
    subscriptionStatus: string | null;
  }>({
    queryKey: ["/api/auth/me"],
  });

  return (
    <div className="p-4 lg:p-6 space-y-4">
      <Tabs defaultValue="account" className="w-full">
        <TabsList className="h-8">
          <TabsTrigger value="account" className="text-xs h-6 px-3" data-testid="tab-account">
            <User className="h-3 w-3 mr-1.5" />
            Account
          </TabsTrigger>
          <TabsTrigger value="notifications" className="text-xs h-6 px-3" data-testid="tab-notifications">
            <Bell className="h-3 w-3 mr-1.5" />
            Notifications
          </TabsTrigger>
        </TabsList>

        <TabsContent value="account" className="mt-4 space-y-4">
          <Card className="border shadow-sm" data-testid="card-account-info">
            <CardHeader className="p-3 pb-2">
              <CardTitle className="text-sm font-medium">Account Information</CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0">
              {isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-4 w-64" />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">Username</p>
                    <p className="text-sm font-medium" data-testid="text-username">{user?.username}</p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">Email</p>
                    <p className="text-sm font-medium" data-testid="text-email">{user?.email}</p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">Subscription</p>
                    <Badge variant="secondary" className="text-xs px-1.5 py-0 h-5" data-testid="text-subscription-tier">
                      {user?.subscriptionTier || "Free"}
                    </Badge>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">Status</p>
                    <Badge
                      variant={user?.subscriptionStatus === "active" ? "default" : "secondary"}
                      className="text-xs px-1.5 py-0 h-5"
                      data-testid="text-subscription-status"
                    >
                      {user?.subscriptionStatus || "Inactive"}
                    </Badge>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="mt-4">
          <Card className="border shadow-sm">
            <CardHeader className="p-3 pb-2">
              <CardTitle className="text-sm font-medium">Notification Preferences</CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0">
              <p className="text-xs text-muted-foreground">
                Notification settings coming soon. Configure email alerts and in-app notifications.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
