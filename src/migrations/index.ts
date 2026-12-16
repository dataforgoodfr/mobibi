import * as migration_20260911_125424 from './20260911_125424';
import * as migration_20261213_162906_add_jobs_queue from './20261213_162906_add_jobs_queue';

export const migrations = [
  {
    up: migration_20260911_125424.up,
    down: migration_20260911_125424.down,
    name: '20260911_125424',
  },
  {
    up: migration_20261213_162906_add_jobs_queue.up,
    down: migration_20261213_162906_add_jobs_queue.down,
    name: '20261213_162906_add_jobs_queue'
  },
];
