import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { CheckCircle2, Circle, ArrowRight, ExternalLink, Loader2, UserCircle, Building2, Zap, Crown, Lock, Plus } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { insertRentedAccountRequestSchema } from "@shared/schema";

interface SetupWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SetupStep = "account" | "page" | "campaign" | "complete";

interface OwnedLinkedinAccount {
  id: string;
  displayName: string;
  status: string;
  accountType: string;
}

interface LinkedinPage {
  id: string;
  pageName: string;
  isVerified?: boolean;
}

interface Campaign {
  id: string;
  name: string;
  status: string;
}

// Schemas
const rentedAccountFormSchema = insertRentedAccountRequestSchema
  .omit({ userId: true })
  .extend({
    campaignId: z.string().optional().nullable(),
  });

const addPageSchema = z.object({
  pageUrl: z.string().url("Must be a valid LinkedIn company page URL"),
  pageName: z.string().min(1, "Page name is required"),
  pageUrn: z.string().min(1, "Page URN is required").refine(
    (urn) => urn.startsWith("urn:li:"),
    "Invalid organization URN format"
  ),
});

export function SetupWizard({ open, onOpenChange }: SetupWizardProps) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [internalStep, setInternalStep] = useState<SetupStep>("account");
  const [accountType, setAccountType] = useState<"personal" | "virtual">("personal");

  const { data: accounts } = useQuery<OwnedLinkedinAccount[]>({
    queryKey: ["/api/linkedin-accounts"],
    enabled: open,
  });

  const { data: pages } = useQuery<LinkedinPage[]>({
    queryKey: ["/api/linkedin-pages"],
    enabled: open,
  });

  const { data: campaigns } = useQuery<Campaign[]>({
    queryKey: ["/api/campaigns"],
    enabled: open,
  });

  const { data: entitlements } = useQuery({
    queryKey: ["/api/subscription/entitlements"],
    enabled: open,
  });

  // Derived state
  const hasAccount = accounts && accounts.length > 0 && accounts.some(a => a.status === 'connected' || a.status === 'active');
  const hasPage = pages && pages.length > 0;
  const hasCampaign = campaigns && campaigns.length > 0;

  const completedSteps = [hasAccount, hasPage, hasCampaign].filter(Boolean).length;
  const progressPercent = (completedSteps / 3) * 100;

  // Sync internal step with actual progress on open
  useEffect(() => {
    if (open) {
      if (!hasAccount) setInternalStep("account");
      else if (!hasPage) setInternalStep("page");
      else if (!hasCampaign) setInternalStep("campaign");
      else setInternalStep("complete");
    }
  }, [open, hasAccount, hasPage, hasCampaign]);

  // Forms
  const rentedRequestForm = useForm<z.infer<typeof rentedAccountFormSchema>>({
    resolver: zodResolver(rentedAccountFormSchema),
    defaultValues: { campaignId: "", notes: "" },
  });

  const addPageForm = useForm<z.infer<typeof addPageSchema>>({
    resolver: zodResolver(addPageSchema),
    defaultValues: { pageUrl: "", pageName: "", pageUrn: "" },
  });

  // Mutations
  const rentedRequestMutation = useMutation({
    mutationFn: (data: z.infer<typeof rentedAccountFormSchema>) =>
      apiRequest("POST", "/api/rented-account-requests", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/rented-account-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/subscription/entitlements"] });
      toast({ title: "Page-Only Account request submitted" });
      setInternalStep("page"); // Move to next step
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Request failed", description: error.message });
    },
  });

  const addPageMutation = useMutation({
    mutationFn: (data: any) => apiRequest("POST", "/api/linkedin-pages", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] }); // Update checking for verification
      toast({ title: "Page added successfully" });
      addPageForm.reset();
      setInternalStep("campaign"); // Move to next step
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Failed to add page", description: error.message });
    },
  });

  const connectOwnedAccount = async () => {
    try {
      const response = await apiRequest("POST", "/api/linkedin/auth-url", { accountType: "owned" });
      const data = await response.json();
      if (data.url) window.location.href = data.url;
    } catch (error: any) {
      toast({ variant: "destructive", title: "Failed to start connection", description: error.message });
    }
  };

  const isRentedLimitReached = (entitlements as any)?.aggregatedEntitlements?.hasReachedRentedLimit || false;
  const canRequestRented = (entitlements as any)?.aggregatedEntitlements?.canRequestRentedAccounts && !isRentedLimitReached;

  // Step Content Renderers
  const renderAccountStep = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div
          className={`cursor-pointer rounded-xl border-2 p-4 flex flex-col items-center text-center gap-2 transition-all ${accountType === "personal" ? "border-primary bg-primary/5" : "border-muted hover:border-primary/50"
            }`}
          onClick={() => setAccountType("personal")}
        >
          <UserCircle className={`h-8 w-8 ${accountType === "personal" ? "text-primary" : "text-muted-foreground"}`} />
          <div>
            <div className="font-semibold text-sm">Personal Profile</div>
            <div className="text-xs text-muted-foreground">Connect your own LinkedIn</div>
          </div>
        </div>
        <div
          className={`cursor-pointer rounded-xl border-2 p-4 flex flex-col items-center text-center gap-2 transition-all ${accountType === "virtual" ? "border-primary bg-primary/5" : "border-muted hover:border-primary/50"
            }`}
          onClick={() => setAccountType("virtual")}
        >
          <Crown className={`h-8 w-8 ${accountType === "virtual" ? "text-primary" : "text-muted-foreground"}`} />
          <div>
            <div className="font-semibold text-sm">Page-Only Account</div>
            <div className="text-xs text-muted-foreground">Rent a managed account</div>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t">
        {accountType === "personal" ? (
          <div className="text-center space-y-4">
            <p className="text-sm text-muted-foreground">
              Connect your LinkedIn profile to start automating engagement. We use secure OAuth connection.
            </p>
            <Button onClick={connectOwnedAccount} className="w-full">
              Connect Profile
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {!canRequestRented ? (
              <div className="text-center space-y-3">
                <div className="bg-amber-50 text-amber-800 p-3 rounded-md text-xs flex items-center gap-2">
                  <Lock className="h-4 w-4" />
                  <span>You need a premium plan to request a Page-Only Account.</span>
                </div>
                <Button variant="outline" className="w-full" onClick={() => window.location.href = "/subscription"}>
                  Upgrade Subscription
                </Button>
              </div>
            ) : (
              <Form {...rentedRequestForm}>
                <form onSubmit={rentedRequestForm.handleSubmit(data => rentedRequestMutation.mutate(data))} className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Submit a request for a Page-Only Account. We'll assign an account within 72 hours.
                  </p>
                  <FormField name="notes" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Notes (Optional)</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="E.g. I need an account in Tech industry..." />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <Button type="submit" className="w-full" disabled={rentedRequestMutation.isPending}>
                    {rentedRequestMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    Submit Request
                  </Button>
                </form>
              </Form>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const renderPageStep = () => (
    <div className="space-y-4">
      {hasPage ? (
        <div className="space-y-4">
          <div className="bg-green-50 border border-green-100 rounded-lg p-3 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-green-800">You have connected pages!</p>
              <p className="text-xs text-green-700 mt-1">
                {pages?.map(p => p.pageName).join(", ")}
              </p>
            </div>
          </div>
          <Button onClick={() => setInternalStep("campaign")} className="w-full">
            Next: Create Campaign
          </Button>
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or add another</span>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground mb-4">
          Add a LinkedIn Company Page to run ads. Essential for Page-Only Accounts.
        </p>
      )}

      <Form {...addPageForm}>
        <form onSubmit={addPageForm.handleSubmit(data => addPageMutation.mutate(data))} className="space-y-3">
          <FormField name="pageName" render={({ field }) => (
            <FormItem>
              <FormLabel>Page Name</FormLabel>
              <FormControl><Input {...field} placeholder="e.g. Acme Corp" /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <FormField name="pageUrl" render={({ field }) => (
            <FormItem>
              <FormLabel>Page URL</FormLabel>
              <FormControl><Input {...field} placeholder="https://linkedin.com/company/acme" /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <FormField name="pageUrn" render={({ field }) => (
            <FormItem>
              <div className="flex justify-between">
                <FormLabel>Organization URN</FormLabel>
                <a href="https://www.linkedin.com/help/linkedin/answer/a428070/find-your-linkedin-account-id?lang=en" target="_blank" rel="noopener noreferrer" className="text-[10px] text-primary hover:underline flex items-center gap-1">
                  How to find? <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
              <FormControl><Input {...field} placeholder="urn:li:organization:123456" /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <Button type="submit" className="w-full" disabled={addPageMutation.isPending}>
            {addPageMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
            Add Company Page
          </Button>
        </form>
      </Form>
    </div>
  );

  const renderCampaignStep = () => (
    <div className="space-y-6 py-4 text-center">
      <div className="mx-auto h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center">
        <Zap className="h-10 w-10 text-primary" />
      </div>
      <div>
        <h3 className="text-lg font-bold">Ready to Launch!</h3>
        <p className="text-sm text-muted-foreground max-w-xs mx-auto mt-2">
          You have the necessary assets. Let's create your first automated campaign.
        </p>
      </div>

      <Button
        size="lg"
        className="w-full font-bold shadow-md"
        onClick={() => {
          onOpenChange(false);
          setLocation("/campaigns");
        }}
      >
        <Zap className="h-4 w-4 mr-2" />
        Launch Campaign Wizard
      </Button>

      <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
        Close Setup
      </Button>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg">Get Started with WarmLike</DialogTitle>
          <DialogDescription>
            Complete these steps to start automating your LinkedIn engagement
          </DialogDescription>
        </DialogHeader>

        <div className="my-4">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="text-muted-foreground font-medium uppercase tracking-wider text-[10px]">Setup Progress</span>
            <span className="font-semibold text-primary">{completedSteps}/3 completed</span>
          </div>
          <Progress value={progressPercent} className="h-1.5 bg-muted" />
        </div>

        {/* Custom Stepper Navigation - Non-clickable, just visual indicator of current phase */}
        <div className="flex border-b mb-6">
          <div className={`flex-1 pb-2 text-center text-xs font-semibold border-b-2 transition-colors ${internalStep === 'account' ? 'border-primary text-primary' : hasAccount ? 'border-green-500 text-green-600' : 'border-transparent text-muted-foreground'}`}>
            1. Account
          </div>
          <div className={`flex-1 pb-2 text-center text-xs font-semibold border-b-2 transition-colors ${internalStep === 'page' ? 'border-primary text-primary' : hasPage ? 'border-green-500 text-green-600' : 'border-transparent text-muted-foreground'}`}>
            2. Page
          </div>
          <div className={`flex-1 pb-2 text-center text-xs font-semibold border-b-2 transition-colors ${internalStep === 'campaign' ? 'border-primary text-primary' : hasCampaign ? 'border-green-500 text-green-600' : 'border-transparent text-muted-foreground'}`}>
            3. Campaign
          </div>
        </div>

        <div className="min-h-[300px]">
          {internalStep === "account" && renderAccountStep()}
          {internalStep === "page" && renderPageStep()}
          {internalStep === "campaign" && renderCampaignStep()}
          {internalStep === "complete" && (
            <div className="text-center py-8">
              <CheckCircle2 className="h-16 w-16 text-green-500 mx-auto mb-4" />
              <h3 className="text-xl font-bold">All Set!</h3>
              <p className="text-muted-foreground mb-6">You have completed all setup steps.</p>
              <Button onClick={() => onOpenChange(false)} className="w-full">
                Go to Dashboard
              </Button>
            </div>
          )}
        </div>

        {internalStep !== "complete" && internalStep !== "campaign" && (
          <DialogFooter className="mt-4 flex-col sm:flex-row gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)} className="w-full sm:w-auto text-xs">
              I'll do this later
            </Button>
            <div className="flex-1" />
            {/* Logic to allow skipping if steps are strictly sequential? Or just rely on form submission to advance. */}
            {((internalStep === "account" && hasAccount) || (internalStep === "page" && hasPage)) && (
              <Button variant="outline" size="sm" onClick={() => setInternalStep(s => s === "account" ? "page" : "campaign")} className="w-full sm:w-auto">
                Next Step <ArrowRight className="h-3 w-3 ml-2" />
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

