import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openStore, loadSeed } from './database';
import { listOrder, workQueue, TODAY, STAGE_LABELS, SERVICE_LABELS } from './domain';

const file = resolve(process.env.PAPERTRAIL_DB || 'data/papertrail.sqlite');
const fresh = !existsSync(file);
const store = await openStore(file);
if (fresh) {
  const report = loadSeed(store, process.env.ORDER_SEED_FILE || resolve('data/orders.json'));
  console.log('Seed imported:', report.inserted, 'Skipped:', report.skipped);
}
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.get('/api/meta', (_req, res) => res.json({ today: TODAY, stages: STAGE_LABELS, services: SERVICE_LABELS }));
app.get('/api/orders', (_req, res) => res.json(store.all().map(o => listOrder(o))));
app.get('/api/queue', (_req, res) => res.json(workQueue(store.all().map(o => listOrder(o)))));
app.get('/api/orders/:reference/history', (req, res) => {
  const ref = req.params.reference.toUpperCase();
  if (!store.get(ref)) { res.status(404).json({ error: 'Order not found.' }); return; }
  res.json(store.history(ref));
});
app.post('/api/orders/:reference/actions', (req, res) => {
  try {
    const { action, actor, reason } = req.body ?? {};
    const order = store.change(req.params.reference.toUpperCase(), action, actor, reason);
    res.json(listOrder(order));
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});
// Return only customer-facing fields. A failed lookup has one generic response.
app.post('/api/track', (req, res) => {
  const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim().toUpperCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const order = store.get(reference);
  if (!order || order.email !== email) { res.status(404).json({ error: 'We could not find a matching order.' }); return; }
  res.json({ reference: order.reference, service: SERVICE_LABELS[order.service], stage: order.stage,
    dueDate: listOrder(order).dueDate });
});
if (process.argv.includes('--production')) {
  app.use(express.static(resolve('dist')));
  app.get('*', (_req, res) => res.sendFile(resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 3000);
app.listen(port, '127.0.0.1', () => console.log(`PaperTrail is running at http://127.0.0.1:${port}`));
