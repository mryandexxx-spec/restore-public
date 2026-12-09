/* Cooperative activation only. Imported by the candidate worker, with its own
 * immutable RESTORE_GAME_BUILD_ID. No save/cache mutation, claim or install-time
 * skipWaiting. An unknown, busy or silent game window vetoes this attempt. */
(() => {
  let pending = null;
  const gameClient = client => {
    try { const u=new URL(client.url);return u.origin===self.location.origin && (u.pathname==='/restore-public/game/' || u.pathname==='/restore-public/game/index.html'); }
    catch { return false; }
  };
  const clients = async () => (await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(gameClient);
  const referenceClient = client => {
    try {const u=new URL(client.url);return u.origin===self.location.origin&&u.pathname==='/restore-public/game/creatures.html';}
    catch{return false;}
  };
  function ready(client, token, probe=false) {
    return new Promise(resolve => {
      const channel=new MessageChannel();let settled=false;
      const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);channel.port1.close();resolve(value);};
      const timer=setTimeout(()=>finish(false),probe?1500:10000);
      channel.port1.onmessage=event=>finish(event.data?.type==='RESTORE_UPDATE_READY' && event.data.token===token && event.data.buildId===self.RESTORE_GAME_BUILD_ID && event.data.ready===true);
      channel.port1.onmessageerror=()=>finish(false);
      try{client.postMessage({type:probe?'RESTORE_UPDATE_PROBE':'RESTORE_PREPARE_UPDATE',token,buildId:self.RESTORE_GAME_BUILD_ID},[channel.port2]);}catch{finish(false);}
    });
  }
  async function activate(source) {
    const windows=await clients(),token=crypto.randomUUID();
    const reference=referenceClient(source);
    if(!reference&&!windows.some(c=>c.id===source.id))return false;
    // Reference documents have no ordinary save API. An explicit reference
    // initiator freezes itself; all durable game windows still vote normally.
    // Other/legacy reference documents must never veto durable checkpoints.
    const voters=reference?[...windows,source]:windows;
    const notify=type=>voters.forEach(c=>{try{c.postMessage({type,token,buildId:self.RESTORE_GAME_BUILD_ID});}catch{}});
    try {
      // Probe everyone before freezing anyone. A legacy or busy window must
      // never cause periodic ten-second freezes in the cooperating windows.
      const available=await Promise.all(voters.map(c=>ready(c,token,true)));
      if(available.some(v=>!v))return false;
      const votes=await Promise.all(voters.map(c=>ready(c,token)));
      const remaining=await clients();
      // A new document must join a later attempt, never slip past a partial vote.
      if(votes.some(v=>!v) || remaining.length!==windows.length || remaining.some(c=>!windows.some(p=>p.id===c.id)) || !self.registration.waiting){notify('RESTORE_UPDATE_CANCEL');return false;}
      notify('RESTORE_UPDATE_COMMIT');
      await self.skipWaiting();return true;
    } catch {notify('RESTORE_UPDATE_CANCEL');return false;}
  }
  self.addEventListener('message',event=>{
    if(event.data?.type!=='RESTORE_REQUEST_UPDATE')return;
    const source=event.source,port=event.ports?.[0];
    if(!source || !port || (!gameClient(source)&&!(referenceClient(source)&&event.data.statelessReference===true)) || event.data.buildId!==self.RESTORE_GAME_BUILD_ID)return;
    if(!pending)pending=activate(source).finally(()=>{pending=null;});
    event.waitUntil(pending.then(updating=>{port.postMessage({type:'RESTORE_UPDATE_RESULT',updating});port.close();}));
  });
})();
