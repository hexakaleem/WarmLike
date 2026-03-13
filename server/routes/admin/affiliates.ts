import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get affiliate stats
router.get('/stats', async (req, res) => {
  try {
    const stats = await storage.getAffiliateStats();
    res.json(stats);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Get all affiliates
router.get('/', async (req, res) => {
  try {
    const affiliates = await storage.getAllAffiliates();
    res.json(affiliates);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Get all payouts
router.get('/payouts', async (req, res) => {
  try {
    const payouts = await storage.getAllPayouts();
    res.json(payouts);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Process payout (mark as paid)
router.post('/process-payout', async (req, res) => {
  try {
    const { payoutId, paypalTransactionId, adminNote } = req.body;

    const payout = await storage.getAffiliatePayout(payoutId);
    if (!payout) {
      return res.status(404).json({ message: "Payout not found" });
    }

    if (payout.status === 'paid') {
      return res.status(400).json({ message: "Payout already processed" });
    }

    // Update payout status
    await storage.updateAffiliatePayout(payoutId, {
      status: 'paid',
      paypalTransactionId,
      adminNote,
      processedAt: new Date()
    });

    // Update affiliate earnings
    const affiliate = await storage.getAffiliate(payout.affiliateId);
    if (affiliate) {
      await storage.updateAffiliate(affiliate.id, {
        pendingEarnings: affiliate.pendingEarnings - payout.amount,
        paidEarnings: affiliate.paidEarnings + payout.amount
      });

      // Mark commissions as paid
      await storage.updateCommissionStatus(affiliate.id, 'paid');
    }

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Reject payout
router.post('/reject-payout', async (req, res) => {
  try {
    const { payoutId, adminNote } = req.body;

    const payout = await storage.getAffiliatePayout(payoutId);
    if (!payout) {
      return res.status(404).json({ message: "Payout not found" });
    }

    if (payout.status !== 'pending') {
      return res.status(400).json({ message: "Can only reject pending payouts" });
    }

    await storage.updateAffiliatePayout(payoutId, {
      status: 'rejected',
      adminNote,
      processedAt: new Date()
    });

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
