module.exports = {
  apps: [{
    name: 'magun-live',
    script: 'index.js',
    restart_delay: 2000,
    max_restarts: 10,
    env: {
      PORT: 4000,
      BASE_DOMAIN: 'magun.cloud',
      SERVE_PATH: process.env.HOME || '/home',
      DEPLOY_PORT_MIN: 40000,
      DEPLOY_PORT_MAX: 49999,
      DEFAULT_TTL: 7200,
    },
  }],
};
