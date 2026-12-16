/* Scoped, fail-closed coordination. This is not a security/anti-cheat boundary. */
(() => {
  'use strict';
  const protocol = 'restore-pwa-v1';
  const buildId = self.RESTORE_PWA_BUILD_ID;
  let operation = null;
  const validToken = value => typeof value === 'string' && /^update-[a-zA-Z0-9-]{16,80}$/.test(value);
  const scope = new URL(self.registration.scope);
  const belongs = client => {
    try {
      const url = new URL(client.url);
      return url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
    } catch { return false; }
  };
  const clientsInScope = async () => (await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(belongs);
  const post = (client, data) => {
    try { client.postMessage({protocol,...data}); } catch { /* A closed client cannot keep playing. */ }
  };
  const askPrepare = (client, token, fromBuildId) => new Promise(resolve => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish(false), 5000);
    let complete = false;
    function finish(ok) {
      if (complete) return;
      complete = true;
      clearTimeout(timeout);
      channel.port1.close();
      resolve(ok);
    }
    channel.port1.onmessage = event => finish(event.data?.protocol === protocol && event.data?.token === token && event.data?.ready === true);
    try {
      client.postMessage({protocol,type:'PREPARE',token,fromBuildId,toBuildId:buildId},[channel.port2]);
    } catch { finish(false); }
  });

  self.addEventListener('message', event => {
    // generateSW also supplies a generic handler; the application must use the coordinated path.
    if (event.data?.type === 'SKIP_WAITING') {
      event.stopImmediatePropagation();
      return;
    }
    const data = event.data;
    const port = event.ports?.[0];
    if (data?.protocol !== protocol || !port) return;
    if (data.type === 'HELLO') {
      port.postMessage({protocol,buildId,scope:self.registration.scope});
      port.close();
      return;
    }
    if (data.type !== 'APPLY' || !validToken(data.token) || typeof data.fromBuildId !== 'string' || data.toBuildId !== buildId) return;
    if (operation) {
      port.postMessage({protocol,token:data.token,phase:'busy',reason:'another-update-in-progress'});
      port.close();
      return;
    }
    const task = {token:data.token,phase:'preparing',participants:[],finished:false};
    operation = task;
    event.waitUntil((async () => {
      let timeout;
      let settle;
      let waitStep = null;
      const completion = new Promise(resolve => { settle = resolve; });
      const send = value => {
        try { port.postMessage({protocol,token:task.token,...value}); } catch { /* Watchdog preserves the durable gate. */ }
      };
      const finish = (phase, reason) => {
        if (task.finished) return;
        task.finished = true;
        clearTimeout(timeout);
        send({phase,reason});
        if (phase !== 'activated') {
          for (const client of task.participants) post(client,{type:'ABORT',token:task.token,reason});
        }
        port.close();
        operation = null;
        settle();
      };
      timeout = setTimeout(() => finish('aborted','update-timeout'),18000);
      port.onmessage = async message => {
        const input = message.data;
        if (input?.protocol !== protocol || input.token !== task.token || task.finished) return;
        try {
          if (input.step === 'abort') {
            finish('aborted','client-could-not-save');
          } else if (input.step === 'gate-ready' && waitStep === 'gate-ready') {
            waitStep = null;
            const current = await clientsInScope();
            const known = new Set(task.participants.map(client => client.id));
            if (current.some(client => !known.has(client.id))) {
              finish('aborted','client-opened-during-update');
              return;
            }
            // Later clients must observe the persistent barrier before starting or mutating state.
            waitStep = 'activate';
            send({phase:'gate-checked'});
          } else if (input.step === 'activate' && waitStep === 'activate') {
            waitStep = null;
            task.phase = 'activating';
            for (const client of task.participants) post(client,{type:'ACTIVATING',token:task.token,toBuildId:buildId});
            await self.skipWaiting();
            finish('activated');
          }
        } catch { finish('aborted','worker-coordination-error'); }
      };
      try {
        const current = await clientsInScope();
        const source = event.source;
        if (!source?.id || !current.some(client => client.id === source.id)) {
          finish('aborted','requesting-client-not-in-scope');
        } else {
          task.participants = current;
          const ready = await Promise.all(current.map(client => askPrepare(client,task.token,data.fromBuildId)));
          if (task.finished) return;
          if (!ready.every(Boolean)) {
            finish('aborted','another-window-not-ready');
          } else {
            waitStep = 'gate-ready';
            send({phase:'prepared'});
          }
        }
      } catch { finish('aborted','worker-coordination-error'); }
      await completion;
    })());
  });
})();
