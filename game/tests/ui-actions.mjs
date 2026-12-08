// Real R5 navigation. Helpers only click visible controls and inspect read-only state.
export async function uiSettled(page) {
  await page.waitForFunction(()=>window.restoreGame?.snapshot().ready&&!window.restoreGame.snapshot().saving);
}
export async function openHero(page,hero) {
  await uiSettled(page);
  if(await page.locator('#collection-panel').isVisible())await page.locator('#collection-close').click();
  await page.locator('#collection-open').click();
  await page.locator(`[data-ui="detail:${hero}"]`).click();
}
export async function chooseCostume(page,hero,costume) {
  await openHero(page,hero);await page.locator('#costume-'+hero).selectOption(costume);
}
export async function chooseEquipment(page,hero,item) {
  await openHero(page,hero);await page.locator('[data-ui="go:equipment"]').click();
  await page.locator(`[data-ui="pick:${item}"]`).click();
  // Selecting the current item is a no-op; an actual replacement requires confirmation.
  if(await page.locator('#equip-confirm').isEnabled())await page.locator('#equip-confirm').click();
}
export async function openParty(page) {
  await uiSettled(page);
  if(await page.locator('#collection-panel').isVisible())await page.locator('#collection-close').click();
  await page.locator('#party-open').click();
}
export async function receiveKit(page) {
  await openHero(page,'vanguard');await page.locator('[data-ui="go:equipment"]').click();
  await page.locator('#receive-combat-kit').click();
}
