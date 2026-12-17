import * as migration_20260911_125424 from './20260911_125424';
import * as migration_20261206_121545_add_target_area from './20261206_121545_add_target_area';

export const migrations = [
  {
    up: migration_20260911_125424.up,
    down: migration_20260911_125424.down,
    name: '20260911_125424',
  },
  {
    up: migration_20261206_121545_add_target_area.up,
    down: migration_20261206_121545_add_target_area.down,
    name: '20261206_121545_add_target_area'
  },
];
