import { Router } from 'express';
import { storage } from '../repositories/storage';
import { insertFilterSchema } from '@shared/schema';

const router = Router();

// Whitelist filter fields (exclude id, userId, createdAt)
const FILTER_PATCH_KEYS = [
  'name', 'authorLocations',
  'authorTitleKeywords', 'authorPositionKeywords', 'negativeAuthorTitleKeywords',
  'negativeAuthorPositionKeywords', 'targetType', 'industryKeywords',
  'minFollowers', 'maxFollowers', 'titleNegativeKeywords',
  'positionNegativeKeywords', 'badges'
] as const;

// Get all filters for the authenticated user
router.get('/', async (req, res) => {
  try {
    const filters = await storage.getFiltersByUser(req.session.userId!);
    res.json(filters);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Create a new filter (allow creation without subscription for setup/exploration)
router.post('/', async (req, res) => {
  try {
    const validatedData = insertFilterSchema.parse(req.body);
    const filter = await storage.createFilter({
      ...validatedData,
      userId: req.session.userId
    } as any);
    res.json(filter);
  } catch (error: any) {
    res.status(400).json({ message: error.message });
  }
});

// Update a filter
router.patch('/:id', async (req, res) => {
  try {
    const filter = await storage.getFilter(req.params.id);
    if (!filter || filter.userId !== req.session.userId) {
      return res.status(404).json({ message: "Filter not found" });
    }

    // Check if any active campaigns use this filter
    const usageCount = await storage.getFilterUsageCount(req.params.id);

    if (usageCount > 0) {
      // Get list of affected campaigns for info
      const affectedCampaigns = await storage.getFilterUsageDetails(req.params.id, 10) as Array<{ id: string; name: string; accountSource: string }>;

      // FIX: Only create change requests for rented/virtual account campaigns
      // Owned campaigns should apply filter updates immediately without admin approval
      const rentedCampaignsAffected = affectedCampaigns.filter(c => c.accountSource === 'virtual_rented');
      const ownedCampaignsAffected = affectedCampaigns.filter(c => c.accountSource === 'owned');

      console.log(`[Filter Update] Filter ${req.params.id} affects ${usageCount} campaigns: ${rentedCampaignsAffected.length} rented, ${ownedCampaignsAffected.length} owned`);

      // Create change requests only for rented campaigns
      for (const campaign of rentedCampaignsAffected) {
        // Check if there's already a pending change request
        const existingRequest = await storage.getCampaignChangeRequestByCampaignId(campaign.id);
        if (!existingRequest) {
          await storage.createCampaignChangeRequest({
            campaignId: campaign.id,
            pendingFilterId: req.params.id,
            status: "pending",
          });
          console.log(`[Filter Update] Created change request for rented campaign ${campaign.id}`);
        } else {
          console.log(`[Filter Update] Campaign ${campaign.id} already has pending change request, skipping`);
        }
      }

      // FIX: Apply filter update immediately to owned campaigns (no approval needed)
      for (const campaign of ownedCampaignsAffected) {
        console.log(`[Filter Update] Applying filter update immediately to owned campaign ${campaign.id}`);
        await storage.updateCampaign(campaign.id, {
          filterId: req.params.id,
          updatedAt: new Date()
        });
      }

      // Build filter updates from whitelisted fields
      const filterUpdates: Record<string, unknown> = {};
      for (const key of FILTER_PATCH_KEYS) {
        if (req.body[key] !== undefined) filterUpdates[key] = req.body[key];
      }
      const updated = await storage.updateFilter(req.params.id, filterUpdates as any);

      // Build response based on which campaigns were affected
      const response: any = {
        ...updated,
      };

      if (rentedCampaignsAffected.length > 0) {
        response._notice = `Changes applied. ${rentedCampaignsAffected.length} rented campaign(s) are pending admin approval. ${ownedCampaignsAffected.length} owned campaign(s) updated immediately.`;
        response._affectedCampaigns = affectedCampaigns.map(c => c.name);
        response._rentedCampaignsPending = rentedCampaignsAffected.map(c => c.id);
        response._ownedCampaignsUpdated = ownedCampaignsAffected.map(c => c.id);
      } else {
        response._notice = "Filter updated successfully.";
      }

      res.json(response);
    } else {
      // No campaigns use this filter, update immediately
      const filterUpdates: Record<string, unknown> = {};
      for (const key of FILTER_PATCH_KEYS) {
        if (req.body[key] !== undefined) filterUpdates[key] = req.body[key];
      }
      const updated = await storage.updateFilter(req.params.id, filterUpdates as any);
      res.json(updated);
    }
  } catch (error: any) {
    res.status(400).json({ message: error.message });
  }
});

// Delete a filter
router.delete('/:id', async (req, res) => {
  try {
    const filter = await storage.getFilter(req.params.id);
    if (!filter || filter.userId !== req.session.userId) {
      return res.status(404).json({ message: "Filter not found" });
    }

    // Check if any campaigns use this filter
    const usageCount = await storage.getFilterUsageCount(req.params.id);

    if (usageCount > 0) {
      const affectedCampaigns = await storage.getFilterUsageDetails(req.params.id, 50);

      // Pause all campaigns using this filter and remove the filter reference
      const pausedCampaigns: string[] = [];
      for (const campaign of affectedCampaigns) {
        await storage.updateCampaign(campaign.id, {
          status: "paused",
          filterId: null,
        });
        pausedCampaigns.push(campaign.name);
      }

      // Now delete the filter
      await storage.deleteFilter(req.params.id);

      res.json({
        message: `Filter deleted. ${pausedCampaigns.length} campaign(s) have been paused and their filter removed.`,
        pausedCampaigns,
      });
    } else {
      // No campaigns use this filter, just delete
      await storage.deleteFilter(req.params.id);
      res.json({ message: "Filter deleted successfully" });
    }
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
