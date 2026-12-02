# Intact exercise poses

The December 2, 2026 repair covers all 425 base animated exercises. The catalog retains 429 animated exercises in total, 457 entries and all existing IDs, tracking fields, aliases and muscle metadata.

The old segmented body animation exports are replaced with complete drawn source panels. Frames receive one uniform resize and white padding. No body parts are cut out, rotated, warped or blended. This uses fewer drawn poses than the previous generated motion; playback therefore advances through discrete poses rather than inventing intermediate anatomy. Eight previously repaired calf variants are repacked from their intact sources. Burpee and kettlebell animations and 28 static guides/references retain their baseline artwork.

`dist/anatomy-source-review.json` records actual visual decisions for source cells, including rejected and unused cells. `dist/anatomy-pose-provenance.json` binds each selected cell to archived source bytes, crop boundaries, full-panel translation, packed pixels and playback order. The rejected bear-drag-v2 source is explicitly blocked even if another review attempts to approve it. Hashes prove identity; they do not establish anatomical correctness.

Sources with missing anatomy were redrawn. Where hair or fingertips remained in the original sheet, reviewed panel boundaries recover them without modifying the character. Prompts and built-in generation mode are recorded in `generation-records.json` and `redraw-prompts.json`.

Run the release gate and its negative tests:

```
node scripts/verify-anatomy-release.cjs .
node scripts/verify-anatomy-release.test.cjs
```

For a complete, read-only reproduction of the native source-to-atlas pixels, install Sharp and run:

```
node scripts/verify-whole-pose-pixels.cjs .
```

`GYM_STONE_SHARP_MODULE` can point to an existing Sharp installation. This verifies all 836 native source variants and 3,135 selected native poses. Eight retained Burpee/kettlebell variants are checked against their baseline by the release gate. Visual review is still required for new artwork; a successful pixel check alone is insufficient.
