import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { makePlan, runPlan } from '../scripts/codex-check.mjs';
import { hashFile } from '../scripts/ci-evidence.mjs';
import { labVendors, makePointer, manifestPath, preparePackage, publicInventory, publicPath, releasePath, verifyPackage, verifyRelease } from '../scripts/codex-pages.mjs';

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, value); };
const json = value => JSON.stringify(value, null, 2) + '\n';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const commit = (root, message = 'test fixture') => {
  git(root, 'add', '--all');
  git(root, '-c', 'user.name=RESTORE fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', message);
  return git(root, 'rev-parse', 'HEAD');
};

// A tiny offline fixture executes real commands through runPlan. Its logs are
// test-only fixture evidence, not a claim about the actual RESTORE game.
const builder = [
  "import {execFileSync} from 'node:child_process';",
  "import {mkdirSync,writeFileSync} from 'node:fs';",
  "import {dirname,join,resolve} from 'node:path';",
  "const root=resolve('..'), git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();",
  "const write=(path,data)=>{mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data)};",
  "const historical=process.argv[2]==='qualify',prefix=historical?'QUALIFY':'GAME';",
  "const info={schema:1,repository:'mryandexxx-spec/restore-public',sourceSha:git('rev-parse','HEAD'),sourceTree:git('rev-parse','HEAD^{tree}'),baseSha:process.env[prefix+'_BASE_SHA'],baseTree:process.env[prefix+'_BASE_TREE'],testTargetSha:process.env[prefix+'_TEST_TARGET_SHA'],testTargetTree:git('rev-parse','HEAD^{tree}'),context:historical?'codex-pages':'codex-check',codexSessionId:process.env.CODEX_CHECK_SESSION,runId:null,runAttempt:null,reportsTestResults:false,pwaTestRevision:null};info.pwaBuildId=info.sourceSha;",
  "for(const route of [historical?'qualify':'game']){const meta={...info,buildMode:route==='game'?'demo':'qualification',[route==='game'?'appPath':'fixturePath']:'/restore-public/'+route+'/'};/* candidate-fixture */",
  "write(join(root,route,'dist/build-info.json'),JSON.stringify(meta,null,2)+'\\n');",
  "write(join(root,route,'dist/index.html'),'<h1>Offline '+route+' fixture</h1>\\n');",
  "write(join(root,route,'dist/build-info-sw.js'),'self.'+(route==='game'?'RESTORE_GAME_BUILD_ID':'RESTORE_PWA_BUILD_ID')+'='+JSON.stringify(meta.pwaBuildId)+';\\n');",
  "write(join(root,route,'dist/assets/app.js'),'globalThis.fixture=true;\\n');",
  "write(join(root,route,'dist/actors/README.md'),'# Existing public actor asset notes\\n');",
  "if(route==='game')write(join(root,'game/evidence/provenance.json'),JSON.stringify(meta,null,2)+'\\n');}",
].join('\n') + '\n';

const vendorBuilder = [
  "import {mkdirSync,writeFileSync} from 'node:fs';",
  "import {dirname,join} from 'node:path';",
  "const write=(name,data)=>{const path=join('lab/vendor',name);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data)};",
  'for(const name of ' + JSON.stringify(labVendors) + ")write(name,'Freshly generated fixture: '+name+'\\n');",
].join('\n') + '\n';

