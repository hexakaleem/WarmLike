import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Webhook, Check, Copy, ExternalLink, FileSpreadsheet } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useSubscription } from "@/hooks/use-subscription";
import { PricingModal } from "@/components/pricing-modal";
import { UpgradeGate } from "@/components/upgrade-gate";

export default function Integrations() {
  const { toast } = useToast();
  const [webhookUrl, setWebhookUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [showPricingModal, setShowPricingModal] = useState(false);
  const { isActive } = useSubscription();

  const { data: campaignsData = [], isLoading: isLoadingCampaigns } = useQuery<any[]>({
    queryKey: ["/api/campaigns"],
  });

  const { data: campaignWebhookData, isLoading: isLoadingWebhook } = useQuery({
    queryKey: selectedCampaignId ? ["/api/campaigns", selectedCampaignId, "webhook"] : ["/api/campaigns", "no-hook"],
    queryFn: async () => {
      if (!selectedCampaignId) return { webhook: null };
      const res = await apiRequest("GET", `/api/campaigns/${selectedCampaignId}/webhook`);
      return await res.json();
    },
    enabled: !!selectedCampaignId,
  });

  useEffect(() => {
    if (campaignWebhookData?.webhook?.url) {
      setWebhookUrl(campaignWebhookData.webhook.url);
    } else {
      setWebhookUrl("");
    }
  }, [campaignWebhookData]);

  const saveWebhookMutation = useMutation({
    mutationFn: async (url: string) => {
      if (!isActive) {
        setShowPricingModal(true);
        throw new Error("Subscription required");
      }
      if (!selectedCampaignId) throw new Error("No campaign selected");
      return apiRequest("PUT", `/api/campaigns/${selectedCampaignId}/webhook`, { url });
    },
    onSuccess: () => {
      if (selectedCampaignId) queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedCampaignId, "webhook"] });
      toast({ title: "Webhook saved", description: "Webhook updated for campaign." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message || "Failed to save webhook", variant: "destructive" });
    },
  });

  const examplePayload = `{
  "timestamp": "2024-01-15T10:30:00Z",
  "account": "John Smith",
  "campaign": "Tech Leaders Feed",
  "campaignId": "abc123-def456",
  "reactionType": "like",
  "postUrl": "https://linkedin.com/posts/...",
  "postId": "urn:li:activity:12345",
  "postContent": "Excited to announce our new...",
  "authorName": "Jane Doe",
  "authorProfileUrl": "https://linkedin.com/in/janedoe",
  "authorHeadline": "CEO at TechCorp",
  "authorLocation": "San Francisco, CA",
  "authorIndustry": "Technology",
  "authorFollowers": 15000,
  "isCompanyPost": false
}`;

  const copyPayload = () => {
    navigator.clipboard.writeText(examplePayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="p-4 lg:p-6 space-y-4">
      {!isActive && (
        <UpgradeGate
          feature="Webhooks & Integrations"
          description="Connect your LinkedIn automation with external tools like Zapier or Google Sheets. Upgrade to enable real-time webhooks."
          variant="banner"
        />
      )}
      <Card className="border shadow-sm" data-testid="card-webhook-config">
        <CardHeader className="p-3 pb-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-primary/10">
              <Webhook className="h-3.5 w-3.5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-sm font-medium">Webhook Integration</CardTitle>
              <p className="text-xs text-muted-foreground">Receive real-time notifications</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-3 pt-0 space-y-3">
          {isLoadingCampaigns ? (
            <Skeleton className="h-8 w-full" />
          ) : (
            <div className="flex gap-2">
              <select
                value={selectedCampaignId || ""}
                onChange={(e) => setSelectedCampaignId(e.target.value || null)}
                className="h-8 text-xs px-2 rounded border"
                data-testid="select-campaign"
              >
                <option value="">Select campaign...</option>
                {campaignsData.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <Input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-webhook-url.com/endpoint"
                className="h-8 text-xs"
                data-testid="input-webhook-url"
              />
              <Button
                size="sm"
                onClick={() => saveWebhookMutation.mutate(webhookUrl)}
                disabled={saveWebhookMutation.isPending || !selectedCampaignId}
                className="h-8 text-xs px-3"
                data-testid="button-save-webhook"
              >
                {saveWebhookMutation.isPending ? "Saving..." : "Save"}
              </Button>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium">Example Payload</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={copyPayload}
                className="h-6 text-xs px-2"
                data-testid="button-copy-payload"
              >
                {copied ? <Check className="h-3 w-3 mr-1" /> : <Copy className="h-3 w-3 mr-1" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="text-xs bg-muted p-2 rounded-md overflow-x-auto font-mono" data-testid="code-example-payload">
              {examplePayload}
            </pre>
          </div>
        </CardContent>
      </Card>

      <Card className="border shadow-sm" data-testid="card-google-sheets">
        <CardHeader className="p-3 pb-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-md bg-green-500/10">
              <FileSpreadsheet className="h-3.5 w-3.5 text-green-600" />
            </div>
            <div>
              <CardTitle className="text-sm font-medium">Google Sheets Integration</CardTitle>
              <p className="text-xs text-muted-foreground">Track reactions in spreadsheets</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-3 pt-0 space-y-3">
          <p className="text-xs text-muted-foreground">
            Want to track all the reactions and their data to Google Sheets? Use this 100% free Google Sheets Add-on.
          </p>
          <Button
            size="sm"
            onClick={() => window.open("https://workspace.google.com/marketplace/app/webhooks_for_sheets/860288437469", "_blank")}
            className="h-8 text-xs"
            data-testid="button-google-sheets-addon"
          >
            <ExternalLink className="h-3 w-3 mr-1.5" />
            Get Your Google Sheet Webhook
          </Button>
        </CardContent>
      </Card>
      {showPricingModal && (
        <PricingModal
          isOpen={showPricingModal}
          onOpenChange={setShowPricingModal}
          featureName="Webhook Integrations"
          description="Send real-time notifications to your external systems. Upgrade to a paid plan to enable webhook integrations."
        />
      )}
    </div>
  );
}
