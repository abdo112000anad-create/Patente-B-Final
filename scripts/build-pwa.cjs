'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const esbuild = require('esbuild');
const {makeSecurityHeaders} = require('./security.cjs');
const {toLegacyLessons} = require('./lesson-schema.cjs');
const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
const dist = path.join(root, 'dist');
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const canonicalLessonsPath = path.join(root, 'data/lessons-v2.json');
const canonicalLessons = JSON.parse(fs.readFileSync(canonicalLessonsPath, 'utf8'));
const legacyLessons = toLegacyLessons(canonicalLessons);
const guard = fs.readFileSync(path.join(root, 'src/boot-guard.js'), 'utf8');
if (/<\/script/i.test(guard)) throw new Error('Unsafe script closing tag in startup guard.');
const indexPath = path.join(root, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
if (!/<script id="bootGuard">[\s\S]*?<\/script>/.test(index)) throw new Error('Missing bootGuard placeholder.');
index = index.replace(/<script id="bootGuard">[\s\S]*?<\/script>/, `<script id="bootGuard">\n${guard}</script>`);
const version = Number(index.match(/data-app-version="(\d+)"/)?.[1]);
if (!Number.isSafeInteger(version) || version < 1) throw new Error('Missing or invalid data-app-version.');
const versionedAssetRef = (pattern, replacement, label) => {
  if (!pattern.test(index)) throw new Error(`Missing ${label} reference in index.html.`);
  index = index.replace(pattern, replacement);
};
versionedAssetRef(/href="\/manifest\.webmanifest(?:\?v=[^"]*)?"/, `href="/manifest.webmanifest?v=${version}"`, 'manifest');
versionedAssetRef(/src="\/runtime-config\.js(?:\?v=[^"]*)?"/, `src="/runtime-config.js?v=${version}"`, 'runtime configuration');
versionedAssetRef(/src="\/app\.bundle\.js(?:\?v=[^"]*)?"/, `src="/app.bundle.js?v=${version}"`, 'app bundle');
esbuild.buildSync({
  entryPoints: [path.join(root, 'src/app.js')],
  outfile: path.join(publicDir, 'app.bundle.js'),
  bundle: true, format: 'iife', platform: 'browser', target: ['chrome80'],
  charset: 'utf8', legalComments: 'none', sourcemap: false
});
const bundlePath = path.join(publicDir, 'app.bundle.js');
fs.writeFileSync(bundlePath, fs.readFileSync(bundlePath, 'utf8').replace(/^[\t ]+$/gm, ''));
const headers = makeSecurityHeaders(index);
const metaCsp = headers['content-security-policy'].replace(/; frame-ancestors 'none'/, '');
index = index.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${metaCsp}">`);
const headerText = '/*\n' + Object.entries(headers).map(([k,v]) => `  ${k}: ${v}`).join('\n') + '\n  cache-control: no-cache\n\n' +
  '/manifest.webmanifest\n  content-type: application/manifest+json; charset=utf-8\n\n' +
  '/app.bundle.js\n  content-type: text/javascript; charset=utf-8\n\n' +
  '/delete-account.html\n  content-type: text/html; charset=utf-8\n\n' +
  '/sw.js\n  content-type: text/javascript; charset=utf-8\n  service-worker-allowed: /\n';
fs.writeFileSync(path.join(publicDir, '_headers'), headerText);
const swPath = path.join(publicDir, 'sw.js');
const swSource = fs.readFileSync(swPath, 'utf8');
const cacheNamePattern = /^const CACHE_NAME = 'patente-ar-v\d+([^']*)';/m;
if (!cacheNamePattern.test(swSource)) throw new Error('Missing versioned Service Worker cache name.');
fs.writeFileSync(swPath, swSource.replace(cacheNamePattern, (_, suffix) => `const CACHE_NAME = 'patente-ar-v${version}${suffix}';`));
const release = {version, entry: `/app.bundle.js?v=${version}`, bundleSha256: sha256(path.join(publicDir, 'app.bundle.js')), lessonsSha256: sha256(canonicalLessonsPath), lessonSupportSha256: sha256(path.join(root, 'data/lesson-support.json')), questionBankSha256: sha256(path.join(root, 'data/questions.json')), dictionarySha256: sha256(path.join(root, 'data/italian_arabic_dictionary_lookup.json'))};
release.localLegalDatabaseSha256 = sha256(path.join(publicDir, 'assets/local_legal_database.json'));
fs.writeFileSync(path.join(publicDir, 'release.json'), JSON.stringify(release, null, 2) + '\n');
fs.copyFileSync(path.join(root, 'delete-account.html'), path.join(publicDir, 'delete-account.html'));
fs.rmSync(dist, {recursive: true, force: true});
fs.mkdirSync(dist);
fs.cpSync(publicDir, dist, {recursive: true});
fs.writeFileSync(path.join(dist, 'index.html'), index);
fs.mkdirSync(path.join(dist, 'src'));
for (const name of fs.readdirSync(path.join(root, 'src'))) {
  if (/\.(?:css|js|mjs)$/.test(name)) fs.copyFileSync(path.join(root, 'src', name), path.join(dist, 'src', name));
}
fs.mkdirSync(path.join(dist, 'data'));
for (const name of ['questions.json', 'lessons-v2.json', 'lesson-support.json', 'topic-labels.json', 'similar-groups.json', 'italian_arabic_dictionary_lookup.json']) fs.copyFileSync(path.join(root, 'data', name), path.join(dist, 'data', name));
fs.writeFileSync(path.join(dist, 'data', 'lessons.json'), JSON.stringify(legacyLessons, null, 2) + '\n');
console.log(`Built PWA v${version} in ${dist}`);
console.log(`Bundle SHA-256: ${release.bundleSha256}`);
