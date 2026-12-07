"""Extract and anonymise one annotated stride. Optional rebuild dependency: c3d==0.6.0."""
import argparse
import hashlib
import json
from pathlib import Path
import c3d
import numpy as np

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('trial', type=Path)
    parser.add_argument('output', type=Path)
    options = parser.parse_args()
    with options.trial.open('rb') as stream:
        r = c3d.Reader(stream)
        labels = [x.strip().split(':')[-1] for x in r.point_labels]
        events = sorted((round(float(t[1]), 3), s.strip(), e.strip())
                        for t,s,e in zip(r.get('EVENT:TIMES').float_array,
                                         r.get('EVENT:CONTEXTS').string_array,
                                         r.get('EVENT:LABELS').string_array))
        rate = float(r.point_rate)
        # C3D frame 1 is time zero, event timestamps use seconds.
        strikes = [t for t,s,e in events if s=='Right' and e=='Foot Strike']
        if len(strikes)!=2:
            raise ValueError('This recipe is registered to the two right-foot strikes of trial 125 (1).')
        samples = np.stack([p for _,p,_ in r.read_frames()])
        sample_times = (np.arange(len(samples)) + r.first_frame - 1) / rate
    sample_at = np.linspace(*strikes, 25)
    markers = {}
    for side in ['R','L']:
        for name in ['ASI','PSI','FEO','TIO','HEE','TOE','SHO','ELB','WRA','WRB']:
            label = side+name
            points = samples[:,labels.index(label)]
            mask = points[:,3]>=0
            if not np.all(mask[(sample_times>=strikes[0]-.01)&(sample_times<=strikes[1]+.01)]):
                raise ValueError('Missing marker '+label)
            markers[label] = np.round(np.stack([np.interp(sample_at,sample_times,points[:,k]) for k in range(3)],axis=1),3).tolist()
    record = dict(dataset='Van Criekinge, Saeys, Truijen, Vereeck, Sloot & Hallemans (2023), doi:10.6084/m9.figshare.24192480.v1',
        license='CC0-1.0', member='138_HealthyPiG_10.05/SUBJ125/SUBJ125 (1).c3d',
        sha256=hashlib.sha256(options.trial.read_bytes()).hexdigest(), sourceHz=rate,units='mm',strikes=strikes,
        events=[list(row) for row in events], markers=markers)
    options.output.write_text(json.dumps(record,separators=(',',':'))+'\n')
if __name__=='__main__':
    main()
