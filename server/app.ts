import express from 'express';
import { StoreError, type OrderStore } from './database';
import { listOrder, workQueue, TODAY, STAGE_LABELS, SERVICE_LABELS } from './domain';

function referenceOf(value: unknown) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}
export function createApp(store: OrderStore) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.get('/api/meta', (_req, res) => res.json({ today: TODAY, stages: STAGE_LABELS, services: SERVICE_LABELS }));
  app.get('/api/orders', (_req, res) => res.json(store.all().map(o => listOrder(o))));
  app.get('/api/queue', (_req, res) => res.json(workQueue(store.all().map(o => listOrder(o)))));
  app.get('/api/orders/:reference/history', (req, res) => {
    const ref = referenceOf(req.params.reference);
    if (!store.get(ref)) { res.status(404).json({ error: 'Order not found.' }); return; }
    res.json(store.history(ref));
  });
  app.post('/api/orders/:reference/actions', (req, res) => {
    try {
      const { action, actor, reason } = req.body ?? {};
      const order = store.change(referenceOf(req.params.reference), action, actor, reason);
      res.json(listOrder(order));
    } catch (error) {
      const status = error instanceof StoreError ? error.status : 400;
      res.status(status).json({ error: error instanceof Error ? error.message : 'Something went wrong.' });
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
  app.use((error: { type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (error?.type === 'entity.parse.failed') { res.status(400).json({ error: 'Request body must be JSON.' }); return; }
    next(error);
  });
  return app;
}
