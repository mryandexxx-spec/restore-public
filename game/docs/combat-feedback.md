# Combat feedback

Feedback reads fixed-step results; it never changes damage, cadence, cooldowns,
charge, collision, invulnerability, AI or persistent progress. Hit facts snapshot
actual HP loss, target, owning hero (for player hits), fatal outcome, direction and
auto/skill/ultimate tier. A blocked or missed attack produces no successful hit cue.
A dodge snapshots its departure point. Released projectiles retain their owner.

The blade trail starts at the existing impact tick, including directional melee
skills. It is a compact follow-through rather than a damage-range indicator.
Small tapered triangles preserve the crescent at the phone's zoom. General path
simplification can erase thin curved polygons. One feedback Graphics and one
warning overlay Graphics are reused per scene. No emitter, timer or extra texture
is created. New decorative rays/flecks/dust are capped at 96 per render (48 at
30FPS; 24 with reduced motion); essential contact centres and warning boundaries
remain readable. Fire rises in short flecks; ice falls in angular chips. Neither
implies a gameplay status. The shared feedback renderer owns enemy-contact bursts, including projectile contacts and final result frames; the projectile renderer owns wall/expiry contacts.

A short foot-anchored lean and clearly red tint accompany actual damage for heroes and enemies. The tint holds for 100 ms then fades over 160 ms. The registered foot and grip
stay attached, movement/input remain live, and a new attack/dodge suppresses the
lean. `prefers-reduced-motion` removes lean and reduces moving debris while retaining the static red damage cue.
There is no hit-stop, camera movement, full-screen flash or new audio.

Core TTL catches skipped simulation frames. A bounded presentation timeline also
lets the final fatal contact settle after the result freezes simulation time.
Old cues cannot restart on repeated render, pause/resume, retreat, scene change or
hero replacement. Final melee follow-through can finish with the lethal contact. Hit contacts live for 420 ms, fatal contacts 750 ms, dodge dust 480 ms, and blade trails 280 ms. The result panel reveals after 700 ms of presentation time; durable result submission still starts immediately. Retreat has no reveal delay.

Review the current visuals normally. Append `feedback=before` to compare with the
previous hit/slash/warning presentation on the same save. The independent
`feel=before` projectile comparison remains available. No save reset is needed.

Validation: original 64 melee traces (180 ticks each) and existing 864 projectile
traces, focused lifecycle tests, matched real-renderer A/B fixtures in both mobile
orientations, reduced-motion 30FPS warning/dodge, and the existing actual game
journeys. Test fixtures use a paused browser clock for precise still frames;
the separate motion clip uses a real clock. Fixtures are served from source in
tests and are not built or precached into the public game. Physical device feel
and sustained performance are separate acceptance steps.

## Readability revision

Enemy definitions explicitly select `attackVisual: blade` for the two current
sword-bearing opponents. Their resolved attacks emit the same slash event as a
hero, with source identity and direction to the fixed warned point. Misses still
show the swing; cancelled warnings do not. Damage shape and cadence are unchanged.
Other enemy attack types do not receive a sword trail by default.

Warnings render on the overlay below contact effects so scenic detail cannot hide
the boundary. Their radius still describes the real warned circle. Decorative
fragment limits do not suppress contact centres, tier rings or warning progress.
Auto uses one impact rim, skill a larger bright second rim, ultimate a larger gold
rim and broader blade follow-through. Ranged contact tier comes from actual shot
charge ownership; the revision adds no gameplay status.

A/B renderer review compares lossless screenshot pixels (over 40 clearly changed
pixels per fixture), in addition to event/lifecycle and gameplay comparisons.
This guards against event-only assertions with no visible rendered output; it
still does not substitute for owner iPhone acceptance.
