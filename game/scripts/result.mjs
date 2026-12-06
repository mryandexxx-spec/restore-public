import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const names = ['INPUTS', 'INSTALL', 'TYPECHECK', 'UNIT', 'BUILD', 'BROWSER', 'SMOKE', 'PLATFORM', 'CLEAN'];
const checks = Object.fromEntries(names.map(name => [name.toLowerCase(), process.env['CHECK_' + name] || 'not-run']));
const read = path => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
const inputs = read('evidence/inputs.json');
const provenance = read('evidence/provenance.json');
let actualTree = null;
try { actualTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim(); } catch { /* Earlier checkout failure is already a failed job. */ }
const result = {
  schema: 1,
  sourceSha: process.env.GAME_SOURCE_SHA || null,
  baseSha: process.env.GAME_BASE_SHA || null,
  sourceTree: provenance?.sourceTree ?? inputs?.sourceTree ?? actualTree,
  baseTree: provenance?.baseTree ?? inputs?.baseTree ?? null,
  testTarget: 'pull-request-head',
  checks, checksPassed: Object.values(checks).every(outcome => outcome === 'success'),
  runId: process.env.GITHUB_RUN_ID || null, runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
  event: process.env.GITHUB_EVENT_NAME || null,
  impact: inputs?.scope ?? null,
  excluded: [
    'Historical LAB runtime: ' + (inputs?.scope?.historicalLab ?? 'scope unavailable; inspect affected files before approval'),
    'Historical qualification: ' + (inputs?.scope?.historicalQualification ?? 'scope unavailable; inspect affected files before approval'),
    'Physical iPhone Safari / installed PWA acceptance, process kill, storage eviction, sustained 60/30 FPS, heat and battery.',
    'Native IPA/APK, real commerce, cloud sync, production balance and product readiness.',
  ],
};
mkdirSync('evidence', { recursive: true });
writeFileSync('evidence/game-result.json', JSON.stringify(result, null, 2) + '\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,
  '## Game foundation checks\n\nSource: ' + result.sourceSha + '\n\nBase: ' + result.baseSha +
  '\n\nTested tree: ' + result.sourceTree + '\n\n| Check | Outcome |\n| --- | --- |\n' +
  Object.entries(checks).map(([name, value]) => '| ' + name + ' | ' + value + ' |').join('\n') +
  '\n\nChecks run against the exact PR head. Review current base and merge tree before guarded merge.\n\n' +
  result.excluded.map(value => '- ' + value).join('\n') + '\n');
