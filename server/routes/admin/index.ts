import { Router, Express } from 'express';
import { storage } from '../../repositories/storage';

// Middleware to check admin access - applied once at router level
async function requireAdmin(req: any, res: any, next: any) {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Not authenticated" });
  }

  try {
    const user = await storage.getUser(req.session.userId);
    if (!user?.isAdmin) {
      return res.status(403).json({ message: "Forbidden: Admin access required" });
    }
    next();
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
}

// Import sub-routers (no individual admin checks needed)
import statsRoutes from './stats';
import usersRoutes from './users';
import campaignsRoutes from './campaigns';
import campaignApprovalsRoutes from './campaign-approvals';
import changeRequestsRoutes from './change-requests';
import virtualAccountsRoutes from './virtual-accounts';
import rentedAccountsRoutes from './rented-accounts';
import rentedAccountRequestsRoutes from './rented-account-requests';
import affiliatesRoutes from './affiliates';
import utilsRoutes from './utils';
import customPlansRoutes from './custom-plans';

export function registerAdminRoutes(app: Express) {
  // Create admin router with middleware applied to all routes
  const adminRouter = Router();
  
  // Apply admin middleware to all routes in this router
  adminRouter.use(requireAdmin);
  
  // Stats
  adminRouter.get('/stats', statsRoutes);
  
  // Users
  adminRouter.get('/users', usersRoutes);
  adminRouter.patch('/users/:id', usersRoutes);
  
  // Campaigns
  adminRouter.get('/campaigns', campaignsRoutes);
  adminRouter.post('/campaigns/:id/toggle-status', campaignsRoutes);
  
  // Campaign approvals
  adminRouter.get('/pending-campaign-approvals', campaignApprovalsRoutes);
  adminRouter.post('/approve-campaign/:id', campaignApprovalsRoutes);
  adminRouter.post('/reject-campaign/:id', campaignApprovalsRoutes);
  
  // Change requests
  adminRouter.get('/pending-campaign-change-requests', changeRequestsRoutes);
  adminRouter.post('/campaign-change-requests/:id/approve', changeRequestsRoutes);
  adminRouter.post('/campaign-change-requests/:id/reject', changeRequestsRoutes);
  adminRouter.post('/approve-change-request', changeRequestsRoutes);
  adminRouter.post('/reject-change-request', changeRequestsRoutes);
  
  // Virtual accounts
  adminRouter.get('/virtual-accounts', virtualAccountsRoutes);
  adminRouter.post('/virtual-accounts', virtualAccountsRoutes);
  adminRouter.post('/virtual-accounts/from-external', virtualAccountsRoutes);
  adminRouter.get('/virtual-accounts/preview-external/:unipileAccountId', virtualAccountsRoutes);
  adminRouter.patch('/virtual-accounts/:id', virtualAccountsRoutes);
  adminRouter.delete('/virtual-accounts/:id', virtualAccountsRoutes);
  adminRouter.post('/virtual-accounts/:id/release', virtualAccountsRoutes);
  adminRouter.post('/virtual-accounts/:id/unassign', virtualAccountsRoutes);
  
  // Rented accounts
  adminRouter.get('/rented-accounts', rentedAccountsRoutes);
  adminRouter.post('/rented-accounts', rentedAccountsRoutes);
  
  // Rented account requests
  adminRouter.get('/rented-account-requests', rentedAccountRequestsRoutes);
  adminRouter.post('/rented-account-requests/:id/approve', rentedAccountRequestsRoutes);
  adminRouter.post('/rented-account-requests/:id/reject', rentedAccountRequestsRoutes);
  
   // Affiliates
   adminRouter.get('/affiliate-stats', affiliatesRoutes);
   adminRouter.get('/affiliates', affiliatesRoutes);
   adminRouter.get('/affiliate-payouts', affiliatesRoutes);
   adminRouter.post('/process-payout', affiliatesRoutes);
   adminRouter.post('/reject-payout', affiliatesRoutes);

    // Plans
    adminRouter.get('/plans', customPlansRoutes);
    adminRouter.get('/plans/:id', customPlansRoutes);
    adminRouter.post('/plans', customPlansRoutes);
    adminRouter.patch('/plans/:id', customPlansRoutes);
    adminRouter.delete('/plans/:id', customPlansRoutes);
    adminRouter.get('/plans/assignments', customPlansRoutes);
    adminRouter.post('/plans/assign', customPlansRoutes);
    adminRouter.patch('/plans/assignments/:id', customPlansRoutes);
    adminRouter.delete('/plans/assignments/:id', customPlansRoutes);
  
  // Mount admin router at /api/admin
  app.use('/api/admin', adminRouter);
  
  // Utils - these routes are mounted OUTSIDE the admin router because they don't require admin session:
  // - /promote uses secret key authentication (for initial admin setup when no admin exists)
  // - /cleanup-corrupted-campaigns is a maintenance endpoint
  app.post('/api/admin/promote', utilsRoutes);
  app.post('/api/admin/cleanup-corrupted-campaigns', utilsRoutes);
}

export default registerAdminRoutes;
