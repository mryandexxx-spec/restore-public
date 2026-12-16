// Codex assembles the site; the Pages job only verifies and delivers these bytes.
// Technical PASS is evidence, never authority to merge or publish.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hashFile, inventory, inventoryDigest } from './ci-evidence.mjs';

export const repository = 'mryandexxx-spec/restore-public';
export const releasePath = '.github/pages-release.json';
export const manifestPath = 'pages-manifest.json';
export const labVendors = Object.freeze(['babylon.js', 'playcanvas.js', 'phaser.js', 'babylonjs-LICENSE.txt', 'playcanvas-LICENSE.txt', 'phaser-LICENSE.txt']);
const sha = value => assert.match(value ?? '', /^[a-f0-9]{40}$/, 'Expected an immutable Git SHA');
const digest = value => assert.match(value ?? '', /^[a-f0-9]{64}$/, 'Expected a SHA-256 digest');
const json = value => JSON.stringify(value, null, 2) + '\n';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
const inside = (parent, child) => { const rel = relative(parent, child); return !rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('../')); };
const exactKeys = (value, keys) => assert.deepEqual(Object.keys(value).sort(), [...keys].sort(), 'Unexpected metadata fields');
const rootIndex = '<!doctype html>\n<html lang="ru">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RESTORE</title></head>\n<body><main><h1>RESTORE</h1><ul>\n<li><a href="game/">Играть в RESTORE</a></li>\n<li><a href="qualify/">Phaser PWA qualification fixture</a></li>\n<li><a href="lab/">Experimental lab</a></li>\n</ul></main></body>\n</html>\n';

