import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(ROOT, 'dist');
const mv3Dir = path.join(distDir, 'mv3');
const thDir = path.join(distDir, 'tavern-helper');
const stDir = path.join(distDir, 'st-extension');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(mv3Dir, { recursive: true });
fs.mkdirSync(thDir, { recursive: true });
fs.mkdirSync(stDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const REPO_SLUG = process.env.GITHUB_REPOSITORY || 'jiozhaoyue/Tavern-CORS-Bridge';
const RELEASE_CHANNEL = (process.env.TCB_RELEASE_CHANNEL || (String(pkg.version).includes('-') ? 'pre' : 'stable')).toLowerCase() === 'pre' ? 'pre' : 'stable';
const STABLE_USERSCRIPT_URL = RELEASE_CHANNEL === 'pre'
  ? `https://github.com/${REPO_SLUG}/releases/download/pre/Tavern-CORS-Bridge.user.js`
  : `https://github.com/${REPO_SLUG}/releases/latest/download/Tavern-CORS-Bridge.user.js`;

const userscriptBanner = `// ==UserScript==
// @name         Tavern-CORS-Bridge
// @namespace    https://github.com/jiozhaoyue/Tavern-CORS-Bridge
// @version      ${pkg.version}
// @description  Shell-agnostic GM_xmlhttpRequest CORS & host capability bridge exposing neutral window.__HOST_BRIDGE__ (4-in-1: MV3 / Userscript / TavernHelper / ST Extension).
// @license      AGPL-3.0-only
// @match        *://*/*
// @match        file://*/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      *
// @downloadURL  ${STABLE_USERSCRIPT_URL}
// @updateURL    ${STABLE_USERSCRIPT_URL}
// @run-at       document-start
// ==/UserScript==`;

await Promise.all([
  // 1. Userscript
  esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'userscript-entry.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    banner: { js: userscriptBanner },
    outfile: path.join(distDir, 'Tavern-CORS-Bridge.user.js'),
  }),
  // 2. MV3 Extension (Chrome / Edge / Firefox)
  esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'mv3-background.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    outfile: path.join(mv3Dir, 'background.js'),
  }),
  esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'mv3-content.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    outfile: path.join(mv3Dir, 'content.js'),
  }),
  esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'mv3-page-proxy.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    outfile: path.join(mv3Dir, 'page-proxy.js'),
  }),
  // 3. TavernHelper Script
  esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'tavern-helper-entry.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    banner: {
      js: `/* Tavern-CORS-Bridge TavernHelper Bundle v${pkg.version} | AGPL-3.0-only */`,
    },
    outfile: path.join(thDir, 'index.js'),
  }),
  // 4. Native SillyTavern / Luker UI Extension
  esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'st-extension-entry.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    banner: {
      js: `/* Tavern-CORS-Bridge ST Extension v${pkg.version} | AGPL-3.0-only */`,
    },
    outfile: path.join(stDir, 'index.js'),
  }),
]);

// Copy & sync MV3 manifest version
const mv3Manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'));
mv3Manifest.version = pkg.version.split('-')[0];
fs.writeFileSync(path.join(mv3Dir, 'manifest.json'), `${JSON.stringify(mv3Manifest, null, 2)}\n`, 'utf8');

// Emit ST Extension manifest.json & dark-theme style.css
fs.writeFileSync(
  path.join(stDir, 'manifest.json'),
  `${JSON.stringify({
    display_name: 'Tavern-CORS-Bridge',
    loading_order: 10,
    requires: [],
    optional: [],
    js: 'index.js',
    css: 'style.css',
    author: 'jiozhaoyue',
    version: pkg.version,
    homePage: 'https://github.com/jiozhaoyue/Tavern-CORS-Bridge',
  }, null, 2)}\n`,
  'utf8',
);

fs.writeFileSync(
  path.join(stDir, 'style.css'),
  `.tcb-ext-card { background: #16181f; color: #e5e7eb; border: 1px solid #2b3040; border-radius: 8px; padding: 10px; margin: 8px 0; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.tcb-ext-header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.tcb-ext-badge { font-size: 11px; padding: 2px 6px; border-radius: 999px; background: #262b38; color: #f87171; }
.tcb-ext-badge[data-cors="true"] { color: #4ade80; }
.tcb-ext-caps { font-size: 11px; color: #cbd5e1; }
.tcb-ext-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.tcb-ext-row input { flex: 1 1 160px; min-width: 0; }
.tcb-ext-status { font-size: 11px; color: #93c5fd; }
`,
  'utf8',
);

console.log('[build] Tavern-CORS-Bridge 4-in-1 build succeeded:');
console.log('  1. Userscript:        ', path.relative(ROOT, path.join(distDir, 'Tavern-CORS-Bridge.user.js')));
console.log('  2. MV3 Extension:     ', path.relative(ROOT, mv3Dir));
console.log('  3. TavernHelper:      ', path.relative(ROOT, path.join(thDir, 'index.js')));
console.log('  4. ST/Luker Extension:', path.relative(ROOT, stDir));
