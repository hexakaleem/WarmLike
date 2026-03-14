#!/bin/bash
set -e # Exit immediately if a command exits with a non-zero status

echo "=== WarmLike Deployment Script ==="
echo "Ensuring environment is ready..."

# 1. Update system packages (Debian/Ubuntu)
if [ -f /etc/debian_version ]; then
  echo "Updating system packages..."
  sudo apt-get update -y
  sudo apt-get install -y git curl
fi

# 2. Install Node.js 20.x if missing
if ! command -v node &> /dev/null; then
    echo "Node.js not found. Installing Node.js 20.x..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
else
    echo "Node.js is already installed: $(node -v)"
fi

# 3. Ensure PM2 is installed globally
if ! command -v pm2 &> /dev/null; then
    echo "PM2 not found. Installing globally..."
    sudo npm install -g pm2
else
    echo "PM2 is already installed: $(pm2 -v)"
fi

# 4. Install dependencies
echo "Installing project dependencies..."
npm install

# 5. Build application
echo "Building application..."
npm run build

# 6. Database Migrations
echo "Checking for database migrations..."
if [ -f .env ]; then
  if grep -q "DATABASE_URL" .env; then
    echo "Running database push..."
    npm run db:push
  else
    echo "Warning: DATABASE_URL not found in .env, skipping migrations."
  fi
else
   echo "Warning: .env file not found! Skipping migrations."
fi

# 7. Start/Restart with PM2
echo "Starting/Restarting application with PM2..."
# Use ecosystem.config.cjs explicitly
pm2 describe warmlike-app > /dev/null 2>&1
if [ $? -eq 0 ]; then
    echo "Reloading existing process..."
    pm2 reload ecosystem.config.cjs --env production
else
    echo "Starting new process..."
    pm2 start ecosystem.config.cjs --env production
fi

# 8. Save PM2 list so it restarts on reboot
echo "Saving PM2 process list..."
pm2 save

# 9. Setup startup script (optional, but good for EC2)
# sudo pm2 startup # Requires user interaction usually, so skipping for automation unless forced

echo "=== Deployment Complete! ==="
echo "App is running on port 5000 (0.0.0.0)"
