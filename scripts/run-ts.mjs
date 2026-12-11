// Ejecuta un script TypeScript empaquetándolo con esbuild (sin dependencias extra).
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const entry = process.argv[2];
const out = path.resolve('node_modules/.cache/run-ts', path.basename(entry).replace(/\.ts$/, '.mjs'));
fs.mkdirSync(path.dirname(out), { recursive: true });
await build({ entryPoints: [entry], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', packages: 'external', logLevel: 'warning' });
process.argv.splice(2, 1);
await import(pathToFileURL(out).href);
