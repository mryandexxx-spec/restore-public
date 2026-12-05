import {webkit,devices} from 'playwright';import assert from 'node:assert/strict';import {mkdir} from 'node:fs/promises';await mkdir('evidence',{recursive:true});const browser=await webkit.launch({headless:true});
try{const context=await browser.newContext({...devices['iPhone 13'],viewport:{width:844,height:390}});const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')console.log('browser:',m.text());});
const read=()=>page.evaluate(()=>heroboss.snapshot());const wait=async engine=>{await page.waitForFunction(e=>window.heroboss?.snapshot().ready&&heroboss.snapshot().engine===e,engine,{timeout:35000});await page.waitForFunction(()=>heroboss.report().sampleCount>=3,{},{timeout:20000});assert.equal((await read()).errors,0);assert.deepEqual(errors,[]);};
await page.goto('http://127.0.0.1:8000/lab/hero-boss.html?engine=phaser');await wait('phaser');assert.equal((await read()).heroRole,'marya');const pixel=await page.evaluate(async()=>{const a=await import('/lab/hero-boss-atlas.mjs');await a.loadHeroAtlases();const f=a.characterCanvas('marya:0:r'),g=a.characterCanvas('koschei:4:l');return [f,g].map(c=>{const p=c.getContext('2d').getImageData(0,0,256,256).data;let opaque=0,clear=0;for(let i=3;i<p.length;i+=4){if(p[i]>200)opaque++;if(p[i]===0)clear++;}return {opaque,clear};});});for(const p of pixel)assert.ok(p.opaque>1000&&p.clear>1000);
for(const engine of ['phaser','playcanvas']){await wait(engine);await page.locator('#after').tap();await page.waitForFunction(()=>heroboss.snapshot().layout==='map:true');assert.equal((await read()).restored,false);await page.screenshot({path:'evidence/hero-boss-'+engine+'-map.png'});await page.locator('#live').tap();await page.waitForFunction(()=>heroboss.snapshot().preview===null);
 await page.bringToFront();const x=(await read()).x;await page.keyboard.down('d');try{await page.waitForFunction(x=>heroboss.snapshot().x>x+.2,x,{timeout:12000});}finally{await page.keyboard.up('d');}assert.ok((await read()).heroKey.startsWith('marya:'));
 await page.locator('#bench').tap();await page.waitForFunction(()=>heroboss.snapshot().scene==='arena'&&heroboss.snapshot().bossKey?.startsWith('koschei:'),{},{timeout:35000});await page.waitForFunction(()=>heroboss.snapshot().warning!==null||heroboss.snapshot().casts>0,{},{timeout:30000});await page.screenshot({path:'evidence/hero-boss-'+engine+'-arena.png'});await page.locator('#bench').tap();assert.equal(await page.evaluate(()=>heroboss.report().status),'stopped');assert.equal((await read()).errors,0);assert.deepEqual(errors,[]);await page.locator('#reset').tap();await page.waitForFunction(()=>heroboss.snapshot().scene==='map'&&heroboss.snapshot().x===-5);
 if(engine==='phaser'){await page.locator('#after').tap();await page.waitForFunction(()=>heroboss.snapshot().layout==='map:true');const b=await read();await page.locator('[data-engine="playcanvas"]').tap();await wait('playcanvas');const a=await read();assert.equal(a.x,b.x);assert.equal(a.preview,true);assert.equal(a.heroRole,'marya');assert.equal(a.restored,false);}
}
await page.locator('[data-engine="phaser"]').tap();await wait('phaser');assert.deepEqual(errors,[]);
// Exercise the actual PlayCanvas adapter with an asymmetric RGBA diagnostic frame.
// Use the rendered canvas screenshot rather than testing only source texture pixels.
const probe=await context.newPage();await probe.setViewportSize({width:960,height:540});const probeErrors=[];probe.on('pageerror',e=>probeErrors.push(String(e)));
try{
 await probe.route('**/lab/orientation-probe.html',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0}canvas{display:block;width:960px;height:540px}</style><canvas id="probe" width="960" height="540"></canvas><script type="module">
 import {makeVillageRenderer} from './village-renderers.mjs';
 const sprite=document.createElement('canvas');sprite.width=sprite.height=256;const g=sprite.getContext('2d');
 g.fillStyle='#ff0000';g.fillRect(22,22,82,66);g.fillStyle='#ff00ff';g.fillRect(152,22,82,66);g.fillStyle='#0000ff';g.fillRect(84,166,88,66);
 const r=await makeVillageRenderer('playcanvas',document.getElementById('probe'),{frameCanvas:()=>sprite});
 const f={layout:{key:'orientation-probe',scene:'arena',restored:false,props:[],ground:[]},actors:[{id:'probe',key:'probe',x:0,y:.08,z:0,sizeX:3.88,sizeY:3.88,anchorY:238/256}],effects:[],time:0};
 let frames=0;function draw(){r.draw(f);frames++;window.probeFrames=frames;requestAnimationFrame(draw);}requestAnimationFrame(draw);
 </script>`}));
 await probe.goto('http://127.0.0.1:8000/lab/orientation-probe.html');
 await probe.waitForFunction(()=>window.probeFrames>=12,{},{timeout:35000});
 const screenshot=await probe.locator('#probe').screenshot({scale:'css',path:'evidence/playcanvas-orientation.png'});
 const p=await probe.evaluate(async data=>{const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height;const g=cv.getContext('2d');g.drawImage(img,0,0);const a=g.getImageData(0,0,cv.width,cv.height).data;
 const c={red:{n:0,x:0,y:0},magenta:{n:0,x:0,y:0},blue:{n:0,x:0,y:0}};for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){const i=(y*cv.width+x)*4,r=a[i],gg=a[i+1],b=a[i+2];const key=r>110&&r>gg+60&&r>b+60?'red':r>110&&b>110&&r>gg+60&&b>gg+60?'magenta':b>110&&b>gg+60&&b>r+60?'blue':null;if(key){const v=c[key];v.n++;v.x+=x;v.y+=y;}}
 for(const v of Object.values(c)){if(v.n){v.x/=v.n;v.y/=v.n;}}return c;},screenshot.toString('base64'));
 console.log('PlayCanvas rendered orientation markers:',JSON.stringify(p));
 for(const v of Object.values(p))assert.ok(v.n>50,'marker visible');
 assert.ok(p.red.y+25<p.blue.y&&p.magenta.y+25<p.blue.y,'sprite top must be above bottom');
 assert.ok(p.red.x+20<p.magenta.x,'sprite left must stay left');assert.deepEqual(probeErrors,[]);
}finally{await probe.close();}
await context.close();}finally{await browser.close();}
