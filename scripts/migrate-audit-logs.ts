import { neon } from '@neondatabase/serverless';
import 'dotenv/config';

/**
 * Migration: Add audit_logs table
 * Description: Creates audit_logs table for comprehensive security audit trail
 * Run: npm run migrate:audit-logs
 */

const sql = neon(process.env.DATABASE_URL!);

async function migrate() {
    console.log('🔄 Starting audit_logs migration...');

    try {
        // Create audit_logs table
        await sql`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        session_id VARCHAR(255),
        action VARCHAR(100) NOT NULL,
        method VARCHAR(10),
        path TEXT,
        resource_type VARCHAR(50),
        resource_id VARCHAR(100),
        ip_address VARCHAR(45),
        user_agent TEXT,
        request_body JSONB,
        query_params JSONB,
        response_status INTEGER,
        granted BOOLEAN NOT NULL DEFAULT true,
        denial_reason TEXT,
        duration_ms INTEGER,
        metadata JSONB
      );
    `;
        console.log('✅ Created audit_logs table');

        // Create indexes for efficient querying
        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp DESC);`;
        console.log('✅ Created index: idx_audit_logs_timestamp');

        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id, timestamp DESC);`;
        console.log('✅ Created index: idx_audit_logs_user_id');

        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs(resource_type, resource_id);`;
        console.log('✅ Created index: idx_audit_logs_resource');

        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_denied ON audit_logs(granted, timestamp DESC) WHERE NOT granted;`;
        console.log('✅ Created index: idx_audit_logs_denied');

        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);`;
        console.log('✅ Created index: idx_audit_logs_action');

        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_ip ON audit_logs(ip_address);`;
        console.log('✅ Created index: idx_audit_logs_ip');

        // Partial index for failed requests only
        await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_errors ON audit_logs(timestamp DESC) WHERE response_status >= 400;`;
        console.log('✅ Created index: idx_audit_logs_errors');

        // Add table comment
        await sql`COMMENT ON TABLE audit_logs IS 'Comprehensive audit trail for all API requests and access attempts';`;

        console.log('✅ Migration completed successfully!');
        console.log('📊 Audit logging is now fully operational');

    } catch (error) {
        console.error('❌ Migration failed:', error);
        process.exit(1);
    }

    process.exit(0);
}

migrate();
