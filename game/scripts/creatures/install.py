"""Install a reviewed deterministic export. Not called by runtime or CI."""
import argparse,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
PREFIX='''// Generated offline from registered painted masters. See art-masters/creatures.
interface CreatureData {
 schema:number;cell:number;wolfOrigin:number[];headRoot:number[];
 assets:{key:string;file:string;sha256:string;bytes:number;width:number;height:number}[];
 frames:{id:number;key:string;x:number;y:number;width:number;height:number;mask:number[];skull?:{x:number;y:number}}[];
 clips:Record<string,{indices:number[];fps:number;loop:boolean;event:number|null}>;
 wolfAssets:string[];dragonAssets:string[];
}
export const creatureData:CreatureData = '''
parser=argparse.ArgumentParser();parser.add_argument('export',type=Path);args=parser.parse_args()
manifest=(args.export/'manifest.json').read_text();data=json.loads(manifest)
dest=ROOT/'public/creatures';dest.mkdir(parents=True,exist_ok=True)
for p in dest.glob('creature-*.webp'):p.unlink()
for a in data['assets']:shutil.copyfile(args.export/Path(a['file']).name,dest/Path(a['file']).name)
shutil.copyfile(args.export/'export-receipt.json',ROOT/'art-masters/creatures/export-receipt.json')
(ROOT/'src/creature-data.ts').write_text(PREFIX+manifest.strip()+';\n')
