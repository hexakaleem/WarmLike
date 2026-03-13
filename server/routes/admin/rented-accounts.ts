import { Router } from 'express';
import { storage } from '../../repositories/storage';

const router = Router();

// Helper to normalize LinkedIn URL
function normalizeLinkedInUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.pathname;
  } catch {
    return url;
  }
}

// Get all rented accounts in pool
router.get('/', async (req, res) => {
  try {
    const accounts = await storage.getAllRentedAccountsInPool();
    res.json(accounts);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

// Add new rented account
router.post('/', async (req, res) => {
  try {
    const { displayName, unipileAccountId, profileUrl } = req.body;

    if (!unipileAccountId) {
      return res.status(400).json({ message: "Unipile Account ID is required" });
    }

    const normalizedProfileUrl = profileUrl && profileUrl.trim() !== '' ? profileUrl : undefined;
    const normalizedDisplayName = displayName && displayName.trim() !== '' ? displayName : undefined;

    // Fetch Person URN from Unipile
    let personUrn: string | null = null;
    let fetchedProfileUrl: string | undefined = normalizedProfileUrl;
    let fetchedDisplayName: string | undefined = normalizedDisplayName;

    try {
      const unipileApiKey = process.env.UNIPILE_API_KEY;
      let unipileDsn = process.env.UNIPILE_DSN;

      if (unipileApiKey && unipileDsn) {
        if (!unipileDsn.startsWith('http://') && !unipileDsn.startsWith('https://')) {
          unipileDsn = `https://${unipileDsn}`;
        }

        console.log(`[Admin] Fetching account details from Unipile for account: ${unipileAccountId}`);

        const response = await fetch(`${unipileDsn}/api/v1/accounts/${unipileAccountId}`, {
          headers: { "X-API-KEY": unipileApiKey },
        });

        if (response.ok) {
          try {
            const accountData = await response.json();

            if (accountData.identifiers?.linkedin_member_urn) {
              personUrn = accountData.identifiers.linkedin_member_urn;
            } else if (accountData.provider_id) {
              personUrn = accountData.provider_id;
            } else if (accountData.person?.urn) {
              personUrn = accountData.person.urn;
            } else if (accountData.meta?.person?.urn) {
              personUrn = accountData.meta.person.urn;
            } else if (accountData.linkedin?.member?.personUrn) {
              personUrn = accountData.linkedin.member.personUrn;
            }

            if (!fetchedProfileUrl && accountData.profile_url) {
              fetchedProfileUrl = accountData.profile_url;
            }

            if (accountData.display_name) {
              fetchedDisplayName = accountData.display_name;
            }

            console.log(`[Admin] Successfully fetched account data. URN found: ${!!personUrn}`);
          } catch (jsonError) {
            console.warn("[Admin] Failed to parse JSON response from Unipile.");
          }
        }
      }
    } catch (fetchError: any) {
      console.error("[Admin] Network error fetching URN from Unipile:", fetchError.message);
    }

    const finalDisplayName = fetchedDisplayName || `Rented Account ${unipileAccountId.substring(0, 8)}`;

    const account = await storage.createOwnedLinkedinAccount({
      userId: req.session.userId!,
      accountType: "rented",
      displayName: finalDisplayName,
      unipileAccountId,
      profileUrl: fetchedProfileUrl,
      personUrn,
      profileUrlNormalized: fetchedProfileUrl ? normalizeLinkedInUrl(fetchedProfileUrl) : undefined,
      status: "active",
      isAssigned: false,
    });

    res.json(account);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
