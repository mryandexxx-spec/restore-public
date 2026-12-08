import assert from 'node:assert/strict';

/** Read the label from the running document; never ask a network manifest to
 * tell an old offline application what version it should pretend to be. */
export async function assertReleaseLabel(page,source,{settings=false}={}){
 const short=source.sourceSha.slice(0,7),expected=`v${source.appVersion} · ${short}`;
 assert.equal(await page.locator('#release-label').textContent(),expected);
 const label=await page.locator('#release-label').boundingBox(),menu=await page.locator('#settings-open').boundingBox(),viewport=page.viewportSize();
 assert.ok(label&&label.width>0&&label.height>0,'Version label is hidden');
 assert.ok(label.x>=0&&label.y>=0&&label.x+label.width<=viewport.width&&label.y+label.height<=viewport.height,'Version label escapes the viewport');
 assert.ok(!menu||label.x+label.width<=menu.x||label.y+label.height<=menu.y,'Version label overlaps Settings');
 if(settings)assert.equal(await page.locator('#build-label').textContent(),`Версия ${source.appVersion} · сборка ${short}`);
 return{text:expected,viewport,bounds:label};
}
