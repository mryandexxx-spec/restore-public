# Ordinary enemies

Original OpenAI image generation for Restore. The Upyr sheet established the
visual reference for the four subsequent originals. No third-party characters,
sample libraries or fonts are embedded. The project owns the registrations,
animation timing, procedural cues and contact logic. No new exclusivity claim.
Wolf and charm-source have separate, unchanged masters.

Run from game/ with Python 3.12.14, Pillow 13.0.0, NumPy 2.3.5 and SciPy 1.17.0.

    python -B scripts/creatures/bestiary.py "$stage"

Use a fresh directory. Compare two outputs including src/bestiary-data.ts
before installing. To build only a new group append the names, for example
`kikimora rusalka`. Existing WebPs are checked against the catalogue and reused.

The PNGs contain 16 native poses each, read by row. JSON contains cuts, a
single scale, sole pivots and matched landmarks for the four short transitions
(idle, first anticipation, second anticipation, recovery). Crossings, strike
contacts and falls retain the original drawings. Each 256 px cell shares a
foot pivot (128,220). Combat uses the current mirrored alpha bands. Atlas
references include SHA-256, encoded bytes and dimensions. No source master
is shipped in the PWA.

For the isolated play profile append `?combat=hero-lab&bestiary=river`.
The other groups are upyr, bath, pursuit, ford, hut and steamhouse. Visit
the outskirts of Lesorechye and enter the trial. Each profile uses its own
database. Ordinary encounters and starter inventory stay unchanged.
