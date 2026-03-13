import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get all users with subscription status
router.get('/', async (req, res) => {
  try {
    const users = await storage.getAllUsers();

    // Enhance each user with computed subscription status from subscriptions table
    const enhancedUsers = await Promise.all(users.map(async (u) => {
      const userSubs = await storage.getAllSubscriptionsByUser(u.id);
      const activeSubs = userSubs.filter((s: any) => s.status === 'active' || s.status === 'trialing');

      // Compute effective tier and status
      let computedTier = 'free';
      let computedStatus = 'inactive';

      if (activeSubs.length > 0) {
        computedStatus = activeSubs.some((s: any) => s.status === 'trialing') ? 'trialing' : 'active';
        if (activeSubs.some((s: any) => s.plan === 'custom')) computedTier = 'custom';
        else if (activeSubs.some((s: any) => s.plan === 'onetime')) computedTier = 'onetime';
        else if (activeSubs.some((s: any) => s.plan === 'rented')) computedTier = 'rented';
        else if (activeSubs.some((s: any) => s.plan === 'owned')) computedTier = 'owned';
      }

      return {
        ...u,
        subscriptions: userSubs.map((s: any) => ({ plan: s.plan, status: s.status, quantity: s.quantity || 1 }))
      };
    }));

    res.json(enhancedUsers);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Update user (toggle admin status)
router.patch('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { isAdmin } = req.body;

    // Prevent self-modification
    if (id === req.session.userId) {
      return res.status(400).json({ message: "Cannot modify your own admin status" });
    }

    const targetUser = await storage.getUser(id);
    if (!targetUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const updatedUser = await storage.updateUserAdmin(id, isAdmin);
    console.log(`[Admin] User ${id} admin status changed to ${isAdmin} by admin ${req.session.userId}`);
    res.json(updatedUser);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
