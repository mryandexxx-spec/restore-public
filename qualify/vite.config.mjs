import { defineConfig } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
const metadataPath = new URL('./public/build-info.json', import.meta.url);
const metadata = existsSync(metadataPath) ? JSON.parse(readFileSync(metadataPath, 'utf8')) : {context:'development',sourceSha:'unrecorded'};
export default defineConfig({
  base: '/restore-public/qualify/',
  define: { __BUILD_INFO__: JSON.stringify(metadata) },
  build: { target:'es2022', sourcemap:false, assetsInlineLimit:0, reportCompressedSize:true },
  server: { host:'127.0.0.1', port:4173, strictPort:true },
  preview: { host:'127.0.0.1', port:4173, strictPort:true }
});
