/**
 * Build or serve a production bundle alongside a running dev server.
 *
 * Both commands write to .next by default, so running `next dev` and
 * `next start` from one folder corrupts whichever wrote last. This points
 * production at its own directory instead.
 *
 * A node wrapper rather than cross-env: one fewer dependency, and `set VAR=`
 * does not work the same way in PowerShell, cmd and bash.
 *
 *   node scripts/prod.mjs build
 *   node scripts/prod.mjs start
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const mode = process.argv[2];
if (mode !== 'build' && mode !== 'start') {
  console.error('Usage: node scripts/prod.mjs build|start');
  process.exit(1);
}

const args = mode === 'start' ? ['start', '-p', process.env.PORT ?? '3001'] : ['build'];

// Resolve Next's own entry and run it with this Node, rather than spawning a
// shell. `shell: true` concatenates arguments instead of escaping them, which
// Node now warns about — and on Windows it would also need next.cmd.
const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');

const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: 'inherit',
  env: { ...process.env, NEXT_DIST_DIR: '.next-prod', NODE_ENV: 'production' },
});

child.on('exit', (code) => process.exit(code ?? 0));
