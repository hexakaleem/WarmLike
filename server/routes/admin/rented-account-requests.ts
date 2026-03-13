import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get all pending rented account requests
router.get('/', async (req, res) => {
  try {
    const requests = await storage.getAllPendingRentedAccountRequests();
    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Approve rented account request
router.post('/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;
    let { accountId } = req.body;

    const request = await storage.getRentedAccountRequest(id);
    if (!request) {
      return res.status(404).json({ message: "Request not found" });
    }

    const requestOwner = await storage.getUser(request.userId);
    if (requestOwner?.gracePeriodStartedAt) {
      return res.status(400).json({
        message: "Cannot approve request - user is in grace period due to subscription issues."
      });
    }

    // If no accountId provided, check if the campaign already has a virtualAccountId
    if (!accountId && request?.campaignId) {
      const campaign = await storage.getCampaign(request.campaignId);
      if (campaign?.virtualAccountId) {
        accountId = campaign.virtualAccountId;
        console.log(`[Admin Approve] Using campaign's existing virtualAccountId: ${accountId}`);
      }
    }

    if (!accountId) {
      return res.status(400).json({ message: "Virtual account ID is required - campaign has no assigned account" });
    }

    const result = await storage.approveRentedAccountRequest(id, req.session.userId!, accountId);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Reject rented account request
router.post('/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const requestDetails = await storage.getRentedAccountRequest(id);

    const request = await storage.rejectRentedAccountRequest(id, req.session.userId!, reason);

    // Update associated campaign status to rejected
    if (requestDetails?.campaignId) {
      await storage.updateCampaign(requestDetails.campaignId, {
        status: 'rejected',
        approvalStatus: 'rejected',
        approvalNotes: reason || 'Virtual account request rejected by admin',
      });
      console.log(`[Admin] Updated campaign ${requestDetails.campaignId} status to rejected`);
    }

    res.json(request);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
