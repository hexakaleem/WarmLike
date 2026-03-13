import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get all pending campaign change requests
router.get('/pending', async (req, res) => {
  console.log("[DEBUG] Received request to /api/admin/pending-campaign-change-requests");
  try {
    const pendingChangeRequests = await storage.getAllPendingCampaignChangeRequests();
    
    // DEBUG: Also get ALL requests to see what statuses exist
    const allRequests = await storage.getAllCampaignChangeRequestsDebug();
    if (allRequests.length > 0) {
      console.log(`[Admin] Total campaign change requests in DB: ${allRequests.length}`);
      console.log(`[Admin] All statuses: ${allRequests.map((r: any) => r.status).join(', ')}`);
    }
    
    console.log(`[Admin] Found ${pendingChangeRequests.length} pending campaign change requests`);
    if (pendingChangeRequests.length > 0) {
      console.log(`[Admin] Change request IDs: ${pendingChangeRequests.map((r: any) => r.id).join(', ')}`);
      console.log(`[Admin] Change request statuses: ${pendingChangeRequests.map((r: any) => r.status).join(', ')}`);
      console.log(`[Admin] Sample request: ${JSON.stringify(pendingChangeRequests[0])}`);
    }
    res.json(pendingChangeRequests);
  } catch (error: any) {
    console.error("[Admin] Error fetching pending change requests:", error);
    res.status(500).json({ message: error.message });
  }
});

// Legacy approve endpoint (POST /api/admin/campaign-change-requests/:id/approve)
router.post('/:id/approve', async (req, res) => {
  try {
    const changeRequest = await storage.getCampaignChangeRequest(req.params.id);
    if (!changeRequest) {
      return res.status(404).json({ message: "Change request not found" });
    }

    const campaign = await storage.getCampaign(changeRequest.campaignId);
    if (!campaign) {
      return res.status(404).json({ message: "Campaign not found" });
    }

    // Check if campaign owner is in grace period
    const campaignOwner = await storage.getUser(campaign.userId);
    if (campaignOwner?.gracePeriodStartedAt) {
      return res.status(400).json({
        message: "Cannot approve change - user is in grace period due to subscription issues."
      });
    }

    await storage.approveCampaignChangeRequest(req.params.id);

    // Notify user
    try {
      if (campaignOwner?.email) {
        const { sendChangeRequestApprovedEmail } = await import('../../services/email');
        await sendChangeRequestApprovedEmail(
          campaignOwner.email,
          campaignOwner.username || 'there',
          campaign.name
        );
      }
    } catch (emailError) {
      console.error('[Change Request Approved Email Error]', emailError);
    }

    res.json({ message: "Change request approved successfully" });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Legacy reject endpoint (POST /api/admin/campaign-change-requests/:id/reject)
router.post('/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body;

    const changeRequest = await storage.getCampaignChangeRequest(req.params.id);
    if (!changeRequest) {
      return res.status(404).json({ message: "Change request not found" });
    }

    await storage.rejectCampaignChangeRequest(req.params.id);

    // Notify user
    const campaign = await storage.getCampaign(changeRequest.campaignId);
    if (campaign) {
      const campaignOwner = await storage.getUser(campaign.userId);
      try {
        if (campaignOwner?.email) {
          const { sendChangeRequestRejectedEmail } = await import('../../services/email');
          await sendChangeRequestRejectedEmail(
            campaignOwner.email,
            campaignOwner.username || 'there',
            campaign.name,
            reason
          );
        }
      } catch (emailError) {
        console.error('[Change Request Rejected Email Error]', emailError);
      }
    }

    res.json({ message: "Change request rejected" });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// New approve change request endpoint (POST /api/admin/approve-change-request)
router.post('/approve', async (req, res) => {
  try {
    const { changeRequestId } = req.body;

    const changeRequest = await storage.getCampaignChangeRequest(changeRequestId);
    if (!changeRequest) {
      return res.status(404).json({ message: "Change request not found" });
    }

    const campaign = await storage.getCampaign(changeRequest.campaignId);
    if (!campaign) {
      return res.status(404).json({ message: "Campaign not found" });
    }

    // Check if campaign owner is in grace period
    const campaignOwner = await storage.getUser(campaign.userId);
    if (campaignOwner?.gracePeriodStartedAt) {
      return res.status(400).json({
        message: "Cannot approve change - user is in grace period due to subscription issues."
      });
    }

    await storage.approveCampaignChangeRequest(changeRequestId);

    // Notify user
    try {
      if (campaignOwner?.email) {
        const { sendChangeRequestApprovedEmail } = await import('../../services/email');
        await sendChangeRequestApprovedEmail(
          campaignOwner.email,
          campaignOwner.username || 'there',
          campaign.name
        );
      }
    } catch (emailError) {
      console.error('[Change Request Approved Email Error]', emailError);
    }

    res.json({ message: "Change request approved successfully" });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// New reject change request endpoint (POST /api/admin/reject-change-request)
router.post('/reject', async (req, res) => {
  try {
    const { changeRequestId, reason } = req.body;

    const changeRequest = await storage.getCampaignChangeRequest(changeRequestId);
    if (!changeRequest) {
      return res.status(404).json({ message: "Change request not found" });
    }

    await storage.rejectCampaignChangeRequest(changeRequestId);

    // Notify user
    const campaign = await storage.getCampaign(changeRequest.campaignId);
    if (campaign) {
      const campaignOwner = await storage.getUser(campaign.userId);
      try {
        if (campaignOwner?.email) {
          const { sendChangeRequestRejectedEmail } = await import('../../services/email');
          await sendChangeRequestRejectedEmail(
            campaignOwner.email,
            campaignOwner.username || 'there',
            campaign.name,
            reason
          );
        }
      } catch (emailError) {
        console.error('[Change Request Rejected Email Error]', emailError);
      }
    }

    res.json({ message: "Change request rejected" });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
