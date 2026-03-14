module.exports = {
  apps: [{
    name: "warmlike-app",
    script: "dist/index.js",
    instances: 1, // Start with 1 instance to avoid potential issues with state/websockets initially
    exec_mode: "fork", // Use fork mode for ESM compatibility if needed, though node handles it fine with type: module
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    error_file: './logs/app-error.log',
    out_file: './logs/app-out.log',
    merge_logs: true,
    node_args: '-r dotenv/config',
    env_file: './.env',
    env: {
      NODE_ENV: "production",
      // Allow PORT to be overridden by the environment (e.g. Elastic Beanstalk)
      PORT: process.env.PORT || 5000,
      HOST: "0.0.0.0"
    }
  }]
}
