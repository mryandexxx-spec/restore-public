# Combat sound and camera

CF3 consumes existing authoritative release events and resolved effects. It does
not change core.ts, damage, collision, attack cadence, rewards or save schemas.
Release sounds use the releasing hero's equipped weapon; they do not depend on
whether the projectile survives the next render. Contact uses the actual hit or
wall fact. Expiry is silent. A cancelled windup has no release. Blade swing and
ward occur at resolution. Fatal contact replaces the regular enemy hit with a
short death accent; incoming player damage has its own sound.

`CombatCues` advances event/effect watermarks even when sound is disabled. A pause,
scene reset or return consumes existing facts. Cues are never delayed until an
audio context resumes. Multishot releases share one release event per authored
release; identical contacts coalesce within 55 ms. Six concurrent SFX voices are
the ceiling; hurt/death can replace a lower-priority release. No music, voice,
external sample download or additional audio stack is introduced. The existing
quiet music bed remains, at a lower mix level.

`sound-recipes.ts` contains original reproducible noise/pluck/inharmonic/chirp
recipes: bow, blade, fire, ice, wall, hurt, death, ward and dodge. Two variants
per recipe are cached lazily. Sources, gain nodes and context state are managed
by the existing SoundPort. Procedural foley was chosen over optional CC0 packs
because it needs zero added download bytes and permits a single bounded audio
pipeline. This is a prototype sound direction, subject to listening on a phone.
No external recording or licence attribution is required for these original
recipes. Recipe/mix limits are checked at 48 kHz; actual cached bytes and voice
peak are visible in read-only diagnostics. Rates above 48 kHz use proportionally
more PCM memory, with the same finite recipe count.

Only confirmed skill/ultimate damage triggers a world-camera impulse. Automatic
hits, attack preparation, missed strong attacks and ordinary deaths add no shake.
The directional displacement settles within 180 ms, is capped at 3 CSS pixels
and has a 280 ms retrigger gate. It is calculated outside the smooth tracking
focus, never accumulates into camera position, and uses no gameplay RNG, zoom,
flash or timeScale. Both tracking and native target picking use the actual camera;
DOM controls stay fixed. Reduced-motion immediately consumes/disables impulses.
Pause, result, retreat and scene creation clear them. The 30 FPS mode uses the
same time-based envelope and unchanged simulation.

The existing settings sound toggle persists mute. Context creation/enable is
reached through user interaction. Pausing, visibility loss, error and pagehide
stop voices; interrupted/suspended contexts discard active sources. A gesture
can resume the context. Operation guards also suspend an obsolete late resume
after mute or pause. Final contact sound is allowed to finish while a result
transaction is pending; transaction failure still silences immediately. Victory
sound still requires the acknowledged result, as before.

Append `?sensory=before` (or `&sensory=before`) for the same gameplay with compact
legacy tones and no camera impulse. This review switch does not modify saved
settings, progression or the separate CF1/CF2 visual review switches.

Validation: exact replay golden tests remain; sensory tests check readonly fact
consumption, release/miss/wall/cancel, priority/headroom, mute, interrupted and late
resume. Existing real Factory/mixed-party journeys additionally check distinct
release diagnostics, strong-contact camera, reduced motion, settings mute,
blur/pause and explicit resume. Browser automation cannot establish physical
speaker quality, comfort, actual OS interruptions or sustained FPS/heat/battery.
