'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const gate = require('./verify-anatomy-release.cjs');
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const clone = value => structuredClone(value);
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-anatomy-gate-'));
// Valid, lossless solid-white fixtures keep this test portable without an image library.
const sourceBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAASUlEQVRYhc3OMQEAAAyDMPybZn8NjCgIxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxmAMxvAdWAd3+u8AH2mQ0AAAAABJRU5ErkJggg==', 'base64');
const atlasBytes = Buffer.from('UklGRjIAAABXRUJQVlA4TCUAAAAvR8NoAAfQ//73v/8BAEX6/58i+p/63//+97///e9///vf/0wAAA==', 'base64');
const posterBytes = Buffer.from('UklGRi4AAABXRUJQVlA4TCIAAAAvV8J4AAfQ//73v/8BAEX6/58i+p/63//+97///e9//0sH', 'base64');
const source = 'animation-source/anatomy-v1/sources/' + sha256(sourceBytes) + '.png';
const put = (relative, bytes) => { const file = path.join(stage, relative); fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, bytes); };
put(source, sourceBytes);
const baseline = [{id: 'example', name: 'Example', group: 'Back', tracking: 'reps', cues: ['Keep control.'], aliases: ['Example exercise'],
  variants: {male: {image: 'old-male.webp', animation: {legacy: true}}, female: {image: 'old-female.webp', animation: {legacy: true}}}}];
