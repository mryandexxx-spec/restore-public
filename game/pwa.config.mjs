// Bounded shell only. Native worker waiting protects open sessions; no forced update.
export const GAME_SCOPE = '/restore-public/game/';
export const pwaOptions = {
  strategies: 'generateSW',
  registerType: 'prompt',
  injectRegister: false,
  filename: 'sw.js',
  scope: GAME_SCOPE,
  manifest: false,
  includeManifestIcons: false,
  includeAssets: [],
  devOptions: { enabled: false },
  workbox: {
    cacheId: 'restore-game-v1',
    skipWaiting: false,
    clientsClaim: false,
    cleanupOutdatedCaches: true,
    inlineWorkboxRuntime: true,
    sourcemap: false,
    maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
    globPatterns: [
      'index.html', 'assets/*.{js,css}', 'actors/*.{svg,json,png,webp}',
      'world/*.png',
      'icons/icon-192.png', 'icons/icon-512.png', 'manifest.webmanifest',
      'build-info.json', 'THIRD_PARTY_NOTICES.txt',
    ],
    importScripts: ['build-info-sw.js'],
    navigateFallback: GAME_SCOPE + 'index.html',
    navigateFallbackAllowlist: [/^\/restore-public\/game\/(?:index\.html)?(?:\?.*)?$/],
    runtimeCaching: [],
    disableDevLogs: true,
  },
};


