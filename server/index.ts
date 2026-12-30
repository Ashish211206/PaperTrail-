import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openStore, loadSeed } from './database';
import { createApp } from './app';

const file = resolve(process.env.PAPERTRAIL_DB || 'data/papertrail.sqlite');
const fresh = !existsSync(file);
const store = await openStore(file);
if (fresh) {
  const report = loadSeed(store, process.env.ORDER_SEED_FILE || resolve('data/orders.json'));
  console.log('Seed imported:', report.inserted, 'Skipped:', report.skipped);
}
const app = createApp(store);
if (process.argv.includes('--production')) {
  const { default: express } = await import('express');
  app.use(express.static(resolve('dist')));
  app.get('*', (_req, res) => res.sendFile(resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, fs: { deny: ['**/data/**', '**/*.sqlite*', '**/.env*', '**/.git/**', '**/*.{crt,pem}', '**/.npmrc'] } },
    appType: 'spa'
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, '127.0.0.1', () => console.log(`PaperTrail is running at http://127.0.0.1:${port}`));
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use.` : error.message);
  process.exit(1);
});
