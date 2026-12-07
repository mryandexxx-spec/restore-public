"""Phase-register the two photographic views and retarget them to an in-place walk."""
import json
from pathlib import Path
import numpy as np

DATA = json.loads((Path(__file__).with_name('landmarks.json')).read_text())
FPS = 24
SUPPORT = 15 / FPS
GROUND_Y = 295
BOOT_LENGTH = 26.0
CONTACT = {'near': 3, 'far': 7}
SIDE = [dict(zip(DATA['labels'], np.array(row, float))) for row in DATA['poses']]
FRONT = [dict(zip(DATA['frontLandmarks']['labels'], np.array(row, float)))
         for row in DATA['frontLandmarks']['poses']]


def cyclic(values, t):
    """Periodic cubic interpolation through the measured samples."""
    index, u = divmod((t % 1) * len(values), 1)
    k = int(index)
    a, b, c, d = (values[(k+i) % len(values)] for i in (-1, 0, 1, 2))
    return b + .5*u*((c-a) + u*(2*a-5*b+4*c-d + u*(3*b-3*c+d-a)))


def smooth_profile(t, times, values):
    i = max(0, min(len(times)-2, np.searchsorted(times, t, side='right')-1))
    u = (t-times[i])/(times[i+1]-times[i])
    return values[i] + u*u*(3-2*u)*(values[i+1]-values[i])


def measured_cycle():
    # The same anatomical event starts each half comparison. Work in a local
    # camera coordinate system before introducing the near/far drawing offsets.
    result = {k: [] for k in ('Knee','Shoulder','Elbow','Wrist','hipY','roll','lean')}
    for k in range(8):
        observations = {name: [] for name in result}
        for side, contact in CONTACT.items():
            idx = (k + contact) % 8
            scan, frontal = SIDE[idx], FRONT[idx]
            hip = scan['hip']
            floor = max(scan[s+n][1] for s in CONTACT for n in ('Toe','Heel'))
            for name in ('Knee','Shoulder','Elbow','Wrist'):
                observations[name].append(scan[side+name]-hip)
            observations['hipY'].append(hip[1]-floor)
            left, right = frontal['screenLeftShoulder'], frontal['screenRightShoulder']
            sign = 1 if side == 'near' else -1
            observations['roll'].append(sign*(right[1]-left[1])/(right[0]-left[0]))
            observations['lean'].append(sign*((left[0]+right[0])*.5-frontal['waistCentre'][0]))
        for name,value in observations.items():
            result[name].append(np.mean(value,axis=0))
    return {name:np.asarray(values) for name,values in result.items()}


CURVES = measured_cycle()
# Regularised advance and lift come from the pooled excursions of this particular
# scan. Use one ground velocity for the whole character and for the review track.
toe_spans = [np.ptp([row[side+'Toe'][0]-row['hip'][0] for row in SIDE]) for side in CONTACT]
ADVANCE = round(np.mean(toe_spans)*.81/.625)
toe_lifts = [max(max(row[s+n][1] for s in CONTACT for n in ('Heel','Toe'))-
                 row[side+'Toe'][1] for row in SIDE) for side in CONTACT]
CLEARANCE = round(np.mean(toe_lifts)*1.22)


def foot(t):
    angle = np.deg2rad(smooth_profile(t,
        [0,.10,.27,.39,.51,SUPPORT,.70,.80,.91,1],
        [-9,0,0,4,19,49,53,28,1,-9]))
    unit = np.array([np.cos(angle),np.sin(angle)])
    heel_x = ADVANCE*(.25-t) - BOOT_LENGTH*.5
    lift = 0.0
    if t >= SUPPORT:
        u = (t-SUPPORT)/(1-SUPPORT)
        heel_x += ADVANCE*(u*u*u*(10+u*(-15+6*u)))
        lift = CLEARANCE*np.sin(np.pi*u)**2
    toe_x = heel_x + BOOT_LENGTH*(unit[0] if angle < 0 else 1)
    return unit, toe_x, lift


def frame_pose(time):
    t = time % 1
    hip_y = GROUND_Y + 1.22*cyclic(CURVES['hipY'],t)
    hip = np.array([132.,hip_y])
    pose = {'hip':hip, 'roll':.6*cyclic(CURVES['roll'],t),
            'lean':.42*cyclic(CURVES['lean'],t)}
    for side, sign, phase in [('near',-1,t),('far',1,(t+.5)%1)]:
        knee = cyclic(CURVES['Knee'],phase)
        opposite = cyclic(CURVES['Knee'],phase+.5)
        pelvis_turn = np.clip((knee[0]-opposite[0])/55,-1,1)
        pose[side+'Hip'] = hip + [sign*5+4*pelvis_turn,-sign*.6]
        pose[side+'Knee'] = hip + [knee[0]*.81+sign*5, knee[1]*1.22-sign*.6]
        for joint in ('Shoulder','Elbow','Wrist'):
            rel = cyclic(CURVES[joint],phase)
            pose[side+joint] = hip + [rel[0]*.81+sign*16, rel[1]*1.22-sign]
        pose[side+'Shoulder'] += [pose['lean'],sign*16*pose['roll']]
        axis, toe_x, lift = foot(phase)
        baseline = GROUND_Y-sign*2
        pose[side+'Toe'] = np.array([132+sign*5+toe_x,baseline-lift])
        pose[side+'Heel'] = pose[side+'Toe']-BOOT_LENGTH*axis
        pose[side+'Floor'] = baseline-lift
    return pose
