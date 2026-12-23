import { boot } from './app';
import type { Tier } from './core/quality';

const q = new URLSearchParams(location.search);
const dev = q.has('dev');
boot({ tier: (q.get('q') as Tier) || undefined, tex: q.get('tex') ? +q.get('tex')! : undefined, keep: dev })
  .then(async (a) => {
    if (dev) (await import('../dev/api')).install(a);
    else a.g.start();
  })
  .catch((e) => console.error('BOOT', e?.stack ?? e));
