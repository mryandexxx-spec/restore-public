import {fileURLToPath} from 'node:url';
export default {
  root:fileURLToPath(new URL('.',import.meta.url)),
  resolve:{alias:{phaser:fileURLToPath(new URL('../../game/node_modules/phaser/dist/phaser.esm.js',import.meta.url))}},
  define:{'import.meta.env.BASE_URL':JSON.stringify('./')},
  build:{target:'es2022',assetsInlineLimit:0,cssCodeSplit:false,rolldownOptions:{output:{codeSplitting:false}}},
};
