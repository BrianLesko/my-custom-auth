# Custom JWT Magic Link Authentication System

A reusable, passwordless authentication system using JWT tokens and magic links sent via email.

## Overview

This authentication system provides a secure, passwordless login flow:

1. User enters their email
2. System sends a magic link via email (JWT with 15min expiration)
3. User clicks the link
4. System validates the token and sets a session cookie (JWT with 7-day expiration)
5. Protected routes verify the session cookie

## Architecture

### Components

```
my-custom-auth/
├── README.md                          # This file
├── package.json                       # Node.js dependencies and scripts
├── start.sh                           # Starts all auth services
├── database-schema.sql                # Database schema with sample data
├── Caddyfile                          # Main Caddyfile (imports subdirectories)
├── auth.db                            # SQLite database (created on first run)
├── logs/                              # Service logs directory (created on first run)
├── api/
│   ├── Caddyfile                      # Auth API route definitions
│   ├── auth-protect                   # Reusable auth protection snippet
│   ├── middleware.js                  # Rate limiting middleware
│   └── auth/
│       ├── verify/
│       │   ├── verify.py              # JWT verification service (Python, port 3024)
│       │   └── requirements.txt       # Python dependencies (PyJWT)
│       ├── send-email-login/
│       │   └── server.js              # Magic link sender (Node.js, port 3004)
│       ├── handle-magic-link/
│       │   └── server.js              # Magic link handler (Node.js, port 3005)
│       └── logout/
│           └── server.js              # Logout service (Node.js, port 3011)
└── public/
    ├── Caddyfile                      # Public routes configuration
    └── login/
        └── index.html                 # Login page UI

```

## Authentication Flow

### 1. Login Request (`/api/auth/send-email-login`)

- User submits email
- Server validates email exists in database
- Checks if user has access (`has_access` flag for customers, `is_admin` for admins)
- Generates JWT with 15-minute expiration
- Sends magic link email

### 2. Magic Link Click (`/api/auth/handle-magic-link`)

- User clicks link in email
- Server validates the short-lived JWT
- Creates new session JWT (7-day expiration)
- Sets HttpOnly session cookie
- Redirects to dashboard

### 3. Protected Route Access (`/api/auth/verify`)

- Client makes request with session cookie
- Server validates JWT from cookie
- Returns 200 + user email header if valid
- Returns 401 if invalid/expired

### 4. Logout (`/api/auth/logout`)

- Clears session cookie
- Returns success message

## JWT Structure

### Magic Link Token (15-minute expiration)

```json
{
  "email": "user@example.com",
  "is_admin": false,
  "company_id": "optional_company_id"
}
```

### Session Token (7-day expiration)

```json
{
  "email": "user@example.com",
  "is_admin": false,
  "company_id": "optional_company_id"
}
```

## Environment Variables

Required environment variables:

```bash
# JWT Configuration
JWT_SECRET="your-secret-key-here"              # Secret for signing JWTs
SESSION_COOKIE_NAME="bjl_jwt"                  # Name of session cookie

# Database
DB_PATH="/path/to/database.db"                 # SQLite database path

# Email Service
SEND_EMAIL_API_URL="https://your-domain.com/api/send-email"
FROM_EMAIL="login@your-domain.com"

# Service Ports
PORT_VERIFY=3024                               # Verify service
PORT_SEND_EMAIL_LOGIN=3004                     # Send email login
PORT_HANDLE_MAGIC_LINK=3005                    # Handle magic link
PORT_LOGOUT=3011                               # Logout service
```

## Database Schema

The `database-schema.sql` file includes the required tables. Import it with:

```bash
sqlite3 auth.db < database-schema.sql
```

### Required Tables

#### `users` table

For admin users and company employees. Key columns for auth:

- `email` - User email address (used for login)
- `is_admin` - Admin flag (1 for admin, 0 for regular)
- `company_id` - Optional company association

