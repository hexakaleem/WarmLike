module.exports = {
  apps: [{
    name: "warmlike-app",
    script: "dist/index.js",
    instances: 1, // Start with 1 instance to avoid potential issues with state/websockets initially
    exec_mode: "fork", // Use fork mode for ESM compatibility if needed, though node handles it fine with type: module
    env: {
      NODE_ENV: "production",
      PORT: 8000,
      HOST: "0.0.0.0"
    }
  }]
}
