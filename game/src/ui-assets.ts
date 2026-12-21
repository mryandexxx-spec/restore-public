// Approved R5 production derivatives; see docs/ui-factory.md.
import { heroPortraits } from './hero-atlases.js';
export const scoutStrip = {
  key:'bestiary-scout',file:'actors/bestiary-scout.webp',width:2048,height:256,bytes:104568,
  sha256:'8fe7a7469fe3dbc47736e44cfe111f0c6cb1b8a7b05ab0fbad036a4b7965e08b'
};
export const UI_ART = {
  outfits:'ui/outfits-4ca8b7d695d8.webp',
  valley:'ui/valley-273a2e66a393.webp',
  'bestiary-scout':scoutStrip.file,
  'portrait-dobrynya': heroPortraits.dobrynya.file,
  'portrait-vasilisa': heroPortraits.vasilisa.file,
  "r4-hero-arch": "ui/r4-hero-arch-74ef8ec1c18d.png",
  "r5-title": "ui/r5-title-785804897cfd.png",
  "r5-action": "ui/r5-action-a62adb2e6e6a.png",
  "r5-woven": "ui/r5-woven-56cbb3f62e37.png",
  "r5-paper": "ui/r5-paper-a643bd26489d.png",
  "r5-shield": "ui/r5-shield-9f564aaf32b9.png",
  "r5-seal": "ui/r5-seal-1c4ae10909a5.png",
  "r5-page": "ui/r5-page-71ee907f0d4b.png",
  "portrait-vanguard": "ui/portrait-vanguard-2196d3dde71c.webp",
  "detail-vanguard": "ui/detail-vanguard-5152f8b55d67.webp",
  "portrait-ranger": "ui/portrait-ranger-84c73d6c1143.webp",
  "portrait-warden": "ui/portrait-warden-53b3fbf7e6ba.webp",
  "portrait-ivan": "ui/portrait-ivan-5a703d79a94f.webp",
  "detail-ivan": "ui/detail-ivan-c1399ccec453.webp",
  "portrait-yaga": "ui/portrait-yaga-27df55f7bd3e.webp",
  "detail-yaga": "ui/detail-yaga-1393beea163b.webp",
  "sentinel": "ui/sentinel-9a891fd92e69.webp",
  "symbols": "ui/symbols-a7b22379bbbd.svg"
} as const;
