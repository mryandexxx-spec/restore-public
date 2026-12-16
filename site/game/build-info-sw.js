self.RESTORE_GAME_BUILD_ID="671c89b8bdf2ae01994d19e8a67677fc35967ebc";
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') { event.stopImmediatePropagation(); return; }
  if (event.data?.type === 'RESTORE_GAME_BUILD') event.ports?.[0]?.postMessage({type:'RESTORE_GAME_BUILD',buildId:self.RESTORE_GAME_BUILD_ID});
});
