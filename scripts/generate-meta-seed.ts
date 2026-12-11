/** Genera resources/meta-seed.json con datos competitivos reales (mismo código que la app). */
import fs from 'node:fs';
import { fetchMeta } from '../src/core/competitive/beywatch';

const res = await fetchMeta({ fetch: (u, i) => fetch(u, i as any) as any, delayMs: 800, progress: (m) => console.log(m) }, { tournamentPages: 3 });
fs.writeFileSync('resources/meta-seed.json', JSON.stringify({ generatedAt: new Date().toISOString(), ...res }));
console.log(`Periodos: ${res.periods.map((p) => `${p.period}=${p.combos.length} combos/${p.blades.length} blades`).join(', ')} · torneos: ${res.tournaments.length} · fallos: ${res.failures.length}`);
