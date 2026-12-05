// LQUID API under pm2. cwd is the ~/lquid-active symlink (like AlignWave's aw-active): it points at the checkout that is live.
// Do not edit by hand to switch branches; use `scripts/lq use <name>`. No secrets here: the API reads its own server/.env.
const cwd = '/home/dev/lquid-active/server'
module.exports = { apps: [
  { name: 'advanta-api', cwd, script: cwd + '/dist/src/main.js', env: { NODE_ENV: 'production' }, autorestart: true, max_restarts: 50, restart_delay: 3000 },
]}
