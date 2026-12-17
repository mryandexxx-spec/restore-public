self.RESTORE_GAME_BUILD_ID="fd075322f9c4de6f27336894658823a2d044c32b";
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') { event.stopImmediatePropagation(); return; }
  if (event.data?.type === 'RESTORE_GAME_BUILD') event.ports?.[0]?.postMessage({type:'RESTORE_GAME_BUILD',buildId:self.RESTORE_GAME_BUILD_ID});
});
