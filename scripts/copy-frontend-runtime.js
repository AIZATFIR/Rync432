import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'public');
const destination = path.join(root, 'dist');
mkdirSync(destination, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  if (entry.name === 'index.html') continue;
  const from = path.join(source, entry.name);
  const to = path.join(destination, entry.name);
  if (entry.isDirectory()) cpSync(from, to, { recursive: true, force: true });
  else cpSync(from, to, { force: true });
}
if (!existsSync(path.join(destination, 'legacy-app.html'))) throw new Error('Legacy player runtime markup missing from build output.');
console.log('Copied the existing audio/room runtime and static assets into dist/.');
