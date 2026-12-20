self.RESTORE_GAME_BUILD_ID="72630d9f830c22391d0b936a99c123fb610da49e";
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') { event.stopImmediatePropagation(); return; }
  if (event.data?.type === 'RESTORE_GAME_BUILD') event.ports?.[0]?.postMessage({type:'RESTORE_GAME_BUILD',buildId:self.RESTORE_GAME_BUILD_ID});
});
