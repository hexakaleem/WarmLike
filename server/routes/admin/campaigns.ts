import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get all campaigns with user info
router.get('/', async (req, res) => {
  try {
    const campaigns = await storage.getAllCampaignsWithUsers();
    res.json(campaigns);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Toggle campaign status (pause/resume)
router.post('/:id/toggle-status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status || (status !== "active" && status !== "paused")) {
      return res.status(400).json({ message: "Invalid status. Must be 'active' or 'paused'" });
    }

    const campaign = await storage.getCampaign(req.params.id);
    if (!campaign) {
      return res.status(404).json({ message: "Campaign not found" });
    }

    // Check if campaign is in a state that allows toggling
    if (campaign.status !== "active" && campaign.status !== "paused") {
      return res.status(400).json({
        message: `Cannot toggle campaign status. Current status '${campaign.status}' does not allow toggling.`
      });
    }

    // Update campaign status (admin bypass - no subscription checks)
    const updatedCampaign = await storage.updateCampaign(req.params.id, { status });

    // Recalculate account usage after status change
    if (campaign.accountSource === "virtual_rented" && campaign.virtualAccountId) {
      await storage.recalcVirtualAccountUsage(campaign.virtualAccountId);
    } else if (campaign.ownedLinkedinAccountId) {
      await storage.recalcOwnedAccountUsage(campaign.ownedLinkedinAccountId);
    }

    console.log(`[Admin] Campaign ${campaign.id} status changed to ${status} by admin ${req.session.userId}`);
    res.json(updatedCampaign);
  } catch (error: any) {
    console.error(`[Admin] Error toggling campaign status:`, error);
    res.status(500).json({ message: error.message });
  }
});

export default router;
