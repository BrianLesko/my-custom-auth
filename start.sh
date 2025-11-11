#!/bin/bash

export PATH=/home/lesko/.nvm/versions/node/v22.14.0/bin:$PATH

OS_PATH="$(dirname "$(realpath "$0")")"
cd "$OS_PATH"
echo "cd to $OS_PATH"

# Create logs directory if it doesn't exist
mkdir -p "$OS_PATH/logs"

# Add global variables
export SITE_NAME="$(basename "$(pwd)")"
export DB_PATH="$OS_PATH/auth.db"
# Auth by JWT
export JWT_SECRET="${JWT_SECRET:-YOUR_JWT_SECRET_HERE}"
export SESSION_COOKIE_NAME="${SESSION_COOKIE_NAME:-bjl_jwt}"
export SEND_EMAIL_API_URL="${SEND_EMAIL_API_URL:-https://your-domain.com/api/send-email}"
export FROM_EMAIL="${FROM_EMAIL:-login@your-domain.com}"

# Start Node.js services
npm run send-email-login &
npm run handle-magic-link &
npm run logout &

# Start Python verify service
cd "$OS_PATH/api/auth/verify"
PORT=3024 python3 verify.py > /dev/null 2>&1 &