async function fixture(t, options = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'restore-pages-test-')), root = join(temp, 'source');
  mkdirSync(root); t.after(() => rmSync(temp, { recursive: true, force: true }));
  git(root, 'init', '-q', '-b', 'main');
  write(join(root, '.gitignore'), 'node_modules/\ngame/dist/\ngame/evidence/\ngame/test-build/\nqualify/dist/\nqualify/evidence/\nlab/vendor/\n');
  const dependencies = { babylonjs: '7.54.3', playcanvas: '2.14.4', phaser: '3.90.0' };
  write(join(root, 'package.json'), json({ private: true, type: 'module', scripts: { vendor: 'node vendor-fixture.mjs' }, devDependencies: dependencies }));
  for (const [name, version] of Object.entries(dependencies)) {
    write(join(root, 'node_modules', name, 'package.json'), json({ name, version }));
    write(join(root, 'node_modules', name, 'LICENSE'), 'Freshly generated fixture: ' + name + '-LICENSE.txt\n');
  }
  for (const [name, source, target] of [['babylonjs', 'babylon.js', 'babylon.js'], ['playcanvas', 'build/playcanvas.js', 'playcanvas.js'], ['phaser', 'dist/phaser.min.js', 'phaser.js']]) {
    write(join(root, 'node_modules', name, source), 'Freshly generated fixture: ' + target + '\n');
  }
  write(join(root, 'vendor-fixture.mjs'), vendorBuilder + (options.extraVendor ? "write('unexpected.js','unexpected vendor');\n" : ''));
  write(join(root, 'game/package.json'), json({ private: true, type: 'module', scripts: { build: 'node scripts/fixture-build.mjs' } }));
  write(join(root, 'qualify/package.json'), json({ private: true, type: 'module', scripts: { build: 'node ../game/scripts/fixture-build.mjs qualify' } }));
  write(join(root, 'game/scripts/verify-inputs.mjs'), "console.log('offline fixture input check');\n");
  write(join(root, 'game/scripts/fixture-build.mjs'), builder.replace('/* candidate-fixture */', options.candidate ? "if(route==='qualify'){meta.pwaTestRevision='candidate-b';meta.pwaBuildId+=':candidate-b';}" : ''));
  write(join(root, 'game/tests/example.test.mjs'), "import assert from 'node:assert/strict';import test from 'node:test';test('offline fixture',()=>assert.equal(2+2,4));\n");
  write(join(root, 'lab/index.html'), '<h1>Historical lab fixture</h1>\n');
  write(join(root, 'lab/main.mjs'), 'export const fixture=true;\n');
  const head = commit(root);
  for (const vendor of labVendors) write(join(root, 'lab/vendor', vendor), 'Offline test vendor fixture: ' + vendor + '\n');
  const plan = makePlan(root, head); plan.checks.build = true; plan.unitTests = ['game/tests/example.test.mjs'];
  plan.scope.type = 'tooling';
  for (const key of ['rationale', 'dependencyPreparation', 'otherUnitTests']) plan.scope[key] = 'Isolated builtins fixture for the publication contract only.';
  for (const key of Object.keys(plan.scope.excludedBrowserSuites)) plan.scope.excludedBrowserSuites[key] = 'No browser needed for the isolated file-integrity fixture.';
  const planPath = join(temp, 'plan.json'), out = join(temp, 'check'), output = join(temp, 'package');
  write(planPath, json(plan));
  const report = await runPlan({ root, planPath, out });
  assert.equal(report.status, 'PASS', report.failure);
  const reportPath = join(out, 'result.json');
  return { temp, root, head, output, report, reportPath, attempt: 0 };
}
function prepare(f) {
  f.preparation = join(f.temp, 'preparation-' + (++f.attempt));
  return preparePackage(f.root, f.reportPath, f.output, f.preparation);
}
async function prepared(t) {
  const f = await fixture(t);
  f.receipt = await prepare(f);
  return f;
}
function artifact(f) {
  const root = join(f.temp, 'artifact');
  cpSync(f.output, root, { recursive: true });
  git(root, 'init', '-q', '-b', 'pages-artifacts');
  const sha = commit(root, 'prebuilt fixture');
  git(f.root, 'fetch', '-q', '--no-tags', root, 'HEAD');
  return { root, sha };
}

test('prepare retains all three routes and vendor licenses with public-only exact provenance', async t => {
  const f = await prepared(t), manifest = verifyPackage(f.output, f.receipt.manifestSha256);
  for (const route of ['game', 'qualify', 'lab']) {
    assert.ok(readFileSync(join(f.output, 'site/index.html'), 'utf8').includes('href="' + route + '/"'));
    assert.ok(existsSync(join(f.output, 'site', route, 'index.html')));
    assert.equal(readFileSync(join(f.output, 'site', route, 'build-sha.txt'), 'utf8'), f.head + '\n');
  }
  for (const vendor of labVendors) assert.ok(manifest.files['lab/vendor/' + vendor]);
  for (const route of ['game', 'qualify']) assert.equal(readFileSync(join(f.output, 'site', route, 'actors/README.md'), 'utf8'), '# Existing public actor asset notes\n');
  assert.equal(manifest.reportSha256, hashFile(f.reportPath).sha256);
  assert.equal(manifest.preparationSha256, hashFile(join(f.preparation, 'result.json')).sha256);
  const preparation = read(join(f.preparation, 'result.json'));
  assert.equal(preparation.status, 'PASS');
  assert.ok(preparation.commands.every(command => command.exitCode === 0 && command.status === 'PASS'));
  assert.equal(manifest.distDigest, f.report.distDigest);
  assert.deepEqual(Object.keys(manifest.files), Object.keys(manifest.files).sort());
  const text = readFileSync(join(f.output, manifestPath), 'utf8');
  assert.ok(!text.includes(f.temp)); assert.ok(!text.includes('rationale')); assert.ok(!text.includes('logs/'));
  assert.equal(git(f.root, 'status', '--porcelain', '--untracked-files=all'), '');
  await assert.rejects(prepare(f), /new package/);
});

