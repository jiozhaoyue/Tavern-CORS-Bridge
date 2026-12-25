import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(ROOT, 'dist');
const thDir = path.join(distDir, 'tavern-helper');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(thDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const userscriptBanner = `// ==UserScript==
// @name         Tavern-CORS-Bridge
// @namespace    https://github.com/jiozhaoyue/Tavern-CORS-Bridge
// @version      ${pkg.version}
// @description  Privileged GM_xmlhttpRequest CORS bridge exposing window.__TAVERN_CORS_BRIDGE__ for SillyTavern, Luker, PureLuker, PureTavern, and ST-pack-transfer.
// @license      AGPL-3.0-only
// @match        *://*/*
// @match        file://*/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      *
// @run-at       document-start
// ==/UserScript==`;

await esbuild.build({
  entryPoints: [path.join(ROOT, 'src', 'userscript-entry.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  banner: { js: userscriptBanner },
  outfile: path.join(distDir, 'Tavern-CORS-Bridge.user.js'),
});

await esbuild.build({
  entryPoints: [path.join(ROOT, 'src', 'tavern-helper-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  banner: {
    js: `/* Tavern-CORS-Bridge TavernHelper Bundle v${pkg.version} | AGPL-3.0-only */`,
  },
  outfile: path.join(thDir, 'index.js'),
});

console.log('[build] Emitted:', path.relative(ROOT, path.join(distDir, 'Tavern-CORS-Bridge.user.js')));
console.log('[build] Emitted:', path.relative(ROOT, path.join(distDir, 'tavern-helper', 'index.js')));
