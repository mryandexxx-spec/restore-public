/** The first native installation reloads once to acquire its controlling worker. */
export async function waitForControlledBoot(page, timeout) {
  await page.waitForFunction(() => {
    const state = window.restoreGame?.snapshot();
    return state?.error || (state?.ready && navigator.serviceWorker.controller);
  }, undefined, { timeout });
}
