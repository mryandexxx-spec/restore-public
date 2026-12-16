self.RESTORE_GAME_BUILD_ID="8065a36b21db48132f348eec02ff332ce7401afe";
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') { event.stopImmediatePropagation(); return; }
  if (event.data?.type === 'RESTORE_GAME_BUILD') event.ports?.[0]?.postMessage({type:'RESTORE_GAME_BUILD',buildId:self.RESTORE_GAME_BUILD_ID});
});
