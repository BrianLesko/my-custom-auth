-- Authentication Database Schema
-- Minimal tables required for the auth system

-- Users table (for admin users and company employees)
CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    email TEXT NOT NULL,
    name TEXT,
    phone TEXT,
    company_id TEXT,
    is_admin BOOLEAN DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index on email for faster lookups
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);

-- Customers table (for regular customer access)
CREATE TABLE IF NOT EXISTS customers (
    customer_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    phone TEXT,
    company_id TEXT,
    has_access BOOLEAN DEFAULT 0,
    stripe_customer_id TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index on email for faster lookups
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);

-- Optional: Companies table (if you need multi-tenant support)
-- Uncomment if needed
-- CREATE TABLE IF NOT EXISTS companies (
--     company_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
--     name TEXT NOT NULL,
--     description TEXT,
--     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
-- );

-- Sample data for testing (remove in production)
-- Admin user
INSERT OR IGNORE INTO users (user_id, email, name, is_admin, company_id) 
VALUES ('admin-001', 'admin@example.com', 'Admin User', 1, 'company-001');

-- Regular customer with access
INSERT OR IGNORE INTO customers (customer_id, email, name, has_access) 
VALUES ('customer-001', 'user@example.com', 'Test User', 1);

-- Regular customer without access (will be denied login)
INSERT OR IGNORE INTO customers (customer_id, email, name, has_access) 
VALUES ('customer-002', 'noaccess@example.com', 'No Access User', 0);



