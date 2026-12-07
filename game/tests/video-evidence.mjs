import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = join(packageRoot, 'evidence');
const playwrightVersion = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')).devDependencies.playwright;
const MAX_BYTES = 3_000_000, MAX_DURATION_MS = 18_000, MAX_CAPTURE_MS = 16_000, FPS = 25;
const sessions = new WeakMap(), activePages = new WeakSet();

// Read the finalized WebM header only. Duration uses TimestampScale; dimensions
// come from the video track. No decoder, transcode, external binary or dependency.
// Element IDs: https://www.matroska.org/technical/elements.html
export function webmMetadata(bytes) {
  const vint = (at, limit, size) => {
    assert.ok(at < limit && bytes[at] !== 0, 'Invalid WebM variable integer');
    let length = 1, marker = 0x80;
    while (!(bytes[at] & marker)) { marker >>= 1; length++; }
    assert.ok(length <= (size ? 8 : 4) && at + length <= limit, 'Truncated WebM element');
    let value = size ? bytes[at] & (marker - 1) : bytes[at];
    let unknown = size && value === marker - 1;
    for (let i = 1; i < length; i++) { value = value * 256 + bytes[at + i]; unknown = unknown && bytes[at + i] === 255; }
    assert.ok(unknown || Number.isSafeInteger(value), 'Oversized WebM element');
    return { value, length, unknown };
  };
  const children = (from, limit) => {
    const result = [];
    for (let at = from; at < limit;) {
      const id = vint(at, limit, false), size = vint(at + id.length, limit, true);
      const start = at + id.length + size.length, end = size.unknown ? limit : start + size.value;
      assert.ok(end >= start && end <= limit, 'WebM element exceeds file bounds');
      result.push({ id: id.value, start, end }); at = end;
    }
    return result;
  };
  const uint = element => {
    assert.ok(element && element.end - element.start >= 1 && element.end - element.start <= 8, 'Missing WebM integer');
    let value = 0;
    for (let at = element.start; at < element.end; at++) value = value * 256 + bytes[at];
    assert.ok(Number.isSafeInteger(value), 'Oversized WebM integer'); return value;
  };
  const top = children(0, bytes.length);
  assert.equal(top[0]?.id, 0x1a45dfa3, 'Motion recording is not EBML/WebM');
  const segment = top.find(element => element.id === 0x18538067);
  assert.ok(segment, 'WebM Segment missing');
  const elements = children(segment.start, segment.end), info = elements.find(element => element.id === 0x1549a966);
  assert.ok(info, 'Finalized WebM Info missing');
  const fields = children(info.start, info.end), duration = fields.find(element => element.id === 0x4489);
  const scale = fields.find(element => element.id === 0x2ad7b1);
  assert.ok(duration && [4, 8].includes(duration.end - duration.start), 'Finalized WebM Duration missing');
  const ticks = duration.end - duration.start === 8 ? bytes.readDoubleBE(duration.start) : bytes.readFloatBE(duration.start);
  const durationMs = ticks * (scale ? uint(scale) : 1_000_000) / 1_000_000;
  const tracks = elements.find(element => element.id === 0x1654ae6b);
  assert.ok(tracks, 'WebM Tracks missing');
  const videos = [];
  for (const track of children(tracks.start, tracks.end).filter(element => element.id === 0xae)) {
    const fields = children(track.start, track.end);
    if (uint(fields.find(element => element.id === 0x83)) !== 1) continue;
    const video = fields.find(element => element.id === 0xe0), codec = fields.find(element => element.id === 0x86);
    assert.ok(video && codec, 'WebM video track incomplete');
    const dimensions = children(video.start, video.end);
    videos.push({ width: uint(dimensions.find(element => element.id === 0xb0)), height: uint(dimensions.find(element => element.id === 0xba)), codec: bytes.toString('utf8', codec.start, codec.end) });
  }
  assert.equal(videos.length, 1, 'Expected one continuous video track');
  assert.ok(Number.isFinite(durationMs) && durationMs > 0, 'Invalid encoded motion duration');
  const frames = elements.filter(e=>e.id===0x1f43b675).reduce((sum,cluster)=>sum+children(cluster.start,cluster.end).filter(e=>e.id===0xa3||e.id===0xa0).length,0);
  assert.ok(frames>0, 'Video frame blocks missing');
  return { ...videos[0], durationMs, frames };
}

function stopRecording(session) {
  if (!session.stopPromise) {
    session.stopRequestedAt = Date.now();
    session.stopPromise = session.page.screencast.stop();
    // The watchdog may request stop before the caller reaches its finally block.
    // Retain a possible error for finishMotionVideo without an unhandled rejection.
    session.stopPromise.catch(() => {});
  }
  return session.stopPromise;
}

