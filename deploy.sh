#!/bin/bash

# Ensure script stops if any command fails
set -e

echo "Starting deployment process..."

# 1. Update and install basic dependencies (uncomment if running for the first time)
# sudo apt update
# sudo apt install -y curl
# curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
# sudo apt install -y nodejs

# 2. Install PM2 globally if it's not installed
if ! command -v pm2 &> /dev/null
then
    echo "PM2 could not be found, installing globally..."
    sudo npm install -g pm2
fi

# 3. Setup Project
echo "Setting up the Project..."
mkdir -p logs
npm install
npm install dotenv # Ensure dotenv is installed for environment variable loading via ecosystem

echo "Building Application..."
# This builds both frontend (vite) and backend (esbuild)
npm run build

echo "Running Database Migrations..."
# Check if .env exists and has DATABASE_URL before trying to push
if [ -f .env ] && grep -q "DATABASE_URL" .env; then
    npm run db:push || echo "Migration command failed (check logs or connection)"
else
    echo "Skipping migrations: DATABASE_URL not found in .env"
fi

# 4. Start / Restart application via PM2
echo "Deploying application with PM2..."
APP_NAME="warmlike-app"

# Since frontend is now served by backend, we only need to manage the api process
if pm2 describe $APP_NAME > /dev/null 2>&1; then
    pm2 restart $APP_NAME
else
    pm2 start ecosystem.config.cjs
fi
pm2 save

echo "======================================"
echo "Deployment successful!"
echo "The application is running in the background."
echo "Backend is serving the Frontend from the same port."
echo "To ensure PM2 starts on reboot, run: pm2 startup"
echo "======================================"
