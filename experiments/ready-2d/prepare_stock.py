"""Read the vendor archive; retain authored timing and one common image origin."""
import argparse, collections, hashlib, io, json, zipfile
from pathlib import Path
import xml.etree.ElementTree as ET
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('archive', type=Path)
args = parser.parse_args()
root = Path(__file__).parent
assets = root / 'assets'
assets.mkdir(exist_ok=True)
archive = zipfile.ZipFile(args.archive)
directions = ['Front', 'Back', 'Left_Side', 'Right_Side']
actions = ['Idle', 'Walk', 'Run', 'Attack_1']
crop = (0, 0, 1100, 1100)
cell = 160
manifest = {'archiveSha256': hashlib.file_digest(args.archive.open('rb'), 'sha256').hexdigest(),
            'archiveBytes': args.archive.stat().st_size, 'archiveEntries': len(archive.infolist()),
            'license': 'https://craftpix.net/file-licenses/', 'source': 'https://craftpix.net/freebies/free-warrior-4-direction-character-sprites/',
            'publicGameSha': '9ced72f02f2aea046015acfe04c72b92d88a4524',
            'processing': {'crop': crop, 'cell': cell, 'pivotSource': [550, 850], 'pivotCell': [80, 850 * 160 / 1100],
                           'perFrameRecentering': False, 'retiming': False}, 'sheets': {}, 'scml': []}
for direction in directions:
    scml_name = f'Warrior_animations/{direction}/Vector Parts/Animations.scml'
    source = ET.fromstring(archive.read(scml_name))
    timings = {a.get('name'): int(a.get('length')) for a in source.findall('.//animation')}
    nonlinear = {a.get('name'): dict(collections.Counter(k.get('curve_type') for k in a.iter('key') if k.get('curve_type', 'linear') != 'linear'))
                 for a in source.findall('.//animation') if any(k.get('curve_type', 'linear') != 'linear' for k in a.iter('key'))}
    referenced = [scml_name.rsplit('/', 1)[0] + '/' + f.get('name') for f in source.findall('folder/file')]
    assert all(n in archive.namelist() for n in referenced)
    manifest['scml'].append({'file': scml_name, 'timingsMs': timings, 'nonlinearActions': nonlinear, 'referencedImages': len(referenced), 'missingImages': 0})
    for look in [1, 2]:
        frames, states = [], {}
        for action in actions:
            prefix = f'Warrior_animations/{direction}/PNG Sequences/Warrior_clothes_{look}/{action}/'
            names = sorted(n for n in archive.namelist() if n.startswith(prefix) and n.endswith('.png'))
            assert names
            states[action] = {'start': len(frames), 'count': len(names), 'durationMs': timings[action], 'fps': len(names) * 1000 / timings[action]}
            for name in names:
                original = Image.open(io.BytesIO(archive.read(name))).convert('RGBA')
                assert original.size == (1100, 1100)
                box = original.getbbox()
                assert box and box[0] >= crop[0] and box[1] >= crop[1] and box[2] <= crop[2] and box[3] <= crop[3], (name, box)
                frames.append(original.crop(crop).resize((cell, cell), Image.Resampling.LANCZOS))
        sheet = Image.new('RGBA', (15 * cell, ((len(frames) + 14) // 15) * cell))
        for i, frame in enumerate(frames):
            sheet.paste(frame, ((i % 15) * cell, (i // 15) * cell))
        key = f'{direction}-{look}'
        destination = assets / f'{key}.png'
        sheet.save(destination, optimize=True)
        manifest['sheets'][key] = {'file': destination.name, 'frames': len(frames), 'states': states, 'width': sheet.width, 'height': sheet.height,
                                   'bytes': destination.stat().st_size, 'sha256': hashlib.sha256(destination.read_bytes()).hexdigest()}
manifest['runtimeTextureBytesRGBA'] = sum(s['width'] * s['height'] * 4 for s in manifest['sheets'].values())
(root / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
# Preserve editable PNG parts and exact SCML, without unrelated UI, fonts or vector artwork.
with zipfile.ZipFile(root / 'editable-source.zip', 'w', compression=zipfile.ZIP_DEFLATED) as checkpoint:
    for name in archive.namelist():
        if name.endswith('.scml') or (name.endswith('.png') and '/PNG Sequences/' not in name and not name.startswith('popup/')) or name == 'TXT/license.txt':
            checkpoint.writestr(name, archive.read(name))
    checkpoint.writestr('provenance.json', json.dumps(manifest, ensure_ascii=False, indent=2))
print(json.dumps({'frames': sum(s['frames'] for s in manifest['sheets'].values()), 'atlasBytes': sum(s['bytes'] for s in manifest['sheets'].values()),
                  'runtimeTextureBytesRGBA': manifest['runtimeTextureBytesRGBA'], 'editableSourceBytes': (root / 'editable-source.zip').stat().st_size}))
