// Arranque en desarrollo: Vite (interfaz) + Electron.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { execSync } from 'node:child_process';
const server = await createServer({ configFile: 'vite.config.ts' });
await server.listen(5173);
execSync('node scripts/build-main.mjs', { stdio: 'inherit' });
const electron = (await import('electron')).default;
const p = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5173' } });
p.on('close', () => { server.close(); process.exit(0); });
