// LQUID API under pm2. cwd is the ~/lquid-active symlink (like AlignWave's aw-active): it points at the checkout that is live.
// Do not edit by hand to switch branches; use `scripts/lq use <name>`. No secrets here: the API reads its own server/.env.
const cwd = '/home/dev/lquid-active/server'
module.exports = { apps: [
  { name: 'advanta-api', cwd, script: cwd + '/dist/src/main.js', env: { NODE_ENV: 'production' },
    autorestart: true, max_restarts: 50, restart_delay: 3000,
    kill_timeout: 5000, // SIGINT first: the job queue closes its Mongo connection so an open transaction ends at once
    // watch the compiled build only (lq builds into dist-next and swaps it in as dist, so a restart never fires mid-compile)
    watch: ['dist'], watch_delay: 3000,
    ignore_watch: ['node_modules', 'logs', 'data', 'dist-prev', 'dist-tmp', 'dist-next', 'coverage', '.git',
                   '../client', '../docs', '../scripts', 'src', 'test', '*.log', '*.tgz', '*.tsbuildinfo'],
  },
]}
