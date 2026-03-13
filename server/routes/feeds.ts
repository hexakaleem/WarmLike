import { Router } from 'express';
import { storage } from '../repositories/storage';
import { insertFeedSchema } from '@shared/schema';
import { constructBooleanQueryFromParams } from '@shared/linkedin-utils';
import type { LinkedInSearchParams } from '@shared/linkedin-utils';

const router = Router();

// Get all feeds for the authenticated user
router.get('/', async (req, res) => {
  try {
    const feeds = await storage.getFeedsByUser(req.session.userId!);
    res.json(feeds);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Create a new feed (allow creation without subscription for setup/exploration)
router.post('/', async (req, res) => {
  try {
    const validatedData = insertFeedSchema.parse(req.body);

    // ALWAYS regenerate boolean query from structured parameters - ignore frontend value
    let searchParams = (validatedData.searchParams || {}) as LinkedInSearchParams;
    // Remove any frontend-provided booleanQuery to ensure we generate it fresh
    const { booleanQuery: _, ...cleanSearchParams } = searchParams;
    const generatedBooleanQuery = constructBooleanQueryFromParams(cleanSearchParams);
    searchParams = { 
      ...cleanSearchParams, 
      booleanQuery: generatedBooleanQuery 
    };

    const feed = await storage.createFeed({
      ...validatedData,
      searchParams,
      userId: req.session.userId
    } as any);
    res.json(feed);
  } catch (error: any) {
    res.status(400).json({ message: error.message });
  }
});

// Update a feed
router.patch('/:id', async (req, res) => {
  try {
    const feed = await storage.getFeed(req.params.id);
    if (!feed || feed.userId !== req.session.userId) {
      return res.status(404).json({ message: "Feed not found" });
    }

    // ALWAYS regenerate boolean query from structured parameters - ignore frontend value
    let searchParams = req.body.searchParams as LinkedInSearchParams | undefined;
    if (searchParams) {
      // Remove any frontend-provided booleanQuery to ensure we generate it fresh
      const { booleanQuery: _, ...cleanSearchParams } = searchParams;
      const generatedBooleanQuery = constructBooleanQueryFromParams(cleanSearchParams);
      searchParams = { 
        ...cleanSearchParams, 
        booleanQuery: generatedBooleanQuery 
      };
    }

    const feedUpdates = {
      ...(req.body.name !== undefined && { name: req.body.name }),
      ...(req.body.url !== undefined && { url: req.body.url }),
      ...(searchParams !== undefined && { searchParams }),
    };

    // Check if any campaigns use this feed
    const usageCount = await storage.getFeedUsageCount(req.params.id);

    if (usageCount > 0) {
      // Get list of affected campaigns
      const affectedCampaigns = await storage.getFeedUsageDetails(req.params.id, 100) as Array<{ id: string; name: string; status: string; accountSource: string }>;

      // Separate rented and owned campaigns
      const rentedCampaignsAffected = affectedCampaigns.filter(c => c.accountSource === 'virtual_rented');
      const ownedCampaignsAffected = affectedCampaigns.filter(c => c.accountSource === 'owned');

      console.log(`[Feed Update] Feed ${req.params.id} affects ${usageCount} campaigns: ${rentedCampaignsAffected.length} rented, ${ownedCampaignsAffected.length} owned`);

      // Update the feed first
      const updated = await storage.updateFeed(req.params.id, feedUpdates);

      // For virtual_rented campaigns: create change requests with pendingSearchParams
      for (const campaign of rentedCampaignsAffected) {
        // Check if there's already a pending change request
        const existingRequest = await storage.getCampaignChangeRequestByCampaignId(campaign.id);
        const newSearchParams = searchParams !== undefined ? searchParams : feed.searchParams;
        if (existingRequest) {
          // Update existing change request with new pendingSearchParams
          await storage.updateCampaignChangeRequest(existingRequest.id, {
            pendingSearchParams: newSearchParams as any
          });
          console.log(`[Feed Update] Updated existing change request for rented campaign ${campaign.id}`);
        } else {
          // Create new change request
          await storage.createCampaignChangeRequest({
            campaignId: campaign.id,
            pendingSearchParams: newSearchParams as any,
            status: "pending",
          });
          console.log(`[Feed Update] Created change request for rented campaign ${campaign.id}`);
        }
      }

      // For owned campaigns: apply searchParams changes immediately
      for (const campaign of ownedCampaignsAffected) {
        if (searchParams !== undefined) {
          await storage.updateCampaign(campaign.id, {
            searchParams: searchParams
          });
          console.log(`[Feed Update] Applied searchParams update immediately to owned campaign ${campaign.id}`);
        }
      }

      // Build response
      const response: any = {
        ...updated,
      };

      if (rentedCampaignsAffected.length > 0) {
        response._notice = `Changes applied. ${rentedCampaignsAffected.length} rented campaign(s) are pending admin approval. ${ownedCampaignsAffected.length} owned campaign(s) updated immediately.`;
        response._affectedCampaigns = affectedCampaigns.map(c => c.name);
        response._rentedCampaignsPending = rentedCampaignsAffected.map(c => c.id);
        response._ownedCampaignsUpdated = ownedCampaignsAffected.map(c => c.id);
      } else {
        response._notice = "Feed updated successfully.";
      }

      res.json(response);
    } else {
      // No campaigns use this feed, update immediately
      const updated = await storage.updateFeed(req.params.id, feedUpdates);
      res.json(updated);
    }
  } catch (error: any) {
    res.status(400).json({ message: error.message });
  }
});

// Delete a feed
router.delete('/:id', async (req, res) => {
  try {
    const feed = await storage.getFeed(req.params.id);
    if (!feed || feed.userId !== req.session.userId) {
      return res.status(404).json({ message: "Feed not found" });
    }
    
    const result = await storage.deleteFeed(req.params.id);
    
    if (!result.success) {
      return res.status(400).json({ 
        message: result.error,
        affectedCampaigns: result.affectedCampaigns
      });
    }
    
    res.json({ message: "Feed deleted successfully" });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
