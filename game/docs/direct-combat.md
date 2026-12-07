# Direct combat integration I1

Open the actual game at `/restore-public/game/?art=pilot&combat=direct`. This route
uses the existing world, encounters, IndexedDB ledger, collection, rewards and PWA.
The explicit review link saves the visual preference; later PWA launches retain it.
Settings can switch it off outside combat. It is not a new save namespace.

In **Отряд**, choose **Взять луки и огненный посох** once, then equip the Vanguard
or Ranger. The explicit ledger command grants three stable item instances without
spending supplies, resetting saves or replacing owned upgrades. Repeated grants
do not duplicate or overwrite them. Existing ice staff instances retain their ID.
Choose **Лесной костюм / Алый костюм**; that choice is committed with the same save.
Equipment and costumes can change only outside combat.

| Equipment | Autoattack | First ability | Ultimate |
| --- | --- | --- | --- |
| Forest bow | One arrow, range270 | Two parallel arrows | Three-arrow fan |
| Composite bow | One arrow, range305 | Two parallel arrows | Three complete firing gestures in sequence |
| Ice staff | One ice bolt, range235 | Two parallel bolts | Three-bolt fan |
| Fire staff | One fire bolt, range215 | Two parallel bolts | Three-bolt fan |

The second ability remains the existing defensive/healing action. Existing hero
skill ranges, damage budgets, cooldowns and progression scaling remain authoritative.
Multi-shot partitions the damage budget into integer parts; a fan can miss a lone
target. The skill and weapon figures remain prototype balance, not a production economy.

The 60Hz core snapshots type, owner, direction and damage at preparation. Frame4
of each eight-frame action maps to the actual windup/release. A new action, hit,
dodge or swap cancels unreleased shots. Flights already released continue; charge
belongs to their living original hero. Burst cancellation drops the remaining
gestures. Retreat, defeat, victory and re-entry clear combat flights. Pausing does
not advance them. Nearest swept wall/actor contact wins, with walls winning ties;
shots stop at their maximum travel and do not home on moving targets. Target
priority still respects eligibility and line of sight. Obstacles block manual shots.

Both costumes have the two bow clips, cast clip and complete nine-pose basic
sheet. Walk uses two whole authored stepping frames selected by travelled distance.
This is a low-frame prototype; it does not prove a full production gait or four
directions. The independent bow image is used while carrying; action clips contain
baked bows/staves. The complete costume/bow matrix is available for this review,
but it does not establish unchanged body pixels or cheap arbitrary modular equipment.
Existing factory experiments and enemy art are not substituted into this integration.

The nine new WebP textures total1,274,726download bytes and18,521,024decoded RGBA
bytes, excluding original world/actor textures, rendering overhead and caches.
Body resolution is approximately256px; the display height remains116world units.
Source/runtime hashes and frame calibration are in `actors/direct-provenance.json`
and `src/direct-art-data.ts`. All textures are in the bounded offline shell.

Validation: native tests cover collision geometry, range, misses, interception,
snapshot attribution, single/double/fan/burst budgets and interruptions, release
timing and durable old-save behavior. The PUBLIC browser journey operates real
controls through eight loadouts in both orientations, reloads, auto/double flights,
retreats and an ordinary first-clear reward. The existing game and offline/update
smoke remain required. Screenshots/video are review evidence, not physical iPhone
acceptance or sustained FPS, heat, memory pressure or battery measurements.
