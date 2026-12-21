// A genuine v2 loadout for the migration and direct clips journeys. The
// native fresh campaign smoke never uses a fixture or a grant command.
import {act,fresh} from './chapter-fixture.mjs';
import {Q2_LEDGER} from '../test-build/progression.js';
export async function installSave(page,save){
 await page.evaluate(snapshot=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('restore-game');
  req.onsuccess=()=>{const db=req.result,tx=db.transaction('state','readwrite');tx.objectStore('state').put(snapshot,'current');tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)};
  req.onerror=()=>reject(req.error);
 }),save);
 await page.reload({waitUntil:'domcontentloaded'});
}
export async function legacyLoadout(page){
 const old=act(fresh(Q2_LEDGER),{type:'receive-combat-kit'},Q2_LEDGER);
 await installSave(page,old);
 await page.waitForFunction(()=>window.restoreGame?.snapshot()?.progress?.growth&&!restoreGame.snapshot().saving);
}
