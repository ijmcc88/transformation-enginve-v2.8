import { mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');
if (existsSync(dist)) rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const file of ['index.html', 'app.js', 'engine.mjs', 'styles.css', 'manifest.webmanifest', 'icon.svg', 'sw.js']) {
  copyFileSync(join(root, file), join(dist, file));
}
console.log('Transformation Engine v2.8 static build complete: dist/');
