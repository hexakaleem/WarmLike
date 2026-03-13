import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get all plans
router.get('/', async (req, res) => {
  try {
    const plans = await storage.getAllPlans();
    res.json(plans);
  } catch (error: any) {
    console.error('[Plans] Error fetching plans:', error);
    res.status(500).json({ message: error.message });
  }
});

// Get plan by id
router.get('/:id', async (req, res) => {
  try {
    const plan = await storage.getPlanById(req.params.id);
    if (!plan) {
      return res.status(404).json({ message: 'Plan not found' });
    }
    res.json(plan);
  } catch (error: any) {
    console.error('[Plans] Error fetching plan:', error);
    res.status(500).json({ message: error.message });
  }
});

// Create plan
router.post('/', async (req, res) => {
  try {
    const {
      name,
      description,
      planType = 'custom',
      dailyReactionLimit,
      maxOwnedAccounts,
      maxRentedAccounts,
      maxCampaigns,
      canConnectOwnAccounts,
      canRequestRentedAccounts,
      canUsePersonalProfile,
      canUseCompanyPages,
      hasAiCampaignBuilder,
      hasAdvancedFilters,
      hasRealTimeAnalytics,
      hasCustomFrequency,
      requiresModeration,
      isPublic,
      price,
      pricePeriod,
    } = req.body;

    const plan = await storage.createPlan({
      name,
      description,
      planType,
      dailyReactionLimit: dailyReactionLimit ?? -1,
      maxOwnedAccounts: maxOwnedAccounts ?? -1,
      maxRentedAccounts: maxRentedAccounts ?? -1,
      maxCampaigns: maxCampaigns ?? -1,
      canConnectOwnAccounts: canConnectOwnAccounts ?? true,
      canRequestRentedAccounts: canRequestRentedAccounts ?? true,
      canUsePersonalProfile: canUsePersonalProfile ?? true,
      canUseCompanyPages: canUseCompanyPages ?? true,
      hasAiCampaignBuilder: hasAiCampaignBuilder ?? true,
      hasAdvancedFilters: hasAdvancedFilters ?? true,
      hasRealTimeAnalytics: hasRealTimeAnalytics ?? true,
      hasCustomFrequency: hasCustomFrequency ?? true,
      requiresModeration: requiresModeration ?? false,
      isPublic: isPublic ?? false,
      price: price ?? 0,
      pricePeriod: pricePeriod ?? 'month',
    });

    res.status(201).json(plan);
  } catch (error: any) {
    console.error('[Plans] Error creating plan:', error);
    res.status(500).json({ message: error.message });
  }
});

// Update plan
router.patch('/:id', async (req, res) => {
  try {
    const {
      name,
      description,
      planType,
      dailyReactionLimit,
      maxOwnedAccounts,
      maxRentedAccounts,
      maxCampaigns,
      canConnectOwnAccounts,
      canRequestRentedAccounts,
      canUsePersonalProfile,
      canUseCompanyPages,
      hasAiCampaignBuilder,
      hasAdvancedFilters,
      hasRealTimeAnalytics,
      hasCustomFrequency,
      requiresModeration,
      isPublic,
      price,
      pricePeriod,
    } = req.body;

    const updatedPlan = await storage.updatePlan(req.params.id, {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(planType !== undefined && { planType }),
      ...(dailyReactionLimit !== undefined && { dailyReactionLimit }),
      ...(maxOwnedAccounts !== undefined && { maxOwnedAccounts }),
      ...(maxRentedAccounts !== undefined && { maxRentedAccounts }),
      ...(maxCampaigns !== undefined && { maxCampaigns }),
      ...(canConnectOwnAccounts !== undefined && { canConnectOwnAccounts }),
      ...(canRequestRentedAccounts !== undefined && { canRequestRentedAccounts }),
      ...(canUsePersonalProfile !== undefined && { canUsePersonalProfile }),
      ...(canUseCompanyPages !== undefined && { canUseCompanyPages }),
      ...(hasAiCampaignBuilder !== undefined && { hasAiCampaignBuilder }),
      ...(hasAdvancedFilters !== undefined && { hasAdvancedFilters }),
      ...(hasRealTimeAnalytics !== undefined && { hasRealTimeAnalytics }),
      ...(hasCustomFrequency !== undefined && { hasCustomFrequency }),
      ...(requiresModeration !== undefined && { requiresModeration }),
      ...(isPublic !== undefined && { isPublic }),
      ...(price !== undefined && { price }),
      ...(pricePeriod !== undefined && { pricePeriod }),
      updatedAt: new Date(),
    });

    if (!updatedPlan) {
      return res.status(404).json({ message: 'Plan not found' });
    }

    res.json(updatedPlan);
  } catch (error: any) {
    console.error('[Plans] Error updating plan:', error);
    res.status(500).json({ message: error.message });
  }
});

