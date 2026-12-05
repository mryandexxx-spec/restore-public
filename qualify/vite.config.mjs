import assert from 'node:assert/strict';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync, existsSync } from 'node:fs';
import { pwaOptions } from './pwa.config.mjs';

assert.equal(process.env.QUALIFY_BUILD_MODE || 'qualification', 'qualification', 'mock commerce fixture is not a commercial build');
const metadataPath = new URL('./public/build-info.json', import.meta.url);
const metadata = existsSync(metadataPath) ? JSON.parse(readFileSync(metadataPath, 'utf8')) : {context:'development',sourceSha:'unrecorded'};
const testRevision = process.env.QUALIFY_SW_TEST_REVISION || '';
if (testRevision) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'SW variants are CI-only');
  assert.equal(process.env.GITHUB_REPOSITORY, 'mryandexxx-spec/restore-public');
  assert.match(testRevision, /^candidate-[ab]$/);
  assert.match(metadata.sourceSha, /^[a-f0-9]{40}$/);
}
const buildId = metadata.sourceSha + (testRevision ? ':' + testRevision : '');
export default defineConfig({
  base: '/restore-public/qualify/',
  define: {
    __BUILD_INFO__: JSON.stringify({...metadata, pwaBuildId:buildId, pwaTestRevision:testRevision || null}),
    __PWA_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [
    {
      name:'qualification-worker-identity',
      apply:'build',
      generateBundle() {
        this.emitFile({type:'asset',fileName:'build-info-sw.js',source:'self.RESTORE_PWA_BUILD_ID=' + JSON.stringify(buildId) + ';\n'});
      },
    },
    VitePWA(pwaOptions),
  ],
  build: { target:'es2022', sourcemap:false, assetsInlineLimit:0, reportCompressedSize:true },
  server: { host:'127.0.0.1', port:4173, strictPort:true },
  preview: { host:'127.0.0.1', port:4173, strictPort:true },
});
