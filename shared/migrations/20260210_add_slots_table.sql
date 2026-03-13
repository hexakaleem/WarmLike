-- Migration: Add slots table for slot-based campaign processing
-- Created: 2026-02-10
-- Purpose: Track and limit concurrent campaign execution slots

-- Create the slots table
CREATE TABLE IF NOT EXISTS slots (
  id VARCHAR(255) PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id VARCHAR(255) NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_type VARCHAR(50) NOT NULL, -- "15min", "30min", "60min" based on campaign frequency
  status VARCHAR(50) DEFAULT 'active' NOT NULL, -- "active", "completed", "timeout", "cancelled"
  expires_at TIMESTAMP NOT NULL, -- When the slot expires (now + frequency)
  pages_processed INTEGER DEFAULT 0 NOT NULL,
  posts_processed INTEGER DEFAULT 0 NOT NULL,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_slots_campaign_active 
  ON slots(campaign_id, status);

CREATE INDEX IF NOT EXISTS idx_slots_expires_at 
  ON slots(expires_at);

CREATE INDEX IF NOT EXISTS idx_slots_type_status 
  ON slots(slot_type, status);

-- Create index for user-based queries
CREATE INDEX IF NOT EXISTS idx_slots_user_id 
  ON slots(user_id);

-- Add comments for documentation
COMMENT ON TABLE slots IS 'Tracks execution slots for campaigns to limit concurrent processing';
COMMENT ON COLUMN slots.slot_type IS 'Frequency type based on campaign frequency (15min, 30min, 60min)';
COMMENT ON COLUMN slots.status IS 'Slot status: active (running), completed (finished), timeout (expired), cancelled (manual stop)';
COMMENT ON COLUMN slots.expires_at IS 'Timestamp when the slot expires - campaigns cannot run past this time';
