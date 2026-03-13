-- Migration: Add audit logging table
-- Description: Comprehensive audit trail for security, compliance, and forensics
-- Created: 2026-01-10

-- Create audit_logs table
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- User information
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    session_id VARCHAR(255),
    
    -- Request information
    action VARCHAR(100) NOT NULL,
    method VARCHAR(10),
    path TEXT,
    resource_type VARCHAR(50),
    resource_id VARCHAR(100),
    
    -- Network information
    ip_address INET,
    user_agent TEXT,
    
    -- Request/Response details
    request_body JSONB,
    query_params JSONB,
    response_status INTEGER,
    
    -- Access control
    granted BOOLEAN NOT NULL DEFAULT true,
    denial_reason TEXT,
    
    -- Performance metrics
    duration_ms INTEGER,
    
    -- Additional metadata
    metadata JSONB
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_denied ON audit_logs(granted, timestamp DESC) WHERE NOT granted;
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_ip ON audit_logs(ip_address);

-- Partial index for failed requests only
CREATE INDEX IF NOT EXISTS idx_audit_logs_errors ON audit_logs(timestamp DESC) 
    WHERE response_status >= 400;

-- Comment on table
COMMENT ON TABLE audit_logs IS 'Comprehensive audit trail for all API requests and access attempts';

-- Add retention policy comment (implement with pg_cron or external tool)
COMMENT ON COLUMN audit_logs.timestamp IS 'Recommend retention of 90 days for regular logs, 365 days for denied access';
