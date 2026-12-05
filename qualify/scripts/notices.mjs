import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modulesRoot = join(packageRoot, 'node_modules');
const lock = JSON.parse(readFileSync(join(packageRoot, 'package-lock.json'), 'utf8'));
assert.equal(lock.lockfileVersion, 3);
const sections = [
  'RESTORE qualification fixture — third-party runtime notices',
  '',
  'This file contains license and notice files shipped by production dependencies and installed Workbox packages.',
  'Workbox service-worker code is included in the browser build despite its build-time dependency classification.',
  'Development-only tooling is recorded separately in build-info.json.',
  '',
];
let count = 0;
for (const [packagePath, entry] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b))) {
  if (!packagePath || (entry.dev && !/(?:^|\/)node_modules\/workbox-[^/]+$/.test(packagePath))) continue;
  assert.ok(packagePath.startsWith('node_modules/') && !packagePath.includes('..') && !entry.link, 'unsupported package path');
  const installedPath = resolve(packageRoot, packagePath);
  const localPath = relative(modulesRoot, installedPath);
  assert.ok(localPath && !localPath.startsWith('..') && !isAbsolute(localPath), 'package is outside node_modules');
  if (!existsSync(installedPath) && entry.optional) continue;
  assert.ok(lstatSync(installedPath).isDirectory(), 'runtime package must be installed: ' + packagePath);
  const pkg = JSON.parse(readFileSync(join(installedPath, 'package.json'), 'utf8'));
  assert.equal(pkg.version, entry.version, 'installed runtime version differs from lock: ' + packagePath);
  const licenseFiles = readdirSync(installedPath).filter(name =>
    /^(licen[cs]e|copying|notice)(?:[._-].*)?$/i.test(name) &&
    lstatSync(join(installedPath, name)).isFile()
  ).sort();
  assert.ok(licenseFiles.some(name => /^(licen[cs]e|copying)/i.test(name)), 'runtime license file missing: ' + pkg.name);
  sections.push('='.repeat(72), pkg.name + ' ' + pkg.version, 'License: ' + String(pkg.license || 'see license text'), 'Package: ' + entry.resolved, '');
  for (const name of licenseFiles) {
    const text = readFileSync(join(installedPath, name), 'utf8').trimEnd();
    assert.ok(text.length > 0 && text.length <= 200000, 'unexpected license text size: ' + pkg.name + '/' + name);
    sections.push('--- ' + name + ' ---', text, '');
  }
  count += 1;
}
assert.ok(count > 0, 'no runtime dependencies found');
const publicDirectory = join(packageRoot, 'public');
mkdirSync(publicDirectory, { recursive: true });
writeFileSync(join(publicDirectory, 'THIRD_PARTY_NOTICES.txt'), sections.join('\n') + '\n');
console.log('Runtime notices collected for ' + count + ' installed runtime/Workbox packages.');
