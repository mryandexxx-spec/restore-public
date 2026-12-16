import assert from 'node:assert/strict';

// Test releases belong to a real local check session, never a normal release.
// This validates context; it does not grant merge or deployment authority.
export function assertCodexTestContext(env, source, prefix = 'GAME') {
  assert.ok(['GAME', 'QUALIFY'].includes(prefix));
  assert.notEqual(env.GITHUB_ACTIONS, 'true', 'Codex test releases must run outside GitHub Actions');
  assert.ok(!env.GITHUB_RUN_ID && !env.GITHUB_RUN_ATTEMPT, 'Do not manufacture or reuse GitHub run IDs');
  assert.equal(env[prefix + '_BUILD_CONTEXT'], 'codex-check', 'Synthetic PWA releases are Codex-check-only');
  assert.match(env.CODEX_CHECK_SESSION ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert.match(env.CODEX_CHECK_PLAN_SHA256 ?? '', /^[a-f0-9]{64}$/);
  for (const key of ['sourceSha', 'sourceTree', 'baseSha', 'baseTree']) assert.match(source[key] ?? '', /^[a-f0-9]{40}$/);
  assert.equal(env[prefix + '_SOURCE_SHA'], source.sourceSha, 'Wrong Codex source');
  assert.equal(env[prefix + '_TEST_TARGET_SHA'], source.sourceSha, 'Wrong Codex test target');
  assert.equal(env[prefix + '_BASE_SHA'], source.baseSha, 'Wrong Codex base');
  assert.equal(env[prefix + '_BASE_TREE'], source.baseTree, 'Wrong Codex base tree');
  assert.match(env[prefix + '_SW_TEST_REVISION'] ?? '', /^candidate-[ab]$/);
}
