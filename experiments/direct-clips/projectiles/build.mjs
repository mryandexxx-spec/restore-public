import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),actor=JSON.parse(fs.readFileSync(path.join(root,'actor.json'),'utf8'));
const assets={};for(const action of ['bow','cast'])assets[action]='data:image/webp;base64,'+fs.readFileSync(path.join(root,'assets',action+'.webp')).toString('base64');
const local=path.join(root,'../assets/landscape-kit.png'),land=fs.existsSync(local)?local:path.join(root,'../../../game/public/world/landscape-kit.png');assets.landscape='data:image/png;base64,'+fs.readFileSync(land).toString('base64');
const html=fs.readFileSync(path.join(root,'template.html'),'utf8').replace('__ACTOR__',JSON.stringify(actor)).replace('__ASSETS__',JSON.stringify(assets)).replace('__CORE__',fs.readFileSync(path.join(root,'core.mjs'),'utf8').replaceAll('export ','')).replace('__APP__',fs.readFileSync(path.join(root,'app.js'),'utf8'));
const out=path.join(root,'RESTORE-07-projectiles.html');fs.writeFileSync(out,html);console.log(JSON.stringify({bytes:Buffer.byteLength(html),sha256:crypto.createHash('sha256').update(html).digest('hex')}));