test('prepare rejects edited logs, unexecuted build receipts and stale source identities', async t => {
  const f = await fixture(t), logfile = join(dirname(f.reportPath), f.report.commands[0].log.path);
  const log = readFileSync(logfile); writeFileSync(logfile, 'edited check log\n');
  await assert.rejects(prepare(f));
  writeFileSync(logfile, log);
  const reportBytes = readFileSync(f.reportPath), changed = read(f.reportPath);
  changed.commands.find(command => command.id === 'build').status = 'NOT RUN';
  writeFileSync(f.reportPath, json(changed));
  await assert.rejects(prepare(f));
  writeFileSync(f.reportPath, reportBytes);
  write(join(f.root, 'README.md'), 'Source moved after the check.\n'); commit(f.root, 'new source');
  await assert.rejects(prepare(f), /stale|identity|Source/);
  assert.ok(!existsSync(f.output));
});

test('delivery rejects modified, missing and additional static files and wrong manifest digest', async t => {
  const f = await prepared(t), file = join(f.output, 'site/game/assets/app.js'), bytes = readFileSync(file);
  writeFileSync(file, 'modified bytes\n');
  assert.throws(() => verifyPackage(f.output, f.receipt.manifestSha256), /modified public file/);
  unlinkSync(file);
  assert.throws(() => verifyPackage(f.output, f.receipt.manifestSha256), /publication directory|modified public file/);
  writeFileSync(file, bytes);
  const extra = join(f.output, 'site/game/extra.json'); writeFileSync(extra, '{}\n');
  assert.throws(() => verifyPackage(f.output, f.receipt.manifestSha256), /modified public file/);
  unlinkSync(extra);
  assert.throws(() => verifyPackage(f.output, '0'.repeat(64)), /digest mismatch/);
  mkdirSync(join(f.output, '.github'));
  assert.throws(() => verifyPackage(f.output, f.receipt.manifestSha256), /root contents/);
});

test('publication refuses linked files and forbidden or traversing paths', async t => {
  const f = await fixture(t), app = join(f.root, 'game/dist/assets/app.js'), linked = join(f.temp, 'hardlink.js');
  linkSync(app, linked);
  await assert.rejects(prepare(f), /regular file with no links/);
  unlinkSync(linked);
  const saved = readFileSync(app); unlinkSync(app); writeFileSync(linked, saved); symlinkSync(linked, app);
  await assert.rejects(prepare(f), /symlink|artifact file/);
  for (const path of ['../private.txt', '/game/a.js', 'game/.env', 'game/.git/config', 'game/evidence/log.txt', 'game/restore-private/data.json', 'game\\a.js', 'game/%2e%2e/data.json', 'game/a\n.js']) {
    assert.throws(() => publicPath(path), undefined, path);
  }
  const standalone = join(f.temp, 'unsafe');
  write(join(standalone, 'game/evidence/report.json'), '{}\n');
  assert.throws(() => publicInventory(standalone), /Forbidden publication path/);
  for (const path of ['actors/UNREVIEWED.md', 'game/README.md', 'lab/actors/README.md']) {
    const markdown = join(f.temp, 'markdown-' + path.split('/').join('-'));
    write(join(markdown, path), '# Unapproved Markdown\n');
    assert.throws(() => publicInventory(markdown), /Not an allowed static file/);
  }
});

