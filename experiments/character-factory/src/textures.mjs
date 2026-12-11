import {decodePng} from '../vendor/rigby/src/mcp/png.js';

// Bounds and landmarks refer to the unscaled 1254 px source studies.
function crop(image, box, trim = false) {
  let [left, top, right, bottom] = box.map(value => Math.round(value * image.width / 1254));
  if (trim) {
    let x0 = right, y0 = bottom, x1 = left, y1 = top;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] < 32) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x1 < x0) throw Error('Empty sprite in master');
    [left, top, right, bottom] = [x0, y0, x1 + 1, y1 + 1];
  }
  const width = right - left, height = bottom - top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const start = ((y + top) * image.width + left) * 4;
    data.set(image.data.subarray(start, start + width * 4), y * width * 4);
  }
  return {width, height, data};
}

export function extractTextures(partsBytes, studyBytes) {
  const parts = decodePng(partsBytes), study = decodePng(studyBytes);
  const names = [null,null,null,'arm_far','arm_near','leg_far','leg_near','hand_far',
    'hand_near','hand_open','sword','bow','staff','arrow'];
  const textures = new Map();
  names.forEach((name, i) => {
    if (!name) return;
    const x = i % 4, y = Math.floor(i / 4), cell = 1254 / 4;
    textures.set(name, crop(parts, [x*cell,y*cell,(x+1)*cell,(y+1)*cell], true));
  });
  // The ochre sleeve uses the same painted folds and embroidered bands.
  // Change only the cool fabric, preserving the rust-colored embroidery.
  for (const name of ['arm_near','arm_far']) {
    const source=textures.get(name), data=new Uint8ClampedArray(source.data);
    for(let i=0; i<data.length; i+=4) {
      const r=data[i], g=data[i+1], b=data[i+2];
      const blend=Math.max(0, Math.min(1, (g-r+4)/9));
      const luminance=.25*r+.55*g+.20*b;
      data[i]=r+blend*(luminance*1.50-r);
      data[i+1]=g+blend*(luminance*1.06-g);
      data[i+2]=b+blend*(luminance*.65-b);
    }
    textures.set(name+'_ochre',{width:source.width,height:source.height,data});
  }
  // Keep the same margins across outfits. Head, neck, belt and tunic hem are continuous.
  textures.set('core', crop(study, [435,55,797,770]));
  textures.set('core_ochre', crop(study, [827,55,1189,770]));
  textures.set('grip_near', crop(study, [96,918,537,1224]));
  textures.set('grip_far', crop(study, [692,918,1148,1224]));
  textures.set('thread', {width:1,height:1,data:Uint8ClampedArray.from([226,218,191,255])});
  return textures;
}
