import { writeFileSync } from 'node:fs';
import { openStore, loadSeed } from '../server/database';
import { listOrder, workQueue, TODAY, STAGE_LABELS, SERVICE_LABELS } from '../server/domain';

// Use an isolated in-memory database so the walkthrough cannot change app data.
const store = await openStore();
try {
  loadSeed(store);
  const orders = store.all().map(o => listOrder(o)).sort((a, b) =>
    Number(a.stage === 'DELIVERED') - Number(b.stage === 'DELIVERED') || a.dueDate.localeCompare(b.dueDate));
  const queue = workQueue(orders);
  const reference = orders.find(o => o.stage === 'SUBMITTED')!.reference;
  const before = store.get(reference)!;
  const held = store.change(reference, 'hold', 'Operations demo', 'Waiting for a clearer scan.');
  const resumed = store.change(reference, 'resume', 'Operations demo');
  writeFileSync('data/walkthrough-snapshot.json', JSON.stringify({
    today: TODAY, stages: STAGE_LABELS, services: SERVICE_LABELS, orders, queue,
    before, held, resumed, history: store.history(reference)
  }, null, 2));
} finally { store.close(); }