const catalog = clone(baseline), provenance = {schemaVersion: 1, records: []}, review = {schemaVersion: 1, cells: []};
for (const gender of ['male', 'female']) {
  const cells = gender === 'male' ? [0, 1] : [3, 4];
  const operations = {configVersion: 1, sourceHash: sha256(sourceBytes), indices: cells, grid: [3, 2], kind: 'paired-source-sheet', trim: 2, artSize: 384, cellSize: 420, hold: false, sequence: [0, 1]};
  const stem = gender + '-example-' + sha256(Buffer.from(JSON.stringify(operations))).slice(0, 16);
  const visual = {image: 'assets/anatomy-v1/' + stem + '-poster.webp', poster: 'assets/anatomy-v1/' + stem + '-poster.webp', style: 'Whole-pose anime exercise guide',
    animation: {frameWidth: 600, frameHeight: 484, atlasFrameWidth: 420, atlasFrameHeight: 420, atlasOffsetX: 90, atlasOffsetY: 32, background: '#ffffff', crossfade: false,
      atlas: 'assets/anatomy-v1/' + stem + '-atlas.webp', columns: 2, storedPoses: 2, uniquePoses: 2, keyframes: 2, duration_ms: 1000, delayMs: [500, 500], poseSequence: [0, 1], nativeTransformVersion: 3, isometricHold: false}};
  catalog[0].variants[gender] = clone(visual);
  provenance.records.push({id: 'example', gender, visual: clone(visual), source, sourceHash: sha256(sourceBytes), sourceKind: 'paired-source-sheet', sourceGrid: [3, 2], sourceCells: cells,
    operations, poseHashes: [sha256(Buffer.from('whole-pose-a')), sha256(Buffer.from('whole-pose-b'))], atlasHash: sha256(atlasBytes), posterHash: sha256(posterBytes)});
  for (const cellIndex of cells) review.cells.push({id: 'example', gender, source, sourceHash: sha256(sourceBytes), cellIndex, anatomy: 'pass', equipmentContact: 'pass', correctPose: 'pass', evidence: ['review-page-01.png'], notes: 'Both limbs are continuous; hands stay on handles.'});
  put('dist/' + visual.animation.atlas, atlasBytes); put('dist/' + visual.poster, posterBytes);
}
Object.assign(catalog[0], clone(catalog[0].variants.male));
function run(values = {}) { return gate.validateAnatomyInputs(stage, values.baseline || baseline, values.catalog || catalog, values.provenance || provenance, values.review || review); }
let tests = 0;
function rejects(name, mutate, pattern) {
  const values = {baseline: clone(baseline), catalog: clone(catalog), provenance: clone(provenance), review: clone(review)};
  mutate(values); assert.throws(() => run(values), pattern, name); tests++;
}
try {
  const result = run();
  assert.equal(result.reviewedVariants, 2); assert.equal(result.reviewedSourceCells, 4); assert.equal(result.catalogVariants, 2); tests++;
  rejects('missing profile review', data => data.review.cells.pop(), /Missing visual review/);
  rejects('historical boolean is not approval', data => { data.review.cells[0].anatomy = undefined; data.review.cells[0].reviewed = true; }, /anatomy is not approved/);
  rejects('anatomy failure', data => data.review.cells[0].anatomy = 'fail', /anatomy is not approved/);
  rejects('explicitly rejected source cannot be reapproved', data => data.review.rejectedSources = [{sourceHash: data.provenance.records[0].sourceHash}], /Explicitly rejected artwork source/);
  rejects('uncertain contact', data => data.review.cells[0].equipmentContact = 'uncertain', /equipmentContact is not approved/);
  rejects('wrong exercise pose', data => data.review.cells[0].correctPose = 'fail', /correctPose is not approved/);
  rejects('no actual visual evidence', data => data.review.cells[0].evidence = [], /Missing visual-review evidence/);
  rejects('empty observation', data => data.review.cells[0].notes = '', /Missing visual-review observation/);
  rejects('duplicate review decision', data => data.review.cells.push(clone(data.review.cells[0])), /Duplicate source-cell review/);
  rejects('source hash mismatch', data => data.provenance.records[0].sourceHash = '0'.repeat(64), /Reviewed source bytes changed/);
  rejects('different source cell', data => { data.review.cells[0].cellIndex = 2; }, /Missing visual review/);
  rejects('different reviewed profile', data => { data.review.cells[0].gender = 'prenatal'; }, /Missing visual review/);
  rejects('unapproved puppet operation', data => data.provenance.records[0].operations.rotateLimbs = true, /Unapproved transform operation/);
  rejects('nonuniform transform configuration', data => data.provenance.records[0].operations.artSize = 420, /Invalid whole-panel transform policy/);
  rejects('outside source grid', data => data.provenance.records[0].sourceCells[0] = 99, /Source cell outside grid/);
  rejects('incorrect cell packing map', data => data.provenance.records[0].operations.indices = [0, 2], /Transform cells differ/);
  rejects('proof missing female character', data => data.provenance.records.pop(), /whole-library variant coverage/);
  rejects('duplicate variant proof', data => data.provenance.records.push(clone(data.provenance.records[0])), /Duplicate pose provenance/);
  rejects('exercise ID changed', data => data.catalog[0].id = 'renamed', /Exercise IDs/);
  rejects('tracking semantics changed', data => data.catalog[0].tracking = 'time', /Nonvisual exercise metadata changed/);
  rejects('search aliases removed', data => data.catalog[0].aliases = [], /Nonvisual exercise metadata changed/);
  rejects('new unexpected exercise', data => data.catalog.push({id: 'extra'}), /Exercise IDs/);
  rejects('source path traversal', data => data.provenance.records[0].source = 'animation-source/../escape.png', /Unsafe anatomy package path/);
  rejects('packed atlas drift', data => data.provenance.records[0].atlasHash = '0'.repeat(64), /Reviewed packed atlas changed/);
  rejects('packed poster drift', data => data.provenance.records[0].posterHash = '0'.repeat(64), /Reviewed packed poster changed/);
  rejects('mutable old media path', data => { const p = data.provenance.records[1]; p.visual.animation.atlas = 'assets/motion-v18/old.webp'; data.catalog[0].variants.female.animation.atlas = p.visual.animation.atlas; }, /Atlas path is not content-addressed/);
  rejects('source cells not bound into filename', data => { const p = data.provenance.records[1]; p.operations.trim = 0; }, /Atlas path is not content-addressed/);
  rejects('playback ordering changed', data => { const p = data.provenance.records[1]; p.visual.animation.poseSequence = [1, 0]; data.catalog[0].variants.female.animation.poseSequence = [1, 0]; }, /Playback differs from approved ordering/);
  rejects('default image mismatch', data => data.catalog[0].image = data.catalog[0].variants.female.image, /Default visual differs/);
  rejects('catalog variant not equal proof', data => data.catalog[0].variants.female.style = 'Changed', /Catalog visual differs/);
  rejects('whole rectangle outside source', data => { data.provenance.records[0].operations.sourceRects = {0: {left: 40, top: 0, width: 16, height: 16}, 1: {left: 16, top: 0, width: 16, height: 16}};
    data.provenance.records[0].operations.panelCanvas = {width: 16, height: 16}; data.provenance.records[0].operations.panelOffsets = {0: {left: 0, top: 0}, 1: {left: 0, top: 0}}; }, /Whole source rectangle outside image/);
  rejects('limb cutout disguised as rectangle', data => { data.provenance.records[0].operations.sourceRects = {0: {left: 0, top: 0, width: 2, height: 2}, 1: {left: 16, top: 0, width: 16, height: 16}};
    data.provenance.records[0].operations.panelCanvas = {width: 16, height: 16}; data.provenance.records[0].operations.panelOffsets = {0: {left: 0, top: 0}, 1: {left: 0, top: 0}}; }, /does not retain a whole panel/);
  rejects('whole panel clipped by padding', data => { data.provenance.records[0].operations.sourceRects = {0: {left: 0, top: 0, width: 16, height: 16}, 1: {left: 16, top: 0, width: 16, height: 16}};
    data.provenance.records[0].operations.panelCanvas = {width: 16, height: 16}; data.provenance.records[0].operations.panelOffsets = {0: {left: 0, top: 1}, 1: {left: 0, top: 0}}; }, /does not fit padding canvas/);
  rejects('padding alone is not approved', data => data.provenance.records[0].operations.panelCanvas = {width: 16, height: 16}, /Padding without whole source rectangles/);
  rejects('recovered approval cannot pass a wrong original grid', data => data.review.cells[0].panelTransform = {sourceRect: {left: 0, top: 0, width: 16, height: 16}, canvas: {width: 16, height: 16}, offset: {left: 0, top: 0}}, /cannot authorize the original grid crop/);
  {
    const values = {baseline: clone(baseline), catalog: clone(catalog), provenance: clone(provenance), review: clone(review)};
    const proof = values.provenance.records[0];
    Object.assign(proof.operations, {sourceRects: {0: {left: 0, top: 0, width: 16, height: 16}, 1: {left: 16, top: 0, width: 16, height: 16}},
      panelCanvas: {width: 16, height: 16}, panelOffsets: {0: {left: 0, top: 0}, 1: {left: 0, top: 0}}});
    const stem = 'male-example-' + sha256(Buffer.from(JSON.stringify(proof.operations))).slice(0, 16);
    proof.visual.image = proof.visual.poster = 'assets/anatomy-v1/' + stem + '-poster.webp';
    proof.visual.animation.atlas = 'assets/anatomy-v1/' + stem + '-atlas.webp';
    put('dist/' + proof.visual.poster, posterBytes); put('dist/' + proof.visual.animation.atlas, atlasBytes);
    values.catalog[0].variants.male = clone(proof.visual); Object.assign(values.catalog[0], clone(proof.visual));
    for (const decision of values.review.cells.filter(cell => cell.gender === 'male')) decision.panelTransform = {
      sourceRect: clone(proof.operations.sourceRects[decision.cellIndex]), canvas: clone(proof.operations.panelCanvas), offset: clone(proof.operations.panelOffsets[decision.cellIndex])};
    assert.equal(run(values).reviewedSourceCells, 4, 'Recovered full panels with uniform padding are permitted'); tests++;
    const missingTransform = clone(values); delete missingTransform.review.cells[0].panelTransform;
    assert.throws(() => run(missingTransform), /does not approve the recovered whole-panel region/); tests++;
    const wrongTransform = clone(values); wrongTransform.review.cells[0].panelTransform.offset.top = 1;
    assert.throws(() => run(wrongTransform), /does not approve the recovered whole-panel region/); tests++;
  }
  {
    const retainedVisual = clone(catalog[0].variants.male), retainedSource = 'dist/' + retainedVisual.animation.atlas;
    const retainedBaseline = [{id: 'exp-burpee', name: 'Burpee', variants: {male: retainedVisual}, ...retainedVisual}];
    const retainedProof = {schemaVersion: 1, records: [{id: 'exp-burpee', gender: 'male', sourceKind: 'retained-reviewed-atlas', source: retainedSource, sourceHash: sha256(atlasBytes),
      sourceGrid: [2, 1], sourceCells: [0, 1], visual: clone(retainedVisual), atlasHash: sha256(atlasBytes), posterHash: sha256(posterBytes)}]};
    const retainedReview = {schemaVersion: 1, cells: [0, 1].map(cellIndex => ({id: 'exp-burpee', gender: 'male', source: retainedSource, sourceHash: sha256(atlasBytes), cellIndex,
      anatomy: 'pass', equipmentContact: 'pass', correctPose: 'pass', evidence: ['retained-atlas-contact-sheet.png'], notes: 'Inspected native atlas pose with continuous limbs and stable floor contacts.'}))};
    assert.equal(gate.validateAnatomyInputs(stage, retainedBaseline, clone(retainedBaseline), retainedProof, retainedReview).reviewedSourceCells, 2); tests++;
    const changed = clone(retainedBaseline), changedProof = clone(retainedProof); changed[0].variants.male.style = changedProof.records[0].visual.style = 'Altered retained visual';
    assert.throws(() => gate.validateAnatomyInputs(stage, retainedBaseline, changed, changedProof, retainedReview), /Retained visual differs from baseline/); tests++;
    const missing = clone(retainedReview); missing.cells.pop();
    assert.throws(() => gate.validateAnatomyInputs(stage, retainedBaseline, clone(retainedBaseline), retainedProof, missing), /Missing visual review/); tests++;
  }
  const extra = clone(review); extra.cells.push({...clone(extra.cells[0]), id: 'rejected-old-source', anatomy: 'fail'});
  assert.equal(run({review: extra}).reviewedSourceCells, 4, 'Unused rejected source history must not block an approved replacement'); tests++;
  const staticBaseline = [...baseline, {id: 'equipment', image: 'reference.svg', variants: {male: {image: 'reference.svg'}}}];
  assert.throws(() => gate.verifyCatalogPreservation(staticBaseline, [...catalog, {id: 'equipment', image: 'wrong.svg', variants: {male: {image: 'reference.svg'}}}]), /Static guide or machine reference changed/); tests++;
  const original = fs.readFileSync(path.join(stage, source)); put(source, Buffer.concat([original, Buffer.from('changed')]));
  assert.throws(() => run(), /Reviewed source bytes changed/); put(source, original); tests++;
  assert.deepEqual(gate.imageInfo(atlasBytes, 'atlas'), {width: 840, height: 420, pages: 1}); tests++;
  gate.validateWholePanelRegions({kind: 'paired-redraw-source-sheet', grid: [2, 2], trim: 0,
    sourceRects: {0: {left: 0, top: 0, width: 600, height: 512}}, panelCanvas: {width: 600, height: 512}, panelOffsets: {0: {left: 0, top: 0}}},
    [0], {width: 1246, height: 1024}, 'reviewed unequal divider'); tests++;
  console.log('PASS: ' + tests + ' anatomy release checks cover all profile/cell decisions, source and packed drift, metadata/ID preservation, transform policy, immutable media paths and ordering.');
} finally {
  // This exact, locally created temporary directory is the only cleanup target.
  assert(stage.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(stage).startsWith('gym-anatomy-gate-'));
  fs.rmSync(stage, {recursive: true, force: true});
}
