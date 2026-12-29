import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const addonDir = path.join(repoRoot, 'anki-addon');
const outDir = path.join(repoRoot, 'public', 'anki-addon');
const outAddon = path.join(outDir, 'philia-tracker.ankiaddon');
const outManifest = path.join(outDir, 'latest.json');
const outAltManifestDir = path.join(repoRoot, 'public', 'downloads', 'anki-addon');
const outAltManifest = path.join(outAltManifestDir, 'version.json');

const DOWNLOAD_URL = 'https://philiatracker.my.id/anki-addon/philia-tracker.ankiaddon';
const EXCLUDED_NAMES = new Set(['meta.json', '.DS_Store', 'Thumbs.db', '__pycache__', 'user_files']);

function readPublicAnonKey() {
  const fromEnv = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (fromEnv) return fromEnv;

  const envLocalPath = path.join(repoRoot, '.env.local');
  if (fs.existsSync(envLocalPath)) {
    const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^VITE_SUPABASE_ANON_KEY=(.+)$/);
      if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  }

  const supabaseTsPath = path.join(repoRoot, 'src', 'lib', 'supabase.ts');
  if (fs.existsSync(supabaseTsPath)) {
    const src = fs.readFileSync(supabaseTsPath, 'utf8');
    const m = src.match(/DEFAULT_SUPABASE_ANON_KEY\s*=\s*['"]([^'"]+)['"]/);
    if (m) return m[1].trim();
  }
  return '';
}

function collectFiles(dir, baseDir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const results = [];
  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) continue;
    if (entry.name.endsWith('.pyc') || entry.name.endsWith('.pyo')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      results.push({ full, rel });
    }
  }
  return results;
}

async function main() {
  const manifestPath = path.join(addonDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing manifest: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const version = String(manifest.human_version || manifest.version || '1.0.0').trim();
  const changelog = String(manifest.changelog || 'Pembaruan Philia Tracker Anki Add-on.').trim();
  const anonKey = readPublicAnonKey();

  const zip = new JSZip();
  const files = collectFiles(addonDir, addonDir);
  for (const { full, rel } of files) {
    if (rel === 'sync.py' && anonKey) {
      const src = fs.readFileSync(full, 'utf8');
      const injected = src.replace('__PHILIA_PUBLIC_ANON_KEY__', anonKey);
      zip.file(rel, injected);
    } else {
      zip.file(rel, fs.readFileSync(full));
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  fs.writeFileSync(outAddon, zipBuffer);

  const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex').toLowerCase();
  const latest = {
    version,
    sha256,
    download_url: DOWNLOAD_URL,
    changelog,
    updated_at: new Date().toISOString(),
  };
  fs.writeFileSync(outManifest, `${JSON.stringify(latest, null, 2)}\n`, 'utf8');
  fs.mkdirSync(outAltManifestDir, { recursive: true });
  fs.writeFileSync(outAltManifest, `${JSON.stringify(latest, null, 2)}\n`, 'utf8');

  console.log(
    `[build-anki-addon] v${version} | ${files.length} files | ${zipBuffer.length} bytes | sha256=${sha256}`
  );
  if (!anonKey) {
    console.warn(
      '[build-anki-addon] Warning: VITE_SUPABASE_ANON_KEY not set; add-on will require manual api_key in config.'
    );
  }
}

main().catch((err) => {
  console.error('[build-anki-addon] Failed:', err);
  process.exit(1);
});
