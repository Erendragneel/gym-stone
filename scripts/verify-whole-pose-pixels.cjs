'use strict';
// Read-only reproduction of every native source panel. Visual review remains a separate gate.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const sharp = require(process.env.GYM_STONE_SHARP_MODULE || 'sharp');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
async function sourcePanel(bytes, o, index) {
  if (o.kind === 'gif-native-holds') return sharp(bytes, {page: index, pages: 1}).extract({left: 0, top: 72, width: 768, height: 512}).flatten({background: '#fff'}).png().toBuffer();
  if (o.sourceRects?.[index]) {
    const panel = await sharp(bytes).extract(o.sourceRects[index]).flatten({background: '#fff'}).png().toBuffer();
    return o.panelCanvas ? sharp({create: {...o.panelCanvas, channels: 3, background: '#fff'}}).composite([{input: panel, ...(o.panelOffsets?.[index] || {left: 0, top: 0})}]).png().toBuffer() : panel;
  }
  const m = await sharp(bytes).metadata(), [cols, rows] = o.grid, x = index % cols, y = Math.floor(index / cols), t = o.trim;
  assert(y < rows);
  return sharp(bytes).extract({left: Math.floor(x*m.width/cols)+t, top: Math.floor(y*m.height/rows)+t,
    width: Math.floor((x+1)*m.width/cols)-Math.floor(x*m.width/cols)-2*t,
    height: Math.floor((y+1)*m.height/rows)-Math.floor(y*m.height/rows)-2*t}).flatten({background: '#fff'}).png().toBuffer();
}
async function verify(root) {
  const records = JSON.parse(fs.readFileSync(path.join(root, 'dist/anatomy-pose-provenance.json'))).records;
  let variants = 0, poses = 0, retained = 0, cursor = 0;
  await Promise.all(Array.from({length: 4}, async () => { while (cursor < records.length) {
    const r = records[cursor++], label = r.id+':'+r.gender;
    const bytes = fs.readFileSync(path.join(root, r.source));
    assert.equal(digest(bytes), r.sourceHash, label+' source changed');
    if (r.sourceKind === 'retained-reviewed-atlas') { retained++; continue; }
    const a = r.visual.animation, atlas = await sharp(path.join(root, 'dist', a.atlas)).removeAlpha().raw().toBuffer({resolveWithObject: true});
    let first;
    for (let i = 0; i < r.sourceCells.length; i++) {
      const panel = await sourcePanel(bytes, r.operations, r.sourceCells[i]);
      const art = await sharp(panel).resize(384, 384, {fit: 'contain', background: '#fff', withoutEnlargement: false}).png().toBuffer();
      const expected = await sharp({create: {width: 420, height: 420, channels: 3, background: '#fff'}}).composite([{input: art, left: 18, top: 18}]).removeAlpha().raw().toBuffer();
      const actual = await sharp(atlas.data, {raw: atlas.info}).extract({left: i%a.columns*420, top: Math.floor(i/a.columns)*420, width: 420, height: 420}).raw().toBuffer();
      assert.equal(digest(expected), r.poseHashes[i], label+' source pose '+i+' differs');
      assert(actual.equals(expected), label+' packed pose '+i+' differs');
      if (i === 0) first = expected;
      poses++;
    }
    const poster = await sharp({create: {width: 600, height: 484, channels: 3, background: '#fff'}}).composite([{input: first, raw: {width: 420, height: 420, channels: 3}, left: 90, top: 32}]).removeAlpha().raw().toBuffer();
    assert(poster.equals(await sharp(path.join(root, 'dist', r.visual.poster)).removeAlpha().raw().toBuffer()), label+' poster differs');
    variants++;
    if ((variants+retained)%100 === 0) console.log('Verified '+(variants+retained)+'/'+records.length+' whole-pose variants');
  }}));
  return {passed: true, nativeVariants: variants, nativePoses: poses, retainedVariants: retained};
}
module.exports = {sourcePanel, verify};
if (require.main === module) verify(path.resolve(process.argv[2] || '.')).then(r => console.log(JSON.stringify(r))).catch(e => {console.error(e); process.exitCode = 1;});
