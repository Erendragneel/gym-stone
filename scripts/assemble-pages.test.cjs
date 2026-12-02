'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {validateOutput,includeDistPath}=require('./assemble-pages.cjs'),root=path.resolve(__dirname,'..');
test('assembly filters stale anatomy media and all old atlases, retaining compatibility posters',()=>{
 const chosen='assets/anatomy-v1/male-example-0123456789abcdef-atlas.webp',used=new Set([chosen]);
 assert.equal(includeDistPath(chosen,used),true);assert.equal(includeDistPath(chosen.replace('0123456789abcdef','fedcba9876543210'),used),false);assert.equal(includeDistPath('assets/motion-v18/male-example-atlas.webp',used),false);assert.equal(includeDistPath('assets/motion-v18/male-example-poster.webp',used),true);assert.equal(includeDistPath('assets/burpee-motion/male-exp-burpee-atlas.webp',used),true);assert.equal(includeDistPath('assets/anatomy-v1',used),true);
});
test('assembly accepts only a fresh direct-child output, never input dist or a nested descendant',()=>{
 const candidate=path.join(root,'_anatomy-output-validation-only-'+process.pid);assert.equal(validateOutput(candidate),candidate);assert.throws(()=>validateOutput(path.join(root,'dist')),/already exists/);assert.throws(()=>validateOutput(path.join(root,'dist','new-output')),/direct-child/);assert.throws(()=>validateOutput(root),/direct-child/);
});
