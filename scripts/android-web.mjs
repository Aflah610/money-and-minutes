// The Android app opens straight into the app, not the sales page.
// Copies dist/app/index.html to android-web/index.html with the shared files beside it.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';

rmSync('android-web', { recursive: true, force: true });
mkdirSync('android-web');
cpSync('dist/app/index.html', 'android-web/index.html');
for (const item of ['icons', 'assets', 'manifest.webmanifest']) {
  if (existsSync(`dist/${item}`)) cpSync(`dist/${item}`, `android-web/${item}`, { recursive: true });
}
console.log('android-web ready');
