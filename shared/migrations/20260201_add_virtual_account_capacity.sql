-- Migration: Add capacity tracking to virtual accounts pool
-- Date: 2026-02-01
-- Description: Virtual accounts now have the same capacity tracking as owned accounts

-- Add maxUnits column with default value of 4 (same as owned accounts)
ALTER TABLE virtual_accounts_pool
ADD COLUMN IF NOT EXISTS max_units INTEGER NOT NULL DEFAULT 4;

-- Add usedUnits column with default value of 0
ALTER TABLE virtual_accounts_pool
ADD COLUMN IF NOT EXISTS used_units INTEGER NOT NULL DEFAULT 0;

-- Update existing records to recalculate usage based on active campaigns
-- This updates usedUnits for all virtual accounts based on their assigned campaigns
UPDATE virtual_accounts_pool v
SET used_units = COALESCE(
  (
    SELECT SUM(
      CASE 
        WHEN c.frequency = 15 THEN 4
        WHEN c.frequency = 30 THEN 2
        ELSE 1
      END
    )
    FROM campaigns c
    WHERE c.virtual_account_id = v.id 
      AND c.status = 'active'
  ), 
  0
);
