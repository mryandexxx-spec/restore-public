import assert from 'node:assert/strict';

/** Structure and bounds of the lossless WebP delivery format. Pixel equality to
 * the original sources is recorded separately in public/image-encoding.json.
 */
export function imageInfo(bytes, id = '') {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', 'Invalid image container: ' + id);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, 'Truncated WebP: ' + id);
  let header;
  for (let offset = 12; offset < bytes.length;) {
    assert.ok(offset + 8 <= bytes.length);
    const tag = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), data = offset + 8;
    assert.ok(data + size <= bytes.length);
    if (tag === 'VP8L') {
      assert.equal(bytes[data], 0x2f, 'Invalid lossless bitstream');
      const bits = bytes.readUInt32LE(data + 1);
      assert.equal(bits >>> 29, 0, 'Unknown lossless version');
      header = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: !!(bits & (1 << 28)) };
    }
    assert.notEqual(tag, 'VP8 ', 'Lossy art is outside OPT1 scope');
    offset = data + size + (size & 1);
  }
  assert.ok(header, 'Lossless image header missing: ' + id);
  return header;
}
