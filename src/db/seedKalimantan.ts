import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedIndonesiaRegions } from './seedIndonesia.ts';

// Backward-compatible alias that delegates to the full 38-province Indonesia seed
export async function seedKalimantanRegions() {
  return seedIndonesiaRegions();
}

export { seedIndonesiaRegions };

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedIndonesiaRegions()
    .then((summary) => {
      console.log('Seed Indonesia regions completed:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed Indonesia regions failed:', err);
      process.exit(1);
    });
}
