// Bounded shell. Candidate activation requires every game window to checkpoint and freeze.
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
      'index.html', 'creatures.html', 'assets/*.{js,css}', 'actors/*.{svg,json,png,webp}',
      'world/*.webp', 'ui/*.{svg,png,webp,json}',
      'icons/icon-192.png', 'icons/icon-512.png', 'manifest.webmanifest',
      'build-info.json', 'THIRD_PARTY_NOTICES.txt',
    ],
    importScripts: ['build-info-sw.js', 'pwa-updates.js'],
    navigateFallback: GAME_SCOPE + 'index.html',
    navigateFallbackAllowlist: [/^\/restore-public\/game\/(?:index\.html)?(?:\?.*)?$/],
    globIgnores: ['actors/factory-*.webp'],
    runtimeCaching: [{
      // Content-addressed optional packs never change under an existing URL.
      // Do not match other origins, routes, arbitrary files or mutable aliases.
      urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/restore-public\/game\/(?:actors\/factory-[a-z-]+|creatures\/creature-[a-z-]+)-[a-f0-9]{16}\.webp$/.test(url.pathname) && !url.search,
      handler: 'CacheFirst',
      options: {
        cacheName: 'restore-game-v1-factory-packs',
        cacheableResponse: { statuses: [200] },
        expiration: { maxEntries: 64, purgeOnQuotaError: true },
      },
    }],
    disableDevLogs: true,
  },
};


