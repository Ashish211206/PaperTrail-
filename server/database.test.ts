import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, parseOrder } from './database';
const sample = {
  reference: ' pt-123 ', email: ' Person@Example.com ', service: 'fingerprint',
  receivedAt: '2027-01-08', stage: 'Documents checked', stageSince: '2027-01-11'
};
describe('SQLite order store', () => {
  it('normalizes valid imports and rejects incomplete held orders', () => {
    expect(parseOrder(sample)).toMatchObject({ reference: 'PT-123', email: 'person@example.com', stage: 'DOCUMENTS_CHECKED' });
    expect(() => parseOrder({ ...sample, stage: 'ON_HOLD' })).toThrow();
    expect(() => parseOrder({ ...sample, receivedAt: '2027-02-31' })).toThrow();
  });
  it('skips bad rows, records changes and persists them across reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'papertrail-test-'));
    const file = join(dir, 'test.sqlite');
    try {
      const store = await openStore(file);
      expect(store.seed([sample, sample, {}])).toMatchObject({ inserted: 1, skipped: ['Row 2: Duplicate reference.', 'Row 3: Invalid reference.'] });
      expect(() => store.change('PT-123', 'advance', '')).toThrow();
      expect(store.history('PT-123')).toHaveLength(0);
      store.change('PT-123', 'hold', ' Asha ', 'Scan unreadable');
      store.change('PT-123', 'resume', 'Asha');
      expect(() => store.change('PT-123', 'resume', 'Asha')).toThrow();
      store.close();
      const reopened = await openStore(file);
      expect(reopened.get('PT-123')?.stage).toBe('DOCUMENTS_CHECKED');
      expect(reopened.history('PT-123')).toHaveLength(2);
      expect(reopened.history('PT-123')[0].actor).toBe('Asha');
      reopened.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
