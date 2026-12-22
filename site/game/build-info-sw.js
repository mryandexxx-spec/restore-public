self.RESTORE_GAME_BUILD_ID="8f627190a1b605fd79432cc031a72fa3a67477bb";
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') { event.stopImmediatePropagation(); return; }
  if (event.data?.type === 'RESTORE_GAME_BUILD') event.ports?.[0]?.postMessage({type:'RESTORE_GAME_BUILD',buildId:self.RESTORE_GAME_BUILD_ID});
});