/** Record a short segment of the existing journey. Do not combine with recordVideo. */
export async function beginMotionVideo(page, { name, size = { width: 956, height: 956 } }) {
  assert.ok(typeof name === 'string' && /^[a-z0-9][a-z0-9-]*(?:\.webm)?$/.test(name), 'Invalid motion evidence name');
  assert.ok(page.screencast && typeof page.screencast.start === 'function' && typeof page.screencast.stop === 'function', 'Pinned Playwright screencast API is unavailable');
  assert.equal(page.video(), null, 'Use segment recording without context recordVideo');
  assert.ok(!activePages.has(page), 'A motion segment is already recording on this page');
  const viewport = page.viewportSize();
  assert.ok(viewport && [size.width, size.height].every(value => Number.isInteger(value) && value > 0 && value <= 956), 'Invalid motion recording dimensions');
  assert.ok(size.width >= viewport.width && size.height >= viewport.height, 'Motion evidence must preserve the viewport pixels');
  const file = name.endsWith('.webm') ? name : name + '.webm', path = join(evidenceRoot, file);
  mkdirSync(evidenceRoot, { recursive: true });
  assert.ok(!existsSync(path), 'Motion evidence filename already exists: ' + file);
  const session = { page, file, path, size: { ...size }, viewport: { ...viewport }, startedAt: Date.now(), stopPromise: null, finishPromise: null, limitReached: false };
  activePages.add(page);
  try {
    await page.screencast.start({ path, size: session.size, fps: FPS });
    session.readyAt = Date.now();
  } catch (error) {
    activePages.delete(page);
    try { await page.screencast.stop(); } catch { /* Preserve the original start failure. */ }
    try { rmSync(path, { force: true }); } catch { /* Cleanup must not replace the recording failure. */ }
    throw error;
  }
  const handle = { file, startedAt: new Date(session.startedAt).toISOString() };
  session.watchdog = setTimeout(() => { session.limitReached = true; stopRecording(session); }, MAX_CAPTURE_MS);
  session.watchdog.unref(); sessions.set(handle, session); return handle;
}

/** Stop before closing the page. Errors are fatal unless preserving an earlier journey failure. */
export function finishMotionVideo(handle) {
  const session = sessions.get(handle);
  assert.ok(session, 'Unknown motion recording handle');
  if (session.finishPromise) return session.finishPromise;
  session.finishPromise = (async () => {
    clearTimeout(session.watchdog);
    try {
      await stopRecording(session);
      const finishedAt = Date.now();
      assert.ok(!session.limitReached, 'Motion segment exceeded its 16-second capture window');
      const bytes = statSync(session.path).size;
      assert.ok(bytes > 0 && bytes <= MAX_BYTES, 'Motion clip byte budget exceeded: ' + bytes + ' / ' + MAX_BYTES);
      const contents = readFileSync(session.path), encoded = webmMetadata(contents);
      assert.ok(encoded.durationMs <= MAX_DURATION_MS, 'Motion clip duration exceeded: ' + encoded.durationMs + ' / ' + MAX_DURATION_MS + 'ms');
      assert.equal(encoded.width, session.size.width); assert.equal(encoded.height, session.size.height);
      assert.equal(encoded.codec, 'V_VP9', 'Pinned Playwright video codec changed');
      return {
        file: session.file, bytes, sha256: createHash('sha256').update(contents).digest('hex'),
        playwrightVersion, api: 'page.screencast.start/stop', apiSince: '1.59', fpsOptionSince: '1.64', requestedFps: FPS,
        viewport: session.viewport, requestedSize: session.size, encoded,
        timing: {
          startedAt: new Date(session.startedAt).toISOString(), readyAt: new Date(session.readyAt).toISOString(),
          stopRequestedAt: new Date(session.stopRequestedAt).toISOString(), finishedAt: new Date(finishedAt).toISOString(),
          elapsedMs: session.stopRequestedAt - session.startedAt,
          description: 'Continuous real-time page recording; encoded duration includes the native Playwright final-frame hold.',
        },
        limits: { maxBytes: MAX_BYTES, maxDurationMs: MAX_DURATION_MS, maxCaptureMs: MAX_CAPTURE_MS },
        source: 'https://github.com/microsoft/playwright/blob/v' + playwrightVersion + '/docs/src/api/class-screencast.md',
      };
    } catch (error) {
      try { rmSync(session.path, { force: true }); } catch { /* Preserve the causal recording/validation error. */ }
      throw error;
    } finally { activePages.delete(session.page); }
  })();
  return session.finishPromise;
}