```sql
CREATE TABLE users (
    user_id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    phone TEXT,
    company_id TEXT,
    is_admin BOOLEAN DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

#### `customers` table

For regular customer access. Key columns for auth:

- `email` - Customer email address (used for login)
- `has_access` - Access flag (1 to allow login, 0 to deny)
- `company_id` - Optional company association

```sql
CREATE TABLE customers (
    customer_id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    phone TEXT,
    company_id TEXT,
    has_access BOOLEAN DEFAULT 0,
    stripe_customer_id TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**Note**: The auth system checks:

1. First checks `users` table for `is_admin = 1`
2. If not found, checks `customers` table for `has_access = 1`
3. Denies access if neither condition is met

## Security Features

1. **HttpOnly Cookies**: Session tokens stored in HttpOnly cookies to prevent XSS attacks
2. **Secure Flag**: Cookies marked as Secure in HTTPS environments
3. **SameSite**: Lax setting to prevent CSRF attacks
4. **Rate Limiting**: 5 requests per minute per IP (configurable)
5. **Token Expiration**: Short-lived magic links (15min), longer sessions (7 days)
6. **Email Validation**: Validates email format and database existence
7. **Access Control**: Checks `has_access` flag before allowing login

## Quick Start

### 1. Install Dependencies

**Python (verify service):**

```bash
cd api/auth/verify
pip install -r requirements.txt
cd ../../..
```

**Node.js (all services):**

```bash
npm install
```

### 2. Initialize Database

Create the database with sample users:

```bash
sqlite3 auth.db < database-schema.sql
```

This creates:

- Admin user: `admin@example.com` (is_admin=1)
- Customer with access: `user@example.com` (has_access=1)
- Customer without access: `noaccess@example.com` (has_access=0)

### 3. Configure Environment

Edit `start.sh` and update these variables:

```bash
export JWT_SECRET="your-secret-key-here"              # Use a strong random secret
export SEND_EMAIL_API_URL="https://your-domain.com/api/send-email"
export FROM_EMAIL="login@your-domain.com"
```

### 4. Update Caddyfile Paths

Update the import paths in the Caddyfiles to use absolute paths:

- `Caddyfile`: Update import paths
- `public/Caddyfile`: Update root path
- `api/Caddyfile`: Update CORS origin to your domain

### 5. Start All Services

Make the start script executable and run it:

```bash
chmod +x start.sh
./start.sh
```

This will start:

- Verify service (Python) on port 3024
- Send Email Login (Node.js) on port 3004
- Handle Magic Link (Node.js) on port 3005
- Logout (Node.js) on port 3011

### 6. Test the System

Visit `http://localhost/login` (if using Caddy) or test with curl:

```bash
# Request magic link
curl -X POST http://localhost:3004/ \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com"}'
```

## Frontend Integration

### Login Page

```javascript
// Send magic link
async function login(email) {
  const response = await fetch("/api/auth/send-email-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });

  if (response.ok) {
    alert("Check your email for the login link!");
  }
}
```

### Protected Page

```javascript
// Verify authentication
async function checkAuth() {
  const response = await fetch("/api/auth/verify", {
    credentials: "include",
    headers: { "X-Forwarded-Uri": window.location.pathname },
  });

  if (!response.ok) {
    window.location.href = "/login";
    return;
  }

  const userEmail = response.headers.get("X-User-Email");
  console.log("Authenticated as:", userEmail);
}
```

### Logout

```javascript
async function logout() {
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  });
  window.location.href = "/login";
}
```

## Reverse Proxy Configuration (Caddy)

The auth system includes three Caddyfile components:

### 1. `Caddyfile` (Main configuration)

Example configuration with auth routes. Import this into your main Caddy config or use as a starting point.

### 2. `api/Caddyfile` (Auth routes)

Contains all auth endpoint definitions:

- `/api/auth/verify` - JWT verification
- `/api/auth/send-email-login` - Send magic link
- `/api/auth/handle-magic-link` - Handle magic link click
- `/api/auth/logout` - Logout

**Import into your main Caddyfile:**

```caddyfile
import /path/to/my-custom-auth/api/Caddyfile
```

### 3. `api/auth-protect` (Protection snippet)

Reusable snippet to protect any route with authentication. Add this before any protected route.

**Example: Protect a route**

```caddyfile
handle_path /api/protected-endpoint* {
    import /path/to/my-custom-auth/api/auth-protect
    reverse_proxy 0.0.0.0:8000
}
```

**Example: Protect a dashboard**

```caddyfile
handle_path /dashboard* {
    import /path/to/my-custom-auth/api/auth-protect
    root * /var/www/dashboard
    file_server
}
```

### How Auth Protection Works

When a protected route is accessed:

1. Request is first sent to verify service (port 3024)
2. Verify service checks JWT cookie
3. If valid (200), request continues to protected route
4. If invalid (401/500), user is redirected to `/login?back={original-url}`
5. User email is passed via `X-User-Email` header

## Customization

### Email Template

Edit the `getMagicLoginEmailHtmlJs()` function in `services/send-email-login/server.js` to customize:

- Email styling
- Organization name
- Button text
- Footer content

### Token Expiration

Modify JWT expiration times:

- **Magic link**: Change `expiresIn: "15m"` in `send-email-login/server.js`
- **Session**: Change `expiresIn: "7d"` in `handle-magic-link/server.js`

### Rate Limiting

Adjust rate limits in `middleware/rate-limiter.js`:

```javascript
const rateLimiter = new RateLimiterMemory({
  points: 5, // Number of requests
  duration: 60, // Time window in seconds
});
```

## API Reference

### POST `/api/auth/send-email-login`

**Request:**

```json
{
  "email": "user@example.com"
}
```

**Responses:**

- `200`: Magic link sent
- `400`: Invalid email format
- `404`: Email not found
- `403`: Access denied
- `429`: Rate limit exceeded
- `500`: Server error

### GET `/api/auth/handle-magic-link/?key=TOKEN`

**Query Parameters:**

- `key`: The JWT magic link token

**Responses:**

- `302`: Redirect to dashboard with session cookie
- `400`: Invalid link or expired token

### GET `/api/auth/verify`

**Headers:**

- `Cookie`: Session cookie
- `X-Forwarded-Uri`: Current page URL (optional)

**Response Headers:**

- `X-User-Email`: User's email address
- `Access-Control-Expose-Headers`: Exposed headers

**Responses:**

- `200`: Authenticated
- `401`: Unauthorized
- `500`: Server error

### POST `/api/auth/logout`

**Responses:**

- `200`: Logged out successfully
- `429`: Rate limit exceeded

## Testing

### Test Magic Link Flow

```bash
# 1. Request magic link
curl -X POST http://localhost:3004/ \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}'

# 2. Extract token from email and visit link
curl -v "http://localhost:3005/?key=YOUR_TOKEN_HERE"

# 3. Verify authentication (use cookie from step 2)
curl -v http://localhost:3024/ \
  -H "Cookie: bjl_jwt=YOUR_SESSION_TOKEN"
```

## Dependencies

### Python

- `PyJWT` - JWT encoding/decoding

### Node.js

- `jsonwebtoken` - JWT creation/verification
- `sqlite3` - Database access
- `rate-limiter-flexible` - Rate limiting
- `express` - Web framework (logout service)
- `node-fetch` - HTTP requests (for email API)

## Deployment Considerations

1. **HTTPS Required**: Always use HTTPS in production for secure cookies
2. **JWT Secret**: Use a strong, random secret (at least 256 bits)
3. **Database Backups**: Regular backups of user database
4. **Email Service**: Reliable email delivery service required
5. **Rate Limiting**: Monitor and adjust based on traffic patterns
6. **Logging**: Implement proper logging for security events
7. **Monitoring**: Monitor auth service health and response times

## Troubleshooting

### "Unauthorized - Missing authentication token"

- Check that cookie is being sent with request
- Verify cookie name matches `SESSION_COOKIE_NAME`
- Ensure `credentials: 'include'` in fetch requests

### "Invalid or Expired Link"

- Magic links expire after 15 minutes
- Check system clock synchronization
- Verify JWT_SECRET matches across services

### "Email not found"

- User must exist in `users` or `customers` table
- Check `has_access` flag is set to true for customers
- Verify `is_admin` flag for admin users

### Rate Limit Exceeded

- Wait 60 seconds and try again
- Adjust rate limits in middleware if needed
- Check for IP address detection issues

## License

[Your License Here]

## Credits

Created by Brian Lesko
Original implementation: January 2025
