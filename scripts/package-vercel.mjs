import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';

const output = '.vercel/output';
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
copyFileSync('vercel-output-config.json', `${output}/config.json`);
cpSync('out', `${output}/static`, { recursive: true });
