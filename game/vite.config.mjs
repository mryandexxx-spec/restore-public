import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { GAME_SCOPE, pwaOptions } from './pwa.config.mjs';
import { assertDemoBuild } from './scripts/build-contract.mjs';
import { resourceInventory } from './scripts/resource-budget.mjs';

assertDemoBuild(process.env.GAME_BUILD_MODE);
const metadataPath = new URL('./public/build-info.json', import.meta.url);
const metadata = existsSync(metadataPath)
  ? JSON.parse(readFileSync(metadataPath, 'utf8'))
  : { context: 'development', appVersion: JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version, sourceSha: 'unrecorded', sourceTree: null, buildMode: 'demo' };
const testRevision = process.env.GAME_SW_TEST_REVISION || '';
if (testRevision) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'SW test variants are public CI-only');
  assert.equal(process.env.GITHUB_REPOSITORY, 'mryandexxx-spec/restore-public');
  assert.match(testRevision, /^candidate-[ab]$/);
  assert.match(metadata.sourceSha, /^[a-f0-9]{40}$/);
}
const buildId = metadata.sourceSha + (testRevision ? ':' + testRevision : '');
let resourceOutputDir;
export default defineConfig({
  base: GAME_SCOPE,
  define: {
    __BUILD_INFO__: JSON.stringify({ ...metadata, pwaBuildId: buildId, pwaTestRevision: testRevision || null }),
    __PWA_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [
    {
      name: 'game-worker-identity',
      apply: 'build',
      generateBundle() {
        // Imports execute before Workbox adds its generic SKIP_WAITING listener.
        // Only browser-native waiting/activation is supported by this application.
        const source = `self.RESTORE_GAME_BUILD_ID=${JSON.stringify(buildId)};\n` +
          `self.addEventListener('message', event => {\n` +
          `  if (event.data?.type === 'SKIP_WAITING') { event.stopImmediatePropagation(); return; }\n` +
          `  if (event.data?.type === 'RESTORE_GAME_BUILD') event.ports?.[0]?.postMessage({type:'RESTORE_GAME_BUILD',buildId:self.RESTORE_GAME_BUILD_ID});\n` +
          `});\n`;
        this.emitFile({ type: 'asset', fileName: 'build-info-sw.js', source });
      },
    },
    VitePWA(pwaOptions),
    {
      name: 'game-resource-budget',
      apply: 'build',
      configResolved(config) { resourceOutputDir = resolve(config.root, config.build.outDir); },
      closeBundle: {
        order: 'post', sequential: true,
        handler() {
          resourceInventory(resourceOutputDir, report => {
            mkdirSync('evidence', { recursive: true });
            const suffix = testRevision ? '-' + testRevision : '';
            writeFileSync('evidence/resource-budget' + suffix + '.json', JSON.stringify(report, null, 2) + '\n');
            console.log(JSON.stringify(report));
          });
        },
      },
    },
  ],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0, reportCompressedSize: true,
    rollupOptions: { input: { game: resolve('index.html'), creatures: resolve('creatures.html') } } },
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
