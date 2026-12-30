import { describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { openStore } from './database';
import { createApp } from './app';

describe('HTTP API', () => {
  it('enforces transitions and limits customer lookup fields', async () => {
    const store = await openStore();
    store.seed([{
      reference: 'PT-123', email: 'test@example.com', service: 'APOSTILLE',
      receivedAt: '2027-01-08', stage: 'RECEIVED', stageSince: '2027-01-08'
    }]);
    const server = createApp(store).listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const post = (path: string, body: unknown) => fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    try {
      const invalid = await post('/api/orders/PT-123/actions', { action: 'set-stage', stage: 'DELIVERED', actor: 'Ops' });
      expect(invalid.status).toBe(400);
      const missingOrder = await post('/api/orders/PT-404/actions', { action: 'advance', actor: 'Ops' });
      expect(missingOrder.status).toBe(404);
      const missingReason = await post('/api/orders/PT-123/actions', { action: 'hold', actor: 'Ops' });
      expect(missingReason.status).toBe(400);
      const held = await post('/api/orders/PT-123/actions', { action: 'hold', actor: 'Ops', reason: 'Internal note' });
      expect(held.status).toBe(200);
      const lookup = await post('/api/track', { reference: 'pt-123', email: 'TEST@example.com' });
      expect(await lookup.json()).toEqual({ reference: 'PT-123', service: 'Apostille', stage: 'ON_HOLD', dueDate: '2027-01-19' });
      const missing = await post('/api/track', { reference: 'PT-123', email: 'wrong@example.com' });
      expect(missing.status).toBe(404);
      const resumed = await post('/api/orders/PT-123/actions', { action: 'resume', actor: 'Ops' });
      expect((await resumed.json()).stage).toBe('RECEIVED');
      expect(store.history('PT-123')).toHaveLength(2);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      store.close();
    }
  });
});
