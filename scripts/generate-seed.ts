/**
 * Genera resources/catalog-seed.json ejecutando el MISMO motor de sincronización que usa la
 * aplicación contra las fuentes públicas reales. Así el catálogo inicial no contiene datos
 * inventados: todo procede de las fuentes y conserva su referencia.
 */
import fs from 'node:fs';
import { openDb } from '../src/core/db';
import { ensureSources, runSync, listStaging, acceptStaged } from '../src/core/sync/engine';
import { exportCatalog } from '../src/core/catalog/catalogFile';

const db = openDb(':memory:');
ensureSources(db);
const summary = await runSync(db, {
  trigger: 'seed-generation',
  fetch: (url, init) => fetch(url, init as any) as any,
  delayMs: 300,
  progress: (m) => process.stdout.write(m + '\n'),
});
console.log(JSON.stringify({ status: summary.status, staged: summary.staged, sources: summary.sources.map((s) => ({ key: s.key, status: s.status, error: s.error, counts: s.counts, failures: s.failures.length, notes: s.notes })) }, null, 2));
if (summary.status === 'failed' || summary.status === 'offline') process.exit(1);
const ids = listStaging(db).map((s) => s.id);
const r = acceptStaged(db, ids);
console.log('Aplicados', r);
const cat = exportCatalog(db);
cat.source = { key: 'seed', name: 'Catálogo inicial (Beyblade Wiki + Takara Tomy)', license: 'Datos de Beyblade Wiki (CC BY-SA 3.0) y listado oficial de Takara Tomy', description: 'Generado con scripts/generate-seed.ts' };
fs.writeFileSync('resources/catalog-seed.json', JSON.stringify(cat));
fs.writeFileSync('resources/seed-report.json', JSON.stringify(summary, null, 2));
console.log(`Semilla: ${cat.parts!.length} piezas, ${cat.beyblades!.length} Beyblades, ${cat.products!.length} productos`);
