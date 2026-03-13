import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Get admin stats
router.get('/', async (req, res) => {
  try {
    const stats = await storage.getAdminStats();
    res.json(stats);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
