/* Read-only release gate. Visual decisions are per source cell, never inferred
 * from a checksum or a historical reviewed:true flag. Packed-file hashes bind
 * the already verified whole-panel compiler output to those source decisions. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const BASELINE_PATH = 'animation-source/anatomy-v1/baseline/exercises.json';
const REVIEW_PATH = 'dist/anatomy-source-review.json';
const PROVENANCE_PATH = 'dist/anatomy-pose-provenance.json';
const MANIFEST_PATH = 'dist/motion-package-manifest.json';
const RETAINED_IDS = new Set(['exp-burpee', 'kettlebell-russian-twist', 'kettlebell-sit-up', 'kettlebell-halo']);
const NATIVE_KINDS = new Set(['single-character-source-sheet', 'paired-source-sheet', 'prenatal-source-sheet', 'paired-redraw-source-sheet', 'previous-intact-source-atlas', 'gif-native-holds']);
const VISUAL_KEYS = new Set(['image', 'poster', 'style', 'animation', 'gif']);
const OPERATION_KEYS = ['configVersion', 'sourceHash', 'indices', 'grid', 'kind', 'trim', 'artSize', 'cellSize', 'hold', 'sequence'].sort();
const OPTIONAL_OPERATION_KEYS = new Set(['sourceRects', 'panelCanvas', 'panelOffsets']);
const SHA = /^[a-f0-9]{64}$/;
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => sha256(Buffer.from(JSON.stringify(canonical(value))));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const visual = value => Object.fromEntries(Object.entries(value).filter(([key]) => VISUAL_KEYS.has(key)));

function ordinaryFile(stage, relative) {
  assert(typeof relative === 'string' && relative.length && !relative.includes('\\') && !path.posix.isAbsolute(relative) &&
    !relative.split('/').some(part => !part || part === '.' || part === '..'), 'Unsafe anatomy package path: ' + relative);
  const base = path.resolve(stage), file = path.resolve(base, ...relative.split('/'));
  assert(file.startsWith(base + path.sep), 'Anatomy package path escaped checkout');
  let current = base;
  for (const part of relative.split('/')) {
    current = path.join(current, part);
    assert(!fs.lstatSync(current).isSymbolicLink(), 'Symlink in anatomy package: ' + relative);
  }
  assert(fs.lstatSync(file).isFile(), 'Anatomy package entry is not a file: ' + relative);
  return file;
}

function nonVisual(value) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !VISUAL_KEYS.has(key)).map(([key, child]) =>
    [key, key === 'variants' ? Object.fromEntries(Object.entries(child).map(([gender, variant]) => [gender, nonVisual(variant)])) : child]));
}

function verifyCatalogPreservation(baseline, catalog) {
  assert(Array.isArray(baseline) && Array.isArray(catalog), 'Missing baseline or candidate catalog');
  assert.deepEqual(catalog.map(record => record.id), baseline.map(record => record.id), 'Exercise IDs or catalog order changed');
  assert(new Set(catalog.map(record => record.id)).size === catalog.length, 'Duplicate exercise ID');
  for (let i = 0; i < catalog.length; i++) {
    assert.deepEqual(canonical(nonVisual(catalog[i])), canonical(nonVisual(baseline[i])), 'Nonvisual exercise metadata changed: ' + catalog[i].id);
    if (!Object.values(baseline[i].variants || {}).some(variant => variant.animation))
      assert.deepEqual(canonical(catalog[i]), canonical(baseline[i]), 'Static guide or machine reference changed: ' + catalog[i].id);
  }
}

function imageInfo(bytes, label) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    assert(bytes.length >= 24 && bytes.toString('ascii', 12, 16) === 'IHDR', 'Invalid PNG: ' + label);
    return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), pages: 1};
  }
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) {
    assert(bytes.length >= 13, 'Invalid GIF: ' + label);
    const width = bytes.readUInt16LE(6), height = bytes.readUInt16LE(8);
    let offset = 13 + (bytes[10] & 128 ? 3 * (2 ** ((bytes[10] & 7) + 1)) : 0), pages = 0;
    const skipBlocks = () => {
      while (offset < bytes.length) { const size = bytes[offset++]; if (!size) return; offset += size; assert(offset <= bytes.length, 'Truncated GIF: ' + label); }
      assert.fail('Unterminated GIF block: ' + label);
    };
    while (offset < bytes.length) {
      const marker = bytes[offset++];
      if (marker === 0x3b) break;
      if (marker === 0x21) { offset++; skipBlocks(); continue; }
      assert(marker === 0x2c && offset + 9 <= bytes.length, 'Invalid GIF frame: ' + label);
      const packed = bytes[offset + 8]; offset += 9;
      if (packed & 128) offset += 3 * (2 ** ((packed & 7) + 1));
      offset++; skipBlocks(); pages++;
    }
    assert(pages > 0, 'GIF has no source frames: ' + label);
    return {width, height, pages};
  }
  assert(bytes.length >= 25 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP', 'Unsupported source/image format: ' + label);
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8X') {
    assert(bytes.length >= 30, 'Truncated extended WebP: ' + label);
    return {width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1, pages: 1};
  }
  if (kind === 'VP8L') {
    assert(bytes[20] === 0x2f, 'Invalid lossless WebP: ' + label);
    const bits = bytes.readUInt32LE(21);
    return {width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, pages: 1};
  }
  assert(kind === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a, 'Invalid WebP frame: ' + label);
  return {width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff, pages: 1};
}

function reviewKey(cell) { return JSON.stringify([cell.id, cell.gender, cell.source, cell.sourceHash, cell.cellIndex]); }

function reviewIndex(review) {
  assert(review?.schemaVersion === 1 && Array.isArray(review.cells), 'Missing per-cell anatomy review');
  const result = new Map();
  for (const cell of review.cells) {
    assert(cell && typeof cell.id === 'string' && ['male', 'female', 'prenatal'].includes(cell.gender) &&
      typeof cell.source === 'string' && SHA.test(cell.sourceHash) && Number.isInteger(cell.cellIndex) && cell.cellIndex >= 0,
      'Invalid source-cell review binding');
    const key = reviewKey(cell);
    assert(!result.has(key), 'Duplicate source-cell review: ' + cell.id + ':' + cell.gender + ':' + cell.cellIndex);
    result.set(key, cell);
  }
  return result;
}

function validateAnimation(animation, label) {
  require('./verify-motion-package.cjs').validateAnimation(animation, label);
  assert(animation.playbackMode == null || ['loop', 'one-shot'].includes(animation.playbackMode), 'Unreviewed playback mode: ' + label);
  assert(animation.columns <= animation.storedPoses && new Set(animation.poseSequence).size === animation.storedPoses, 'Unreferenced stored source pose: ' + label);
}

function validateWholePanelRegions(op, cells, info, label) {
  if (op.sourceRects == null) {
    assert(op.panelCanvas == null && op.panelOffsets == null, 'Padding without whole source rectangles: ' + label);
    return;
  }
  assert(op.kind !== 'gif-native-holds' && op.sourceRects && typeof op.sourceRects === 'object' && !Array.isArray(op.sourceRects), 'Invalid whole source rectangles: ' + label);
  const canvas = op.panelCanvas;
  assert(canvas && Number.isInteger(canvas.width) && Number.isInteger(canvas.height) && canvas.width > 0 && canvas.height > 0 && canvas.width <= 2048 && canvas.height <= 2048, 'Invalid whole-panel padding canvas: ' + label);
  assert(op.panelOffsets && typeof op.panelOffsets === 'object' && !Array.isArray(op.panelOffsets), 'Missing whole-panel padding offsets: ' + label);
  for (const cell of cells) {
    const rect = op.sourceRects[cell], offset = op.panelOffsets[cell];
    assert(rect && Object.keys(rect).sort().join(',') === 'height,left,top,width' && Object.values(rect).every(Number.isInteger) && rect.left >= 0 && rect.top >= 0 && rect.width > 0 && rect.height > 0 &&
      rect.left + rect.width <= info.width && rect.top + rect.height <= info.height, 'Whole source rectangle outside image: ' + label + ':' + cell);
    // A recovered divider may change panel height, but this cannot become a limb cutout.
    assert(rect.width >= Math.floor(info.width / op.grid[0]) * 0.9 && rect.height >= Math.floor(info.height / op.grid[1]) * 0.8,
      'Source rectangle does not retain a whole panel: ' + label + ':' + cell);
    assert(offset && Object.keys(offset).sort().join(',') === 'left,top' && Object.values(offset).every(Number.isInteger) && offset.left >= 0 && offset.top >= 0 &&
      offset.left + rect.width <= canvas.width && offset.top + rect.height <= canvas.height, 'Whole panel does not fit padding canvas: ' + label + ':' + cell);
  }
}

function validateAnatomyInputs(stage, baseline, catalog, provenance, review) {
  verifyCatalogPreservation(baseline, catalog);
  assert(provenance?.schemaVersion === 1 && Array.isArray(provenance.records), 'Missing anatomy pose provenance');
  const decisions = reviewIndex(review), records = new Map(), files = new Set(), usedReviews = new Set(), usedSources = new Set();
  const byId = new Map(catalog.map(record => [record.id, record])), baselineById = new Map(baseline.map(record => [record.id, record]));
  const bytesCache = new Map();
  const bytesFor = relative => {
    files.add(relative);
    if (!bytesCache.has(relative)) bytesCache.set(relative, fs.readFileSync(ordinaryFile(stage, relative)));
    return bytesCache.get(relative);
  };
  for (const proof of provenance.records) {
    const label = proof.id + ':' + proof.gender, key = JSON.stringify([proof.id, proof.gender]);
    assert(!(review.rejectedSources || []).some(source => source.sourceHash === proof.sourceHash), 'Explicitly rejected artwork source cannot be released: ' + label);
    assert(!records.has(key), 'Duplicate pose provenance: ' + label);
    const record = byId.get(proof.id), variant = record?.variants?.[proof.gender];
    assert(variant?.animation && ['male', 'female', 'prenatal'].includes(proof.gender), 'Provenance does not match a catalog variant: ' + label);
    assert.deepEqual(canonical(proof.visual), canonical(visual(variant)), 'Catalog visual differs from source provenance: ' + label);
    assert(!variant.gif, 'Legacy GIF takes precedence over reviewed atlas: ' + label);
    validateAnimation(variant.animation, label);
    assert(SHA.test(proof.sourceHash) && SHA.test(proof.atlasHash) && SHA.test(proof.posterHash), 'Missing source/packed SHA binding: ' + label);
    const retained = proof.sourceKind === 'retained-reviewed-atlas';
    assert(typeof proof.source === 'string' && (retained ? proof.source.startsWith('dist/assets/') : proof.source.startsWith('animation-source/')), 'Source is not checkout-local: ' + label);
    const source = bytesFor(proof.source);
    assert.equal(sha256(source), proof.sourceHash, 'Reviewed source bytes changed: ' + label);
    const sourceInfo = imageInfo(source, proof.source), cells = proof.sourceCells;
    assert(Array.isArray(cells) && cells.length > 0 && new Set(cells).size === cells.length &&
      cells.every(index => Number.isInteger(index) && index >= 0), 'Invalid source cells: ' + label);
    if (proof.sourceKind === 'gif-native-holds') {
      assert(proof.sourceGrid === null && sourceInfo.width === 768 && sourceInfo.height >= 584, 'Invalid original GIF art region: ' + label);
      assert(cells.every(index => index < sourceInfo.pages), 'Source frame outside GIF: ' + label);
    } else {
      assert(Array.isArray(proof.sourceGrid) && proof.sourceGrid.length === 2 && proof.sourceGrid.every(n => Number.isInteger(n) && n > 0 && n <= 64), 'Invalid source grid: ' + label);
      assert(cells.every(index => index < proof.sourceGrid[0] * proof.sourceGrid[1]), 'Source cell outside grid: ' + label);
      assert(sourceInfo.width >= proof.sourceGrid[0] && sourceInfo.height >= proof.sourceGrid[1], 'Source grid has empty cells: ' + label);
    }
    assert.equal(cells.length, variant.animation.storedPoses, 'Packed pose count differs from reviewed cells: ' + label);
    if (retained) {
      assert(RETAINED_IDS.has(proof.id), 'Unapproved retained animation: ' + label);
      assert.deepEqual(canonical(visual(variant)), canonical(visual(baselineById.get(proof.id).variants[proof.gender])), 'Retained visual differs from baseline: ' + label);
      assert.equal(proof.source, 'dist/' + variant.animation.atlas, 'Retained review source is not its exact atlas: ' + label);
      assert.deepEqual(cells, Array.from({length: cells.length}, (_, index) => index), 'Retained review omits stored poses: ' + label);
    } else {
      assert(!RETAINED_IDS.has(proof.id) && NATIVE_KINDS.has(proof.sourceKind), 'Unreviewed native source kind: ' + label);
      const op = proof.operations;
      assert(op && typeof op === 'object' && !Array.isArray(op), 'Missing whole-panel operations: ' + label);
      assert(OPERATION_KEYS.every(key => Object.hasOwn(op, key)) && Object.keys(op).every(key => OPERATION_KEYS.includes(key) || OPTIONAL_OPERATION_KEYS.has(key)), 'Unapproved transform operation: ' + label);
      assert([1, 2].includes(op.configVersion) && op.sourceHash === proof.sourceHash && op.kind === proof.sourceKind && op.artSize === 384 && op.cellSize === 420 &&
        Number.isInteger(op.trim) && op.trim >= 0 && op.trim <= 2 && typeof op.hold === 'boolean', 'Invalid whole-panel transform policy: ' + label);
      assert.deepEqual(op.indices, cells, 'Transform cells differ from source provenance: ' + label);
      assert.deepEqual(op.grid, proof.sourceGrid, 'Transform grid differs from source provenance: ' + label);
      validateWholePanelRegions(op, cells, sourceInfo, label);
      assert(op.sequence === null || (Array.isArray(op.sequence) && op.sequence.every(index => Number.isInteger(index) && index >= 0 && index < cells.length)), 'Invalid explicit pose ordering: ' + label);
      if (op.sequence !== null) assert.deepEqual(variant.animation.poseSequence, op.sequence, 'Playback differs from approved ordering: ' + label);
      assert(variant.animation.nativeTransformVersion === 3 && variant.animation.uniquePoses === cells.length && variant.image === variant.poster, 'Unreviewed native visual configuration: ' + label);
      assert(Boolean(variant.animation.isometricHold) === (op.hold || cells.length === 1), 'Hold state differs from whole-panel operations: ' + label);
      assert(Array.isArray(proof.poseHashes) && proof.poseHashes.length === cells.length && proof.poseHashes.every(hash => SHA.test(hash)), 'Missing whole-panel pixel proof hashes: ' + label);
      const stem = proof.gender + '-' + proof.id + '-' + sha256(Buffer.from(JSON.stringify(op))).slice(0, 16);
      assert.equal(variant.animation.atlas, 'assets/anatomy-v1/' + stem + '-atlas.webp', 'Atlas path is not content-addressed: ' + label);
      assert.equal(variant.poster, 'assets/anatomy-v1/' + stem + '-poster.webp', 'Poster path is not content-addressed: ' + label);
    }
    for (const index of cells) {
      const key = reviewKey({id: proof.id, gender: proof.gender, source: proof.source, sourceHash: proof.sourceHash, cellIndex: index});
      const decision = decisions.get(key);
      assert(decision, 'Missing visual review for source cell: ' + label + ':' + index);
      for (const aspect of ['anatomy', 'equipmentContact', 'correctPose']) assert.equal(decision[aspect], 'pass', 'Source cell ' + aspect + ' is not approved: ' + label + ':' + index);
      if (proof.operations?.sourceRects != null) {
        assert.deepEqual(decision.panelTransform, {sourceRect: proof.operations.sourceRects[index], canvas: proof.operations.panelCanvas || null,
          offset: proof.operations.panelOffsets?.[index] || {left: 0, top: 0}}, 'Visual review does not approve the recovered whole-panel region: ' + label + ':' + index);
      } else assert(decision.panelTransform == null, 'Recovered-panel approval cannot authorize the original grid crop: ' + label + ':' + index);
      assert(Array.isArray(decision.evidence) && decision.evidence.length && decision.evidence.every(e => typeof e === 'string' && e.trim()), 'Missing visual-review evidence: ' + label + ':' + index);
      assert(typeof decision.notes === 'string' && decision.notes.trim(), 'Missing visual-review observation: ' + label + ':' + index);
      usedReviews.add(key);
    }
    const atlas = bytesFor('dist/' + variant.animation.atlas), poster = bytesFor('dist/' + variant.poster);
    assert.equal(sha256(atlas), proof.atlasHash, 'Reviewed packed atlas changed: ' + label);
    assert.equal(sha256(poster), proof.posterHash, 'Reviewed packed poster changed: ' + label);
    const atlasInfo = imageInfo(atlas, variant.animation.atlas), posterInfo = imageInfo(poster, variant.poster);
    assert(atlasInfo.width === variant.animation.columns * 420 && atlasInfo.height === Math.ceil(cells.length / variant.animation.columns) * 420, 'Atlas dimensions differ from packed cells: ' + label);
    assert(posterInfo.width === 600 && posterInfo.height === 484, 'Poster dimensions differ from renderer: ' + label);
    for (const asset of [variant.image, variant.poster, variant.animation.atlas]) bytesFor('dist/' + asset);
    if (proof.imageHash != null) assert.equal(sha256(bytesFor('dist/' + variant.image)), proof.imageHash, 'Reviewed animation image changed: ' + label);
    records.set(JSON.stringify([proof.id, proof.gender]), proof); usedSources.add(proof.source);
  }
  let catalogVariants = 0, keyframes = 0, animatedExercises = 0;
  for (const record of catalog) {
    const animated = Object.entries(record.variants || {}).filter(([, variant]) => variant.animation);
    if (!animated.length) continue;
    animatedExercises++;
    for (const [gender, variant] of animated) {
      catalogVariants++; keyframes += variant.animation.keyframes;
      const proof = records.get(JSON.stringify([record.id, gender])) || (record.prenatal && records.get(JSON.stringify([record.id, 'prenatal'])));
      assert(proof && digest(proof.visual) === digest(visual(variant)), 'Missing or mismatched whole-library variant coverage: ' + record.id + ':' + gender);
    }
    const preferred = record.prenatal ? record.variants.prenatal || record.variants.female : record.variants.male;
    assert.deepEqual(canonical(visual(record)), canonical(visual(preferred)), 'Default visual differs from profile: ' + record.id);
  }
  return {files: [...files].sort(), animatedExercises, reviewedVariants: records.size, catalogVariants, keyframes,
    reviewedSourceCells: usedReviews.size, reviewedSources: usedSources.size};
}

function fileRecord(stage, relative) {
  let bytes = fs.readFileSync(ordinaryFile(stage, relative));
  // Repository text can be checked out with CRLF on Windows; media bytes stay exact.
  if (/\.(?:json|js|css|svg)$/.test(relative)) bytes = Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));
  return {path: relative, sha256: sha256(bytes), bytes: bytes.length};
}

function createAnatomyManifest(stage) {
  const baseline = read(ordinaryFile(stage, BASELINE_PATH)), catalog = read(ordinaryFile(stage, 'dist/exercises.json'));
  const provenance = read(ordinaryFile(stage, PROVENANCE_PATH)), review = read(ordinaryFile(stage, REVIEW_PATH));
  const legacy = require('./verify-motion-package.cjs');
  const classification = legacy.animationCatalog(catalog);
  legacy.validateStaticGuides(stage, classification.guides);
  legacy.validateEquipmentReferences(stage, classification.equipmentReferences);
  const result = validateAnatomyInputs(stage, baseline, catalog, provenance, review);
  assert.equal(result.animatedExercises, 429, 'Anatomy release must cover all 429 animated exercises');
  assert.equal(result.reviewedVariants, 844, 'Anatomy release must cover 836 native and 8 retained source variants');
  assert.equal(result.catalogVariants, 872, 'Anatomy release must preserve all 872 profile/alias variants');
  const files = new Set([...result.files, BASELINE_PATH, REVIEW_PATH, PROVENANCE_PATH, 'dist/clean-animation.js', 'dist/clean-animation.css']);
  for (const record of catalog) for (const value of [record, ...Object.values(record.variants || {})])
    for (const asset of [value.image, value.poster, value.animation?.atlas].filter(Boolean)) files.add('dist/' + asset);
  return {schemaVersion: 2, reviewedExercises: 425, totalAnimatedExercises: result.animatedExercises, pendingExercises: 0,
    reviewedVariants: result.reviewedVariants, catalogVariants: result.catalogVariants, keyframes: result.keyframes,
    reviewedSourceCells: result.reviewedSourceCells, reviewedSources: result.reviewedSources,
    baselinePath: BASELINE_PATH, baselineCatalogSha256: digest(baseline), nonVisualCatalogSha256: digest(catalog.map(nonVisual)),
    animationCatalogSha256: digest(catalog.filter(record => record.animation).map(record => ({id: record.id, ...visual(record), variants: record.variants}))),
    sourceReviewPath: REVIEW_PATH, sourceReviewSha256: digest(review), poseProvenancePath: PROVENANCE_PATH, poseProvenanceSha256: digest(provenance),
    files: [...files].sort().map(relative => fileRecord(stage, relative))};
}

function verifyAnatomyRelease(stage, manifest, release) {
  const actual = createAnatomyManifest(stage);
  assert.deepEqual(manifest, actual, 'Anatomy package differs from reviewed sources, visual decisions or packed files');
  assert(release?.schemaVersion === 2 && release.reviewedExercises === 425 && release.pendingExercises === 0 && release.lossless === true &&
    release.sourceCellReviewVerified === true && release.nativeWholePosePanels === true && release.pixelIdentityVerifiedForEveryPackedKeyframe === true,
    'Incomplete anatomy release approval');
  assert.equal(release.variants, actual.catalogVariants, 'Anatomy release variant count differs');
  assert.equal(release.keyframes, actual.keyframes, 'Anatomy release keyframe count differs');
  assert.equal(release.anatomyManifestSha256, digest(actual), 'Release does not bind the reviewed anatomy manifest');
  return {passed: true, schemaVersion: 2, reviewedExercises: actual.reviewedExercises, totalAnimatedExercises: actual.totalAnimatedExercises,
    pendingExercises: 0, variants: actual.catalogVariants, reviewedSourceVariants: actual.reviewedVariants,
    reviewedSourceCells: actual.reviewedSourceCells, keyframes: actual.keyframes, motionFiles: actual.files.length,
    animationCatalogSha256: actual.animationCatalogSha256};
}

module.exports = {BASELINE_PATH, REVIEW_PATH, PROVENANCE_PATH, MANIFEST_PATH, digest, imageInfo, reviewIndex, validateWholePanelRegions,
  verifyCatalogPreservation, validateAnatomyInputs, createAnatomyManifest, verifyAnatomyRelease};
if (require.main === module) {
  try {
    const stage = path.resolve(process.argv[2] || '.');
    console.log(JSON.stringify(verifyAnatomyRelease(stage, read(ordinaryFile(stage, MANIFEST_PATH)), read(ordinaryFile(stage, 'dist/motion-release.json'))), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
