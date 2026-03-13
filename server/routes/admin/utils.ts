import { Router } from 'express';
import { storage } from '../../repositories/storage';
import { EnvConfig } from '../../env';

const router = Router();

// Admin initial setup endpoint - promote user to admin via email and secret key
router.post('/promote', async (req, res) => {
  const { email, secretKey } = req.body;

  if (!email || !secretKey) {
    return res.status(400).json({ message: "Email and secretKey are required" });
  }

  // Verify secret key
  if (secretKey !== EnvConfig.adminSecretKey) {
    return res.status(403).json({ message: "Invalid secret key" });
  }

  try {
    const user = await storage.getUserByEmail(email);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    await storage.updateUserAdmin(user.id, true);

    console.log(`[Admin] User ${email} promoted to admin via secret key`);
    res.json({ success: true, message: `User ${email} promoted to admin successfully` });
  } catch (error: any) {
    console.error("[Admin Promotion] Error:", error);
    res.status(500).json({ message: error.message });
  }
});



export default router;
