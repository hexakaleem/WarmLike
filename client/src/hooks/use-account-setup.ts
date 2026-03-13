import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface SetupPageResult {
  rentedProfileName: string;
  rentedProfileHeadline: string;
  companyName: string;
  organizationUrn: string;
}

interface VerifyAdminResult {
  verified: boolean;
  message?: string;
  setupStatus?: string;
}

export function useAccountSetup() {
  const { toast } = useToast();

  const setupAccountPageMutation = useMutation({
    mutationFn: async ({
      accountId,
      linkedinPageId,
    }: {
      accountId: string;
      linkedinPageId: string;
    }): Promise<SetupPageResult> => {
      const response = await apiRequest(
        "POST",
        `/api/linkedin-accounts/${accountId}/setup-page`,
        { linkedinPageId }
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Failed to link page",
        description: error.message,
      });
    },
  });

  const verifyAccountAdminMutation = useMutation({
    mutationFn: async (accountId: string): Promise<VerifyAdminResult> => {
      const response = await apiRequest(
        "POST",
        `/api/linkedin-accounts/${accountId}/verify-admin`
      );
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      if (data.verified) {
        toast({ title: "Admin access verified successfully" });
      } else {
        toast({
          variant: "destructive",
          title: "Verification failed",
          description: data.message || "Please ensure the profile is added as Content Admin on the company page.",
        });
      }
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Verification failed",
        description: error.message,
      });
    },
  });

  const verifyPageAdminMutation = useMutation({
    mutationFn: async ({
      pageId,
      accountId,
      virtualAccountId,
    }: {
      pageId: string;
      accountId?: string;
      virtualAccountId?: string;
    }): Promise<{ message: string }> => {
      const response = await apiRequest(
        "POST",
        `/api/linkedin-pages/${pageId}/verify-admin`,
        { accountId, virtualAccountId }
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/linkedin-pages"] });
      queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
      toast({ title: "Admin access verified successfully" });
    },
    onError: (error: any) => {
      toast({
        variant: "destructive",
        title: "Verification failed",
        description: error.message,
      });
    },
  });

  return {
    setupAccountPage: setupAccountPageMutation.mutate,
    setupAccountPageAsync: setupAccountPageMutation.mutateAsync,
    isSettingUpPage: setupAccountPageMutation.isPending,

    verifyAccountAdmin: verifyAccountAdminMutation.mutate,
    verifyAccountAdminAsync: verifyAccountAdminMutation.mutateAsync,
    isVerifyingAccountAdmin: verifyAccountAdminMutation.isPending,

    verifyPageAdmin: verifyPageAdminMutation.mutate,
    verifyPageAdminAsync: verifyPageAdminMutation.mutateAsync,
    isVerifyingPageAdmin: verifyPageAdminMutation.isPending,

    isLoading:
      setupAccountPageMutation.isPending ||
      verifyAccountAdminMutation.isPending ||
      verifyPageAdminMutation.isPending,
  };
}
