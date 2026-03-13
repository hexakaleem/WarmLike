import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get pending campaign approvals
router.get('/pending', async (req, res) => {
  try {
    const pendingCampaigns = await storage.getPendingApprovalCampaigns();
    res.json(pendingCampaigns);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Approve a campaign and assign virtual account
router.post('/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;
    const { notes, virtualAccountId } = req.body;

    const campaign = await storage.getCampaign(id);
    if (!campaign) {
      return res.status(404).json({ message: "Campaign not found" });
    }

    if (campaign.approvalStatus !== 'pending') {
      return res.status(400).json({ message: "Campaign is not pending approval" });
    }

    // CHECK 1: Verify user's subscription status - don't approve if user is in grace period
    const campaignOwner = await storage.getUser(campaign.userId);
    if (campaignOwner?.gracePeriodStartedAt) {
      return res.status(400).json({
        message: "Cannot approve campaign - user is in grace period due to subscription issues. User must resolve payment first."
      });
    }

    // CHECK 2: Verify user has active subscription
    const { getSubscriptionContext } = await import('../../middleware/subscription-middleware');
    const subContext = await getSubscriptionContext(campaign.userId);
    if (!subContext.isActive && !subContext.isAdmin) {
      return res.status(400).json({
        message: "Cannot approve campaign - user has no active subscription."
      });
    }

    // Get a functional virtual account from pool (use specified or get first available/assigned)
    let accountToAssign;
    if (virtualAccountId) {
      accountToAssign = await storage.getVirtualAccount(virtualAccountId);
      if (!accountToAssign || (accountToAssign.status !== 'available' && accountToAssign.status !== 'assigned')) {
        return res.status(400).json({ message: "Specified virtual account is not available" });
      }
    } else {
      // First try available accounts, then assigned ones (can be reused)
      const allVirtualAccounts = await storage.getAllVirtualAccounts();
      const functionalAccounts = allVirtualAccounts.filter(
        (acc: any) => acc.status === 'available' || acc.status === 'assigned'
      );
      if (functionalAccounts.length === 0) {
        return res.status(400).json({ message: "No virtual accounts available in pool" });
      }
      // Prefer available accounts first, then assigned
      accountToAssign = functionalAccounts.find((acc: any) => acc.status === 'available') || functionalAccounts[0];
    }

    // CHECK 3: Verify virtual account has capacity for this campaign
    const requiredUnits = campaign.frequency === 15 ? 4 : campaign.frequency === 30 ? 2 : 1;
    const capacityCheck = await storage.checkVirtualAccountCapacity(accountToAssign.id, requiredUnits);
    if (!capacityCheck.available) {
      return res.status(400).json({
        message: `Virtual account does not have enough capacity (${capacityCheck.usedUnits}/${capacityCheck.totalUnits} units used, need ${requiredUnits})`
      });
    }

    // Assign the virtual account to the campaign
    await storage.assignVirtualAccountToCampaign(accountToAssign.id, id, campaign.userId);

    // Update campaign with virtual account
    await storage.updateCampaign(id, {
      virtualAccountId: accountToAssign.id
    });

    // Determine if campaign can be auto-activated or needs page setup
    let targetStatus: 'active' | 'paused' = 'active';
    let requiresPageSetup = false;

    // For organization campaigns, check if the page admin link is verified
    if (campaign.reactActorType === 'organization' && campaign.reactAsPageId) {
      // Check if the virtual account has verified admin access to this page
      const adminLink = await storage.getPageAdminLinkByPageAndAccount(
        campaign.reactAsPageId,
        undefined, // no linkedinAccountId
        accountToAssign.id // virtualAccountId
      );

      if (!adminLink || !adminLink.adminVerified) {
        // Page setup required - set status to paused
        targetStatus = 'paused';
        requiresPageSetup = true;
        console.log(`[Campaign Approval] Campaign ${id} approved but requires page setup (admin link not verified)`);

        // Ensure page admin link exists (if not, create it)
        if (!adminLink) {
          await storage.createPageAdminLink({
            pageId: campaign.reactAsPageId,
            virtualAccountId: accountToAssign.id,
            isVirtual: true,
            adminVerified: false,
          });
          console.log(`[Campaign Approval] Created pending page admin link for page ${campaign.reactAsPageId}`);
        }
      }
    }

    const updatedCampaign = await storage.approveCampaign(id, req.session.userId!, notes, targetStatus);

    // Recalculate virtual account usage if campaign is now active
    if (targetStatus === 'active') {
      await storage.recalcVirtualAccountUsage(accountToAssign.id);
      console.log(`[Campaign Approval] Recalculated usage for virtual account ${accountToAssign.id}`);
    }

    console.log(`[Campaign Approval] Campaign ${id} approved by admin ${req.session.userId}, assigned virtual account ${accountToAssign.id}, status: ${targetStatus}`);

    // Notify user of campaign approval
    try {
      if (campaignOwner?.email) {
        const { sendCampaignApprovedEmail } = await import('../../services/email');
        await sendCampaignApprovedEmail(
          campaignOwner.email,
          campaignOwner.username || 'there',
          campaign.name
        );
      }
    } catch (emailError) {
      console.error('[Campaign Approved Email Error]', emailError);
    }

    res.json({
      ...updatedCampaign,
      requiresPageSetup,
      message: requiresPageSetup
        ? 'Campaign approved! Page admin verification is required before the campaign can be activated.'
        : 'Campaign approved and activated successfully.'
    });
  } catch (error: any) {
    console.error("[Campaign Approval] Error approving campaign:", error);
    res.status(500).json({ message: error.message });
  }
});

// Reject a campaign
router.post('/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const campaign = await storage.getCampaign(id);
    if (!campaign) {
      return res.status(404).json({ message: "Campaign not found" });
    }

    if (campaign.approvalStatus !== 'pending') {
      return res.status(400).json({ message: "Campaign is not pending approval" });
    }

    // Update campaign using rejectCampaign
    const updatedCampaign = await storage.rejectCampaign(id, req.session.userId!, notes || 'Campaign rejected by admin');

    // Notify user
    const campaignOwner = await storage.getUser(campaign.userId);
    try {
      if (campaignOwner?.email) {
        const { sendCampaignRejectedEmail } = await import('../../services/email');
        await sendCampaignRejectedEmail(
          campaignOwner.email,
          campaignOwner.username || 'there',
          campaign.name,
          notes
        );
      }
    } catch (emailError) {
      console.error('[Campaign Rejected Email Error]', emailError);
    }

    console.log(`[Campaign Approval] Campaign ${id} rejected by admin ${req.session.userId}`);
    res.json(updatedCampaign);
  } catch (error: any) {
    console.error("[Campaign Approval] Error rejecting campaign:", error);
    res.status(500).json({ message: error.message });
  }
});

export default router;