function directory(path) {
  const stat = lstatSync(path);
  assert.ok(stat.isDirectory() && !stat.isSymbolicLink(), 'Expected a plain directory: ' + path);
}
function plainFile(path) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1, 'Expected a regular file with no links: ' + path);
}
export function publicPath(path) {
  assert.ok(typeof path === 'string' && path.length > 0 && !/[\x00-\x1f\x7f\\:%?#]/.test(path), 'Unsafe publication path');
  for (const part of path.split('/')) {
    assert.ok(part && !part.startsWith('.') && !/^(?:private|restore-private|evidence|reports|node_modules|__proto__|constructor|prototype)$/i.test(part), 'Forbidden publication path: ' + path);
  }
  return path;
}
function staticFile(path) {
  publicPath(path);
  // Vite copies these existing public asset notes into both checked dist trees.
  // Preserve their bytes without admitting arbitrary Markdown or internal docs.
  const publicActorsReadme = /^(?:(?:game|qualify)\/)?actors\/README\.md$/.test(path);
  assert.ok(publicActorsReadme || /\.(?:html|css|m?js|json|webmanifest|png|jpe?g|webp|avif|gif|svg|ico|txt|ogg|mp3|wav|woff2?|ttf|bin)$/i.test(extname(path)), 'Not an allowed static file: ' + path);
}
export function publicInventory(root) {
  directory(root);
  const files = {};
  function walk(rel) {
    const path = join(root, rel), stat = lstatSync(path);
    if (rel) publicPath(rel);
    assert.ok(!stat.isSymbolicLink(), 'Publication symlink: ' + path);
    if (stat.isDirectory()) {
      const entries = readdirSync(path).sort();
      assert.ok(entries.length > 0, 'Empty/unexpected publication directory: ' + path);
      for (const name of entries) walk(rel ? rel + '/' + name : name);
    } else {
      staticFile(rel); plainFile(path); files[rel] = hashFile(path);
    }
  }
  walk('');
  return Object.fromEntries(Object.keys(files).sort().map(path => [path, files[path]]));
}
function assertClean(root) {
  directory(root);
  assert.equal(realpathSync(root), git(root, 'rev-parse', '--show-toplevel'), 'Use the exact repository root');
  assert.equal(git(root, 'status', '--porcelain', '--untracked-files=all'), '', 'Publication requires a clean exact checkout');
}
function assertProvenance(root, kind, identity) {
  const info = read(join(root, 'build-info.json'));
  assert.equal(info.schema, 1); assert.equal(info.repository, repository);
  for (const key of ['sourceSha', 'sourceTree']) assert.equal(info[key], identity[key], 'Stale ' + kind + ' ' + key);
  assert.equal(info.buildMode, kind === 'game' ? 'demo' : 'qualification');
  assert.equal(info.reportsTestResults, false);
  assert.equal(info.pwaBuildId, identity.sourceSha);
  assert.equal(info.pwaTestRevision, null, 'A candidate SW build must never be published');
  assert.equal(info[kind === 'game' ? 'appPath' : 'fixturePath'], '/restore-public/' + kind + '/');
  const worker = readFileSync(join(root, 'build-info-sw.js'), 'utf8');
  const assignment = 'self.' + (kind === 'game' ? 'RESTORE_GAME_BUILD_ID' : 'RESTORE_PWA_BUILD_ID') + '=' + JSON.stringify(identity.sourceSha) + ';';
  assert.ok(worker.startsWith(assignment) && !/:candidate-[ab]/.test(worker), 'Worker must belong to the regular source build');
  return info;
}
function assertManifest(manifest) {
  exactKeys(manifest, ['schema', 'kind', 'repository', 'sourceSha', 'sourceTree', 'reportSha256', 'preparationSha256', 'distDigest', 'files']);
  assert.equal(manifest.schema, 1); assert.equal(manifest.kind, 'restore-pages-package'); assert.equal(manifest.repository, repository);
  sha(manifest.sourceSha); sha(manifest.sourceTree); digest(manifest.reportSha256); digest(manifest.preparationSha256); digest(manifest.distDigest);
  assert.ok(manifest.files && !Array.isArray(manifest.files));
  const names = Object.keys(manifest.files);
  assert.ok(names.length > 0); assert.deepEqual(names, [...names].sort(), 'Manifest file paths must be sorted');
  for (const [path, entry] of Object.entries(manifest.files)) {
    staticFile(path); exactKeys(entry, ['bytes', 'sha256']);
    assert.ok(Number.isSafeInteger(entry.bytes) && entry.bytes >= 0); digest(entry.sha256);
    assert.ok(path === 'index.html' || /^(?:game|qualify|lab)\//.test(path), 'Unexpected public site root: ' + path);
  }
}
function assertPointer(pointer) {
  exactKeys(pointer, ['schema', 'kind', 'repository', 'artifactCommit', 'sourceSha', 'sourceTree', 'publishedFromMainSha', 'manifestSha256']);
  assert.equal(pointer.schema, 1); assert.equal(pointer.kind, 'restore-pages-release'); assert.equal(pointer.repository, repository);
  for (const key of ['artifactCommit', 'sourceSha', 'sourceTree', 'publishedFromMainSha']) sha(pointer[key]);
  digest(pointer.manifestSha256);
  return pointer;
}
function canonical(file) {
  plainFile(file);
  const text = readFileSync(file, 'utf8'), value = JSON.parse(text);
  assert.equal(text, json(value), 'Metadata must be canonical JSON: ' + file);
  return value;
}
function copyFiles(source, target, files) {
  for (const path of Object.keys(files)) {
    const output = join(target, path);
    mkdirSync(dirname(output), { recursive: true }); plainFile(join(source, path));
    copyFileSync(join(source, path), output); chmodSync(output, 0o644);
    assert.deepEqual(hashFile(output), files[path], 'File changed during publication assembly: ' + path);
  }
}

function prepareHistorical(root, identity, evidence) {
  assert.ok(!existsSync(evidence), 'Use a new historical preparation evidence directory');
  directory(dirname(evidence)); assert.equal(realpathSync(dirname(evidence)), dirname(evidence), 'Evidence parent must not traverse symlinks');
  mkdirSync(evidence); mkdirSync(join(evidence, 'logs'));
  const receipt = { schema: 1, kind: 'restore-pages-preparation', status: 'BLOCKED', sourceSha: identity.sourceSha, sourceTree: identity.sourceTree, toolchain: null, commands: [], qualifyFiles: null, labVendorFiles: null };
  const receiptPath = join(evidence, 'result.json');
  try {
    assert.equal(process.versions.node, '24.23.0', 'Use the qualified preparation Node');
    const npm = execFileSync('npm', ['--version'], { cwd: root, encoding: 'utf8' }).trim();
    assert.equal(npm, '11.21.3', 'Use the qualified preparation npm');
    const pkg = read(join(root, 'package.json')), vendors = {};
    for (const [name, source, target] of [['babylonjs', 'babylon.js', 'babylon.js'], ['playcanvas', 'build/playcanvas.js', 'playcanvas.js'], ['phaser', 'dist/phaser.min.js', 'phaser.js']]) {
      const expected = pkg.devDependencies?.[name] ?? pkg.dependencies?.[name];
      assert.match(expected ?? '', /^[0-9]+\.[0-9]+\.[0-9]+$/, 'Vendor versions must be pinned: ' + name);
      const installed = join(root, 'node_modules', name);
      assert.equal(read(join(installed, 'package.json')).version, expected, 'Installed vendor differs: ' + name);
      const licenses = readdirSync(installed).filter(file => /^license/i.test(file) && lstatSync(join(installed, file)).isFile()).sort();
      assert.ok(licenses.length, 'Installed vendor has no shipped license: ' + name);
      vendors[name] = { version: expected, target, sourceFile: source, source: hashFile(join(installed, source)),
        licenses: Object.fromEntries(licenses.map(file => [file, hashFile(join(installed, file))])) };
    }
    receipt.toolchain = { node: process.versions.node, npm, vendors };
    // Preserve old generated outputs, but never let them satisfy this release.
    for (const path of ['qualify/dist', 'qualify/evidence', 'lab/vendor']) if (existsSync(join(root, path))) {
      directory(join(root, path)); const target = join(evidence, 'previous', path);
      mkdirSync(dirname(target), { recursive: true }); renameSync(join(root, path), target);
    }
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (/^(?:GITHUB_|GAME_|QUALIFY_|CODEX_CHECK_)/.test(key)) delete env[key];
    Object.assign(env, { QUALIFY_SOURCE_SHA: identity.sourceSha, QUALIFY_BASE_SHA: identity.baseSha, QUALIFY_BASE_TREE: identity.baseTree,
      QUALIFY_TEST_TARGET_SHA: identity.sourceSha, QUALIFY_BUILD_CONTEXT: 'codex-pages', QUALIFY_BUILD_MODE: 'qualification' });
    for (const [id, cwd, args, timeout] of [['qualify-build', 'qualify', ['run', 'build'], 180000], ['lab-vendor', '.', ['run', 'vendor'], 60000]]) {
      assertClean(root); assert.equal(git(root, 'rev-parse', 'HEAD'), identity.sourceSha, 'Source moved before preparation');
      const logPath = 'logs/' + id + '.log', fd = openSync(join(evidence, logPath), 'wx'); let child;
      try { child = spawnSync('npm', args, { cwd: join(root, cwd), env, stdio: ['ignore', fd, fd], timeout, killSignal: 'SIGKILL' }); }
      finally { closeSync(fd); }
      const status = child.error || child.status !== 0 || child.signal ? 'FAIL' : 'PASS';
      receipt.commands.push({ id, cwd, command: ['npm', ...args], status, exitCode: child.status, signal: child.signal,
        log: { path: logPath, ...hashFile(join(evidence, logPath)) }, error: child.error ? String(child.error.message) : null });
      assert.equal(status, 'PASS', 'Historical preparation failed: ' + id);
      assertClean(root); assert.equal(git(root, 'rev-parse', 'HEAD'), identity.sourceSha, 'Source moved during preparation');
      if (id === 'qualify-build') {
        receipt.qualifyFiles = publicInventory(join(root, 'qualify/dist'));
        assertProvenance(join(root, 'qualify/dist'), 'qualify', identity);
      } else {
        receipt.labVendorFiles = publicInventory(join(root, 'lab/vendor'));
        assert.deepEqual(Object.keys(receipt.labVendorFiles), [...labVendors].sort(), 'Vendor command produced unexpected files');
        for (const [name, vendor] of Object.entries(vendors)) {
          assert.deepEqual(receipt.labVendorFiles[vendor.target], vendor.source, 'Vendor output differs from its pinned installed source: ' + name);
          assert.ok(Object.values(vendor.licenses).some(license => JSON.stringify(license) === JSON.stringify(receipt.labVendorFiles[name + '-LICENSE.txt'])), 'Vendor license differs from the installed package: ' + name);
        }
      }
    }
    assert.deepEqual(publicInventory(join(root, 'qualify/dist')), receipt.qualifyFiles, 'Qualification output changed after its build');
    assert.deepEqual(publicInventory(join(root, 'lab/vendor')), receipt.labVendorFiles, 'Vendor output changed after preparation');
    receipt.status = 'PASS';
  } catch (error) {
    receipt.status = 'FAIL'; receipt.failure = String(error.stack || error); throw error;
  } finally { writeFileSync(receiptPath, json(receipt)); }
  return { ...receipt, receiptPath, sha256: hashFile(receiptPath).sha256 };
}

export async function preparePackage(root, reportPath, output, evidence) {
  root = resolve(root); reportPath = resolve(reportPath); output = resolve(output); evidence = resolve(evidence);
  assertClean(root);
  assert.ok(!inside(root, output) && !inside(root, evidence), 'Prepare the package and evidence outside the source checkout');
  assert.ok(!inside(output, evidence) && !inside(evidence, output), 'Keep preparation evidence separate from the public package');
  assert.ok(!existsSync(output), 'Use a new package directory');
  directory(dirname(output)); assert.equal(realpathSync(dirname(output)), dirname(output), 'Package parent must not traverse symlinks');
  plainFile(reportPath); const reportSha256 = hashFile(reportPath).sha256;
  // This checks the actual plan, commands, log hashes, current evidence and build.
  // Import only for Codex preparation; the deployment verifier does not load it.
  const { verifyResult } = await import('./codex-check.mjs');
  const report = verifyResult(root, reportPath);
  assert.ok(report.distDigest && report.buildInfo, 'Pages needs an executed build in the Codex PASS report');
  const identity = report.identity;
  assert.equal(identity.sourceSha, git(root, 'rev-parse', 'HEAD'));
  assert.equal(identity.sourceTree, git(root, 'rev-parse', 'HEAD^{tree}'));
  for (const route of ['game', 'qualify', 'lab']) directory(join(root, route));
  const gameFiles = publicInventory(join(root, 'game/dist'));
  assert.equal(inventoryDigest(inventory(join(root, 'game/dist'))), report.distDigest, 'Canonical game dist changed after its check');
  assert.deepEqual(assertProvenance(join(root, 'game/dist'), 'game', identity), report.buildInfo);
  const preparation = prepareHistorical(root, identity, evidence);
  const qualifyFiles = publicInventory(join(root, 'qualify/dist')), labFiles = publicInventory(join(root, 'lab'));
  assert.deepEqual(qualifyFiles, preparation.qualifyFiles, 'Qualification output differs from actual preparation');
  assert.deepEqual(publicInventory(join(root, 'lab/vendor')), preparation.labVendorFiles, 'Vendor output differs from actual preparation');
  const trackedLab = execFileSync('git', ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', 'lab/'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean).map(path => path.slice(4));
  const allowedLab = [...new Set([...trackedLab, ...labVendors.map(name => 'vendor/' + name)])].sort();
  assert.deepEqual(Object.keys(labFiles), allowedLab, 'Lab must contain only tracked public files and the six vendor files');
  for (const files of [gameFiles, qualifyFiles, labFiles]) assert.ok(!Object.hasOwn(files, 'build-sha.txt'), 'build-sha.txt is generated by the packager');
  mkdirSync(output); mkdirSync(join(output, 'site'));
  const site = join(output, 'site');
  for (const [route, source, files] of [['game', 'game/dist', gameFiles], ['qualify', 'qualify/dist', qualifyFiles], ['lab', 'lab', labFiles]]) {
    copyFiles(join(root, source), join(site, route), files);
    writeFileSync(join(site, route, 'build-sha.txt'), identity.sourceSha + '\n');
  }
  writeFileSync(join(site, 'index.html'), rootIndex);
  const files = publicInventory(site);
  const manifest = { schema: 1, kind: 'restore-pages-package', repository, sourceSha: identity.sourceSha, sourceTree: identity.sourceTree, reportSha256, preparationSha256: preparation.sha256, distDigest: report.distDigest, files };
  assertManifest(manifest);
  writeFileSync(join(output, manifestPath), json(manifest));
  assertClean(root);
  assert.equal(git(root, 'rev-parse', 'HEAD'), identity.sourceSha, 'Source moved during assembly');
  assert.equal(hashFile(reportPath).sha256, reportSha256, 'Report changed during assembly');
  assert.equal(hashFile(preparation.receiptPath).sha256, preparation.sha256, 'Preparation receipt changed during assembly');
  assert.deepEqual(publicInventory(join(root, 'qualify/dist')), preparation.qualifyFiles, 'Qualification output changed during assembly');
  assert.deepEqual(publicInventory(join(root, 'lab/vendor')), preparation.labVendorFiles, 'Vendor output changed during assembly');
  const manifestSha256 = hashFile(join(output, manifestPath)).sha256;
  verifyPackage(output, manifestSha256);
  return { manifestSha256, sourceSha: manifest.sourceSha, sourceTree: manifest.sourceTree, fileCount: Object.keys(files).length };
}

export function verifyPackage(output, expectedManifestSha256, pointer = null) {
  output = resolve(output); directory(output); digest(expectedManifestSha256);
  const entries = readdirSync(output).sort();
  assert.deepEqual(entries.filter(name => name !== '.git'), [manifestPath, 'site'].sort(), 'Unexpected artifact root contents');
  if (entries.includes('.git')) assert.ok(!lstatSync(join(output, '.git')).isSymbolicLink(), 'Unexpected Git metadata symlink');
  const manifestFile = join(output, manifestPath), manifest = canonical(manifestFile);
  assert.equal(hashFile(manifestFile).sha256, expectedManifestSha256, 'Publication manifest digest mismatch');
  assertManifest(manifest);
  const site = join(output, 'site'), files = publicInventory(site);
  assert.deepEqual(files, manifest.files, 'Missing, unexpected or modified public file');
  for (const route of ['game', 'qualify', 'lab']) {
    assert.ok(files[route + '/index.html'], 'Missing historical route ' + route);
    assert.equal(readFileSync(join(site, route, 'build-sha.txt'), 'utf8'), manifest.sourceSha + '\n', 'Wrong build identity for ' + route);
  }
  assert.ok(files['index.html']);
  assert.equal(readFileSync(join(site, 'index.html'), 'utf8'), rootIndex, 'Root entry must preserve all three routes');
  for (const vendor of labVendors) assert.ok(files['lab/vendor/' + vendor], 'Missing historical vendor ' + vendor);
  for (const route of ['game', 'qualify']) assertProvenance(join(site, route), route, manifest);
  const originalGame = inventory(join(site, 'game'));
  delete originalGame['build-sha.txt'];
  assert.equal(inventoryDigest(originalGame), manifest.distDigest, 'Game files differ from the checked canonical dist');
  if (pointer) {
    assertPointer(pointer);
    assert.equal(pointer.manifestSha256, expectedManifestSha256);
    for (const key of ['sourceSha', 'sourceTree']) assert.equal(pointer[key], manifest[key]);
    assertClean(output);
    assert.equal(git(output, 'rev-parse', 'HEAD'), pointer.artifactCommit, 'Checkout is not the immutable artifact commit');
  }
  return manifest;
}

function assertArtifactCommit(root, output, commit) {
  sha(commit); assert.equal(git(root, 'cat-file', '-t', commit), 'commit', 'Artifact must be an actual commit');
  const records = execFileSync('git', ['ls-tree', '-r', '-z', commit], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
  const actual = {};
  for (const line of records) {
    const match = /^(100644) blob ([a-f0-9]{40})\t(.+)$/.exec(line);
    assert.ok(match, 'Artifact tree must contain ordinary non-executable files only');
    const path = match[3];
    assert.ok(path === manifestPath || path.startsWith('site/'), 'Artifact commit contains non-public payload');
    publicPath(path); actual[path] = match[2];
  }
  const expectedPaths = [manifestPath, ...Object.keys(publicInventory(join(output, 'site'))).map(path => 'site/' + path)].sort();
  assert.deepEqual(Object.keys(actual).sort(), expectedPaths, 'Artifact commit inventory differs from the verified package');
  for (const path of expectedPaths) assert.equal(actual[path], git(root, 'hash-object', '--no-filters', '--', join(output, path)), 'Artifact blob differs: ' + path);
}

export function makePointer(root, output, artifactCommit, publishedFromMainSha) {
  root = resolve(root); output = resolve(output); sha(publishedFromMainSha); assertClean(root);
  assert.equal(git(root, 'rev-parse', 'HEAD'), publishedFromMainSha, 'Use the exact merged main checkout');
  assert.equal(git(root, 'rev-parse', 'refs/heads/main'), publishedFromMainSha, 'Local main differs from the requested publication parent');
  const manifestSha256 = hashFile(join(output, manifestPath)).sha256;
  const manifest = verifyPackage(output, manifestSha256);
  assert.equal(git(root, 'rev-parse', 'HEAD^{tree}'), manifest.sourceTree, 'Merged main tree differs from the checked source tree');
  assert.equal(git(root, 'cat-file', '-t', manifest.sourceSha), 'commit');
  assert.equal(git(root, 'rev-parse', manifest.sourceSha + '^{tree}'), manifest.sourceTree, 'Checked source commit tree differs');
  assertArtifactCommit(root, output, artifactCommit);
  return assertPointer({ schema: 1, kind: 'restore-pages-release', repository, artifactCommit, sourceSha: manifest.sourceSha, sourceTree: manifest.sourceTree, publishedFromMainSha, manifestSha256 });
}

export function verifyRelease(root, pointerFile, eventSha) {
  root = resolve(root); sha(eventSha); assertClean(root);
  assert.equal(resolve(pointerFile), join(root, releasePath), 'Use the committed release pointer');
  assert.equal(git(root, 'rev-parse', 'HEAD'), eventSha, 'Wrong event checkout');
  const pointer = assertPointer(canonical(pointerFile));
  const parents = git(root, 'show', '-s', '--format=%P', eventSha).split(' ').filter(Boolean);
  assert.deepEqual(parents, [pointer.publishedFromMainSha], 'Release marker needs one exact main parent');
  assert.equal(git(root, 'rev-parse', parents[0] + '^{tree}'), pointer.sourceTree, 'Publication parent tree is not the checked source tree');
  const changes = execFileSync('git', ['diff', '--name-status', '--no-renames', '-z', parents[0], eventSha, '--'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  assert.ok(changes.length === 2 && /^[AM]$/.test(changes[0]) && changes[1] === releasePath, 'Release marker may change only the publication pointer');
  return pointer;
}

async function assertCurrentMain(eventSha) {
  assert.equal(process.env.GITHUB_REPOSITORY, repository); assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
  assert.equal(process.env.GITHUB_EVENT_NAME, 'push'); assert.equal(process.env.GITHUB_SHA, eventSha);
  assert.ok(process.env.GITHUB_TOKEN, 'A read token is needed to verify current main');
  const response = await fetch('https://api.github.com/repos/' + repository + '/git/ref/heads/main', {
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + process.env.GITHUB_TOKEN, 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(20000),
  });
  assert.ok(response.ok, 'Cannot verify current GitHub main: ' + response.status);
  assert.equal((await response.json()).object?.sha, eventSha, 'Stale Pages run: main has advanced');
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'prepare') {
    assert.equal(args.length, 4); assert.notEqual(process.env.GITHUB_ACTIONS, 'true', 'Prepare releases in Codex');
    console.log(json(await preparePackage(...args)));
  } else if (command === 'verify') {
    assert.ok(args.length === 2 || args.length === 3);
    const manifest = verifyPackage(args[0], args[1], args[2] ? canonical(args[2]) : null);
    console.log('Pages integrity PASS: ' + manifest.sourceSha + ' / ' + args[1]);
  } else if (command === 'pointer') {
    assert.equal(args.length, 5); assert.notEqual(process.env.GITHUB_ACTIONS, 'true', 'Prepare release pointers in Codex');
    const pointer = makePointer(...args.slice(0, 4));
    assert.ok(!inside(resolve(args[0]), resolve(args[4])), 'Write the proposed pointer outside the checkout');
    writeFileSync(args[4], json(pointer), { flag: 'wx' });
    console.log('Prepared pointer for guarded publication from main ' + pointer.publishedFromMainSha);
  } else if (command === 'release') {
    assert.equal(args.length, 3); const pointer = verifyRelease(...args);
    if (process.env.GITHUB_ACTIONS === 'true') {
      await assertCurrentMain(args[2]);
      assert.ok(process.env.GITHUB_OUTPUT);
      appendFileSync(process.env.GITHUB_OUTPUT, 'artifact_commit=' + pointer.artifactCommit + '\nmanifest_sha256=' + pointer.manifestSha256 + '\n');
    }
    console.log('Release pointer integrity PASS: ' + args[2]);
  } else throw Error('Use prepare <repo> <result.json> <new-package-dir> <new-preparation-evidence-dir>, verify <package-dir> <manifest-sha256> [pointer.json], pointer <repo> <package-dir> <artifact-commit> <main-sha> <new-pointer.json>, or release <repo> <pointer.json> <event-sha>');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
