import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SRC = path.join(ROOT, 'src');

const DIST_BUDGETS = {
  'Tavern-CORS-Bridge.user.js': 12 * 1024,
  'tavern-helper/index.js': 12 * 1024,
  'st-extension/index.js': 18 * 1024,
  'mv3/page-proxy.js': 10 * 1024,
  'mv3/background.js': 6 * 1024,
  'mv3/content.js': 4 * 1024,
};

const MAX_SRC_FILE_BYTES = 12 * 1024;

const FORBIDDEN_PATTERNS = [
  { name: 'cross-repo symbol/name coupling', re: /\b(?:PureLuker|PureTavern|AIStudioBridge|ST-pack-transfer|ST-Vertex-PayGo|__PURELUKER|__ASB)\b/ },
  { name: 'legacy placeholder domain', re: /https?:\/\/(?:bridge|asb)\.local\b/i },
  { name: 'duplicate legacy cors capability key', re: /\bcors\s*:\s*(?:true|false|Boolean\()/ },
];

const failures = [];

for (const [rel, maxBytes] of Object.entries(DIST_BUDGETS)) {
  const full = path.join(DIST, rel);
  if (!fs.existsSync(full)) {
    failures.push(`Missing build artifact: dist/${rel}`);
    continue;
  }
  const size = fs.statSync(full).size;
  console.log(`[gate] dist/${rel}: ${(size / 1024).toFixed(1)} KB / ${(maxBytes / 1024).toFixed(0)} KB`);
  if (size > maxBytes) {
    failures.push(`dist/${rel} exceeds budget (${size} > ${maxBytes})`);
  }
}

for (const entry of fs.readdirSync(SRC)) {
  if (!entry.endsWith('.ts')) continue;
  const full = path.join(SRC, entry);
  const size = fs.statSync(full).size;
  if (size > MAX_SRC_FILE_BYTES) {
    failures.push(`src/${entry} exceeds thin-bridge limit (${size} > ${MAX_SRC_FILE_BYTES})`);
  }
  const content = fs.readFileSync(full, 'utf8');
  for (const pat of FORBIDDEN_PATTERNS) {
    if (pat.re.test(content)) {
      failures.push(`Forbidden pattern (${pat.name}) detected in src/${entry}`);
    }
  }
}

if (failures.length > 0) {
  console.error('[gate] FAILED:\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('[gate] PASSED: Tavern-CORS-Bridge budgets, zero cross-repo coupling, and canonical contract verified.');
