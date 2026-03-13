import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Helper to normalize LinkedIn URL
function normalizeLinkedInUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    // Extract the path (e.g., /in/username)
    return urlObj.pathname;
  } catch {
    return url;
  }
}

// Get all virtual accounts
router.get('/', async (req, res) => {
  try {
    const accounts = await storage.getAllVirtualAccounts();
    res.json(accounts);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Add new virtual account manually
router.post('/', async (req, res) => {
  try {
    const { unipileAccountId, displayName, profileUrl, personUrn, notes } = req.body;

    if (!unipileAccountId || !displayName) {
      return res.status(400).json({ message: "Unipile account ID and display name are required" });
    }

    const account = await storage.createVirtualAccount({
      unipileAccountId,
      displayName,
      profileUrl: profileUrl || null,
      personUrn: personUrn || null,
      notes: notes || null,
      status: 'available'
    });

    // Log admin action
    await storage.createAuditLog({
      userId: req.session.userId,
      action: 'CREATE_VIRTUAL_ACCOUNT',
      resourceType: 'virtual_account',
      resourceId: account.id,
      granted: true,
      responseStatus: 200,
      metadata: { unipileAccountId, displayName }
    }).catch(err => console.error('[Audit] Failed to log virtual account creation', err));

    console.log(`[Virtual Accounts] Added new virtual account ${account.id} by admin ${req.session.userId}`);
    res.json(account);
  } catch (error: any) {
    console.error("[Virtual Accounts] Error adding account:", error);
    res.status(500).json({ message: error.message });
  }
});

// Add virtual account from Unipile
router.post('/from-external', async (req, res) => {
  try {
    const { unipileAccountId, notes } = req.body;

    if (!unipileAccountId) {
      return res.status(400).json({ message: "unipileAccountId is required" });
    }

    const unipileApiKey = process.env.UNIPILE_API_KEY;
    let unipileDsn = process.env.UNIPILE_DSN;

    if (!unipileApiKey || !unipileDsn) {
      return res.status(500).json({ message: "Unipile API not configured" });
    }

    if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
      unipileDsn = `https://${unipileDsn}`;
    }

    const response = await fetch(`${unipileDsn}/api/v1/accounts/${unipileAccountId}`, {
      headers: { "X-API-KEY": unipileApiKey }
    });

    if (!response.ok) {
      if (response.status === 404) return res.status(404).json({ message: "Unipile account not found" });
      return res.status(response.status).json({ message: `Failed to fetch from Unipile: ${response.statusText}` });
    }

    const accountData = await response.json();

    // Extract display name
    const displayName = accountData.name ||
      accountData.display_name ||
      accountData.connection_params?.im?.firstName + ' ' + accountData.connection_params?.im?.lastName ||
      'Unknown Account';

    // Extract profile URL
    const profileUrl = accountData.profile_url ||
      accountData.profileUrl ||
      (accountData.connection_params?.im?.publicIdentifier
        ? `https://linkedin.com/in/${accountData.connection_params.im.publicIdentifier}`
        : null);

    // Extract person URN
    let personUrn: string | null = null;
    if (accountData.connection_params?.im?.id) {
      personUrn = accountData.connection_params.im.id;
    } else if (accountData.identifiers?.linkedin_member_urn) {
      personUrn = accountData.identifiers.linkedin_member_urn;
    } else if (accountData.provider_id) {
      personUrn = accountData.provider_id;
    } else if (accountData.public_identifier) {
      personUrn = accountData.public_identifier;
    } else if (accountData.connection_params?.im?.publicIdentifier) {
      personUrn = accountData.connection_params.im.publicIdentifier;
    }

    const headline = accountData.connection_params?.im?.headline || null;

    // Create virtual account
    const user = await storage.getUser(req.session.userId!);
    const account = await storage.createVirtualAccount({
      unipileAccountId,
      displayName: displayName.trim(),
      profileUrl: profileUrl || null,
      personUrn: personUrn || null,
      notes: notes || `Added by admin ${user?.username || user?.email} via Unipile import${headline ? ` - ${headline}` : ''}`,
      status: 'available'
    });

    console.log(`[Virtual Accounts] Added virtual account ${account.id} from Unipile by admin ${req.session.userId}`);
    res.json({
      ...account,
      message: "Virtual account successfully added from Unipile"
    });
  } catch (error: any) {
    console.error("[Virtual Accounts] Error adding account from Unipile:", error);
    res.status(500).json({ message: error.message });
  }
});

// Preview Unipile account before adding
router.get('/preview-external/:unipileAccountId', async (req, res) => {
  try {
    const { unipileAccountId } = req.params;

    // Check if account already exists
    const existingVirtual = await storage.getVirtualAccountByUnipileId(unipileAccountId);
    const existingLinked = await storage.getOwnedLinkedinAccountByUnipileId(unipileAccountId);

    const unipileApiKey = process.env.UNIPILE_API_KEY;
    let unipileDsn = process.env.UNIPILE_DSN;

    if (!unipileApiKey || !unipileDsn) {
      return res.status(500).json({ message: "Unipile API not configured" });
    }

    if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
      unipileDsn = `https://${unipileDsn}`;
    }

    const response = await fetch(`${unipileDsn}/api/v1/accounts/${unipileAccountId}`, {
      headers: { "X-API-KEY": unipileApiKey },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return res.status(404).json({ message: "Unipile account not found" });
      }
      return res.status(response.status).json({
        message: `Failed to fetch from Unipile: ${response.statusText}`
      });
    }

    const accountData = await response.json();

    const displayName = accountData.name ||
      accountData.display_name ||
      (accountData.connection_params?.im?.firstName && accountData.connection_params?.im?.lastName
        ? `${accountData.connection_params.im.firstName} ${accountData.connection_params.im.lastName}`
        : 'Unknown Account');

    const profileUrl = accountData.profile_url ||
      accountData.profileUrl ||
      (accountData.connection_params?.im?.publicIdentifier
        ? `https://linkedin.com/in/${accountData.connection_params.im.publicIdentifier}`
        : null);

    let personUrn: string | null = null;
    if (accountData.connection_params?.im?.id) {
      personUrn = accountData.connection_params.im.id;
    } else if (accountData.identifiers?.linkedin_member_urn) {
      personUrn = accountData.identifiers.linkedin_member_urn;
    } else if (accountData.provider_id) {
      personUrn = accountData.provider_id;
    }

    const headline = accountData.connection_params?.im?.headline || null;

    res.json({
      unipileAccountId,
      type: accountData.type,
      displayName: displayName.trim(),
      profileUrl,
      personUrn,
      headline,
      isLinkedIn: accountData.type === "LINKEDIN",
      alreadyInPool: !!existingVirtual,
      alreadyLinkedToUser: !!existingLinked,
      canAdd: accountData.type === "LINKEDIN" && !existingVirtual && !existingLinked
    });
  } catch (error: any) {
    console.error("[Virtual Accounts] Error previewing Unipile account:", error);
    res.status(500).json({ message: error.message });
  }
});

// Update virtual account
router.patch('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const account = await storage.updateVirtualAccount(id, updates);
    if (!account) {
      return res.status(404).json({ message: "Virtual account not found" });
    }

    res.json(account);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Delete virtual account
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const account = await storage.getVirtualAccount(id);
    if (!account) {
      return res.status(404).json({ message: "Virtual account not found" });
    }

    if (account.status === 'assigned') {
      return res.status(400).json({ message: "Cannot delete assigned account. Release it first." });
    }

    await storage.deleteVirtualAccount(id);

    // Log admin action
    await storage.createAuditLog({
      userId: req.session.userId,
      action: 'DELETE_VIRTUAL_ACCOUNT',
      resourceType: 'virtual_account',
      resourceId: id,
      granted: true,
      responseStatus: 200,
      metadata: { unipileAccountId: account.unipileAccountId, displayName: account.displayName }
    }).catch(err => console.error('[Audit] Failed to log virtual account deletion', err));

    console.log(`[Virtual Accounts] Deleted virtual account ${id} by admin ${req.session.userId}`);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Release virtual account back to pool
router.post('/:id/release', async (req, res) => {
  try {
    const { id } = req.params;

    const account = await storage.getVirtualAccount(id);
    if (!account) {
      return res.status(404).json({ message: "Virtual account not found" });
    }

    // Clear campaign references
    const campaignsUsingAccount = await storage.getCampaignsByVirtualAccountId(id);
    for (const campaign of campaignsUsingAccount) {
      await storage.updateCampaign(campaign.id, {
        virtualAccountId: null,
        status: 'paused',
        approvalStatus: campaign.approvalStatus === 'pending' ? 'rejected' : campaign.approvalStatus
      });
      console.log(`[Virtual Accounts] Cleared virtual account reference from campaign ${campaign.id}`);
    }

    const releasedAccount = await storage.releaseVirtualAccount(id);
    console.log(`[Virtual Accounts] Released virtual account ${id} by admin ${req.session.userId}, cleared ${campaignsUsingAccount.length} campaign(s)`);
    res.json(releasedAccount);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Unassign virtual account from user
router.post('/:id/unassign', async (req, res) => {
  try {
    const { id } = req.params;

    const account = await storage.getVirtualAccount(id);
    if (!account) {
      return res.status(404).json({ message: "Virtual account not found" });
    }

    // Get campaigns using this virtual account
    const campaignsUsingAccount = await storage.getCampaignsByVirtualAccountId(id);

    // Gather current assignment info before unassigning
    let assignmentInfo: any = {
      virtualAccountId: id,
      virtualAccountName: account.displayName,
      wasAssigned: account.status === 'assigned',
      previousUserId: account.assignedUserId,
      campaignCount: campaignsUsingAccount.length,
      previousCampaigns: [] as any[],
    };

    // Get user info if assigned
    if (account.assignedUserId) {
      const assignedUser = await storage.getUser(account.assignedUserId);
      assignmentInfo.previousUser = assignedUser ? {
        id: assignedUser.id,
        username: assignedUser.username,
        email: assignedUser.email
      } : null;
    }

    // Process all campaigns
    for (const campaign of campaignsUsingAccount) {
      const campaignInfo: any = {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        feedId: campaign.feedId
      };

      if (campaign.reactAsPageId) {
        const page = await storage.getLinkedinPage(campaign.reactAsPageId);
        campaignInfo.page = page ? {
          id: page.id,
          name: page.pageName,
          pageUrl: page.pageUrl
        } : null;
      }

      assignmentInfo.previousCampaigns.push(campaignInfo);

      await storage.updateCampaign(campaign.id, {
        virtualAccountId: null,
        status: 'paused',
        approvalStatus: null
      });
    }

    // Delete associated LinkedIn account record
    if (account.assignedUserId) {
      const userAccounts = await storage.getAllownedLinkedinAccountsByUser(account.assignedUserId);
      const rentedAccount = userAccounts.find(a =>
        a.accountType === 'rented' && a.unipileAccountId === account.unipileAccountId
      );
      if (rentedAccount) {
        await storage.deleteOwnedLinkedinAccount(rentedAccount.id);
        assignmentInfo.deletedLinkedinAccountId = rentedAccount.id;
      }
    }

    // Release the virtual account
    const releasedAccount = await storage.releaseVirtualAccount(id);

    console.log(`[Virtual Accounts] Fully unassigned virtual account ${id} from user ${account.assignedUserId} by admin ${req.session.userId}`);

    res.json({
      ...assignmentInfo,
      releasedAccount
    });
  } catch (error: any) {
    console.error("[Virtual Accounts] Error unassigning account:", error);
    res.status(500).json({ message: error.message });
  }
});

export default router;