// Delete plan
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await storage.deletePlan(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Plan not found' });
    }
    res.json({ message: 'Plan deleted successfully' });
  } catch (error: any) {
    console.error('[Plans] Error deleting plan:', error);
    res.status(500).json({ message: error.message });
  }
});

// Assign plan to user (create subscription with plan reference)
router.post('/assign', async (req, res) => {
  try {
    const { userId, planId, quantity = 1, expiresAt } = req.body;

    const plan = await storage.getPlanById(planId);
    if (!plan) {
      return res.status(404).json({ message: 'Plan not found' });
    }

    // Check if user already has an active subscription for this plan
    const existingSubscriptions = await storage.getAllSubscriptionsByUser(userId);
    const activeSubscription = existingSubscriptions.find(sub => 
      sub.planId === planId && (sub.status === 'active' || sub.status === 'trialing')
    );

    if (activeSubscription) {
      return res.status(400).json({ message: 'User already has an active subscription for this plan' });
    }

    const subscription = await storage.createSubscription({
      userId,
      planId,
      plan: plan.planType === 'custom' ? 'custom' : (plan.planType || 'standard'),
      gateway: 'manual',
      gatewaySubscriptionId: `manual-${planId}-${userId}`,
      status: 'active',
      quantity,
      isTrialSubscription: false,
      currentPeriodStart: new Date(),
      currentPeriodEnd: expiresAt ? new Date(expiresAt) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // Default to 30 days
      cancelAtPeriodEnd: false,
    });

    res.status(201).json(subscription);
  } catch (error: any) {
    console.error('[Plans] Error assigning plan:', error);
    res.status(500).json({ message: error.message });
  }
});

// Remove plan from user (cancel subscription)
router.delete('/assignments/:id', async (req, res) => {
  try {
    const updatedSubscription = await storage.updateSubscription(req.params.id, {
      status: 'cancelled',
      cancelAtPeriodEnd: true,
    });

    if (!updatedSubscription) {
      return res.status(404).json({ message: 'Subscription not found' });
    }

    res.json({ message: 'Plan removed from user successfully' });
  } catch (error: any) {
    console.error('[Plans] Error removing plan from user:', error);
    res.status(500).json({ message: error.message });
  }
});

// Get all user plan assignments (subscriptions with plan details)
router.get('/assignments', async (req, res) => {
  try {
    const users = await storage.getAllUsers();
    const assignments = await Promise.all(
      users.map(async (user) => {
        const subscriptions = await storage.getUserSubscriptionsWithPlans(user.id);
        return {
          userId: user.id,
          email: user.email,
          username: user.username,
          subscriptions: subscriptions.filter(sub => sub.planId),
        };
      })
    );

    res.json(assignments.filter(a => a.subscriptions.length > 0));
  } catch (error: any) {
    console.error('[Plans] Error fetching user plan assignments:', error);
    res.status(500).json({ message: error.message });
  }
});

export default router;
