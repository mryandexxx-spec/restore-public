import type Phaser from 'phaser';

/** Original RGBA atlas. Frames crop the native pixels; no offline repaint/repack. */
export const LANDSCAPE_TEXTURE = 'world-landscape-kit';
export const LANDSCAPE_FRAMES = [
  {id:'moss', x:0, y:200, width:414, height:245, anchorX:.5, anchorY:.5},
  {id:'litter', x:425, y:200, width:405, height:245, anchorX:.5, anchorY:.5},
  {id:'earth', x:840, y:200, width:414, height:245, anchorX:.5, anchorY:.5},
  {id:'sapling', x:40, y:655, width:320, height:480, anchorX:.49, anchorY:.951},
  {id:'thicket', x:415, y:775, width:400, height:310, anchorX:.5, anchorY:.903},
  {id:'stump', x:845, y:815, width:400, height:275, anchorX:.51, anchorY:.887}
] as const;
export type LandscapeFrameId = typeof LANDSCAPE_FRAMES[number]['id'];
export function landscapeFrame(id:LandscapeFrameId) { return LANDSCAPE_FRAMES.find(frame=>frame.id===id)!; }
export function registerLandscapeFrames(scene:Phaser.Scene):void {
  if(!scene.textures.exists(LANDSCAPE_TEXTURE))throw new Error('Landscape atlas is not loaded');
  const texture=scene.textures.get(LANDSCAPE_TEXTURE);
  for(const frame of LANDSCAPE_FRAMES)if(!texture.has(frame.id)) {
    if(!texture.add(frame.id,0,frame.x,frame.y,frame.width,frame.height))throw new Error('Cannot register landscape frame: '+frame.id);
  }
}
