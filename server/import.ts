import { resolve } from 'node:path';
import { openStore, loadSeed } from './database';
const store = await openStore(resolve(process.env.PAPERTRAIL_DB || 'data/papertrail.sqlite'));
try {
  const report = loadSeed(store, resolve(process.argv[2] || 'data/orders.json'));
  console.log(JSON.stringify(report, null, 2));
} finally { store.close(); }