test('altered historical files are preserved as previous evidence and regenerated by actual commands', async t => {
  const f = await fixture(t);
  write(join(f.root, 'qualify/dist/assets/app.js'), 'tampered stale qualification output;\n');
  write(join(f.root, 'lab/vendor/phaser.js'), 'tampered stale vendor;\n');
  write(join(f.root, 'lab/vendor/unapproved.js'), 'unapproved stale vendor;\n');
  const receipt = await prepare(f);
  verifyPackage(f.output, receipt.manifestSha256);
  assert.equal(readFileSync(join(f.output, 'site/qualify/assets/app.js'), 'utf8'), 'globalThis.fixture=true;\n');
  assert.equal(readFileSync(join(f.output, 'site/lab/vendor/phaser.js'), 'utf8'), 'Freshly generated fixture: phaser.js\n');
  assert.ok(!existsSync(join(f.output, 'site/lab/vendor/unapproved.js')));
  assert.equal(readFileSync(join(f.preparation, 'previous/qualify/dist/assets/app.js'), 'utf8'), 'tampered stale qualification output;\n');
  assert.equal(readFileSync(join(f.preparation, 'previous/lab/vendor/phaser.js'), 'utf8'), 'tampered stale vendor;\n');
});

test('a newly generated candidate worker or extra vendor is rejected with a failed preparation receipt', async t => {
  const candidate = await fixture(t, { candidate: true });
  await assert.rejects(prepare(candidate), /candidate|Expected values/);
  assert.equal(read(join(candidate.preparation, 'result.json')).status, 'FAIL');
  assert.ok(!existsSync(candidate.output));
  const extra = await fixture(t, { extraVendor: true });
  await assert.rejects(prepare(extra), /unexpected files/);
  assert.equal(read(join(extra.preparation, 'result.json')).status, 'FAIL');
  assert.ok(!existsSync(extra.output));
});

test('immutable artifact and a pointer-only main commit form a verified release', async t => {
  const f = await prepared(t), a = artifact(f), pointer = makePointer(f.root, f.output, a.sha, f.head);
  assert.equal(pointer.sourceTree, f.report.identity.sourceTree);
  assert.equal(pointer.publishedFromMainSha, f.head);
  verifyPackage(a.root, f.receipt.manifestSha256, pointer);
  const marker = join(f.root, releasePath);
  write(marker, json(pointer)); const eventSha = commit(f.root, 'release pointer only');
  assert.deepEqual(verifyRelease(f.root, marker, eventSha), pointer);
  const wrong = { ...pointer, artifactCommit: f.head };
  assert.throws(() => verifyPackage(a.root, f.receipt.manifestSha256, wrong), /immutable artifact commit/);
  assert.throws(() => verifyRelease(f.root, marker, f.head), /Wrong event checkout/);
});

test('pointer generation rejects mismatched artifact trees and untested main trees', async t => {
  const f = await prepared(t), a = artifact(f);
  write(join(a.root, 'site/game/assets/app.js'), 'wrong artifact bytes\n');
  const altered = commit(a.root, 'altered artifact');
  git(f.root, 'fetch', '-q', '--no-tags', a.root, 'HEAD');
  assert.throws(() => makePointer(f.root, f.output, altered, f.head), /Artifact blob differs/);
  write(join(f.root, 'README.md'), 'New untested source tree.\n'); const next = commit(f.root);
  assert.throws(() => makePointer(f.root, f.output, a.sha, next), /Merged main tree differs/);
});

test('release pointer cannot be bundled with an unrelated source change', async t => {
  const f = await prepared(t), a = artifact(f), pointer = makePointer(f.root, f.output, a.sha, f.head);
  const marker = join(f.root, releasePath);
  write(marker, json(pointer)); write(join(f.root, 'unrelated.txt'), 'Must be checked separately.\n');
  const event = commit(f.root, 'invalid combined marker');
  assert.throws(() => verifyRelease(f.root, marker, event), /may change only/);
});

test('a tampered manifest cannot introduce paths outside the public site', async t => {
  const f = await prepared(t), file = join(f.output, manifestPath), manifest = read(file);
  manifest.files['game/../private.json'] = { bytes: 0, sha256: '0'.repeat(64) };
  manifest.files = Object.fromEntries(Object.keys(manifest.files).sort().map(path => [path, manifest.files[path]]));
  writeFileSync(file, json(manifest));
  assert.throws(() => verifyPackage(f.output, hashFile(file).sha256), /Forbidden publication path/);
});
