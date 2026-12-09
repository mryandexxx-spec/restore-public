import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { webmMetadata } from '../tests/video-evidence.mjs';

/** Review encoding only. All native frames, timing and viewport dimensions stay;
 * frame colors use lossy review encoding. Gameplay/tests, exact stills, source
 * assets and the new combat recordings remain unchanged. */
export async function encodeWalkReviews(root = 'evidence') {
  const reportPath = join(root, 'game-webkit-smoke.json');
  if (!existsSync(reportPath)) return;
  const report = JSON.parse(readFileSync(reportPath));
  const videos = Object.values(report.observations?.motionVideo ?? {});
  if (!videos.length) return;
  const require = createRequire(import.meta.url), packageRoot = dirname(require.resolve('playwright-core/package.json'));
  assert.equal(JSON.parse(readFileSync(join(packageRoot, 'package.json'))).version, '1.65.2');
  // Audited internal locator in this exact pin, using the FFmpeg already installed
  // for native recordings. No system binary, new download or runtime dependency.
  const { registry } = await import(join(packageRoot, 'lib/coreBundle.js'));
  const ffmpeg = registry.registry.findExecutable('ffmpeg').executablePathOrDie('javascript');
  const hash = data => createHash('sha256').update(data).digest('hex');
  for (const video of videos) {
    if (video.reviewEncoding) continue;
    assert.match(video.file, /^game-motion-guardian(?:-variant)?-(?:landscape|portrait)\.webm$/);
    const path = join(root, video.file), native = readFileSync(path), before = webmMetadata(native);
    assert.equal(hash(native), video.sha256, 'Native video provenance mismatch');
    const temp = mkdtempSync(join(tmpdir(), 'restore-review-video-'));
    const input = join(temp, 'native.webm'), output = join(temp, 'review.webm');
    writeFileSync(input, native);
    execFileSync(ffmpeg, ['-loglevel','error','-i',input,'-an','-vsync','0','-c:v','libvpx-vp9','-b:v','0','-crf','36',
      '-deadline','good','-cpu-used','4','-row-mt','1','-threads','2','-lag-in-frames','0','-pix_fmt','yuv420p','-y',output]);
    const encoded = readFileSync(output), after = webmMetadata(encoded);
    assert.equal(after.width,before.width); assert.equal(after.height,before.height); assert.equal(after.codec,before.codec);
    assert.equal(after.frames,before.frames,'Review encoding dropped video frames');
    assert.ok(Math.abs(after.durationMs-before.durationMs)<1,'Review encoding changed timing');
    assert.ok(encoded.length<native.length,'Review encoding failed to reduce size');
    video.reviewEncoding = { nativeBytes:native.length,nativeSha256:video.sha256,nativeEncoded:before,
      encoder:'Playwright 1.65.2 bundled FFmpeg / VP9 CRF36',lossy:true,allFramesRetained:true,viewportUnchanged:true,timingUnchanged:true };
    video.bytes=encoded.length; video.sha256=hash(encoded); video.encoded=after;
    copyFileSync(output,path);
    console.log(JSON.stringify({video:video.file,nativeBytes:native.length,reviewBytes:encoded.length,frames:after.frames}));
  }
  writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
}

/** Same full-frame review contract for creature and direct-combat references.
 * Native receipt/hash remains in the report. Source/runtime art never changes.
 */
export async function encodeCombatReviews(root = 'evidence') {
 for (const reportName of ['creature-smoke.json', 'direct-combat.json']) {
  const reportPath=join(root,reportName);if(!existsSync(reportPath))continue;
  const report=JSON.parse(readFileSync(reportPath));
  const videos=reportName==='creature-smoke.json'?(report.videos??[]):(report.motion?[report.motion]:[]);if(!videos.length)continue;
  const require=createRequire(import.meta.url),packageRoot=dirname(require.resolve('playwright-core/package.json'));
  assert.equal(JSON.parse(readFileSync(join(packageRoot,'package.json'))).version,'1.65.2');
  const {registry}=await import(join(packageRoot,'lib/coreBundle.js'));
  const ffmpeg=registry.registry.findExecutable('ffmpeg').executablePathOrDie('javascript');
  const hash=data=>createHash('sha256').update(data).digest('hex');
  for(const video of videos){
    if(video.reviewEncoding)continue;
    assert.match(video.file,reportName==='creature-smoke.json'?/^creature-motion-(?:landscape|portrait)\.webm$/:/^direct-combat-motion\.webm$/);
    const path=join(root,video.file),native=readFileSync(path),before=webmMetadata(native);
    assert.equal(hash(native),video.sha256,'Native creature video provenance mismatch');
    const temp=mkdtempSync(join(tmpdir(),'restore-creature-review-')),input=join(temp,'native.webm'),output=join(temp,'review.webm');
    writeFileSync(input,native);
    execFileSync(ffmpeg,['-loglevel','error','-i',input,'-an','-vsync','0','-c:v','libvpx-vp9','-b:v','0','-crf','36',
      '-deadline','good','-cpu-used','4','-row-mt','1','-threads','2','-lag-in-frames','0','-pix_fmt','yuv420p','-y',output]);
    const encoded=readFileSync(output),after=webmMetadata(encoded);
    assert.equal(after.width,before.width);assert.equal(after.height,before.height);assert.equal(after.codec,before.codec);
    assert.equal(after.frames,before.frames,'Creature review encoding dropped frames');
    assert.ok(Math.abs(after.durationMs-before.durationMs)<1,'Creature review timing changed');
    assert.ok(encoded.length<native.length,'Creature review encoding did not reduce bytes');
    video.reviewEncoding={nativeBytes:native.length,nativeSha256:video.sha256,nativeEncoded:before,
      encoder:'Playwright 1.65.2 bundled FFmpeg / VP9 CRF36',lossy:true,allFramesRetained:true,viewportUnchanged:true,timingUnchanged:true};
    video.bytes=encoded.length;video.sha256=hash(encoded);video.encoded=after;copyFileSync(output,path);
    console.log(JSON.stringify({video:video.file,nativeBytes:native.length,reviewBytes:encoded.length,frames:after.frames}));
  }
  writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
 }
}
