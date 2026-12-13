import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, resizePanel, movePart, inspectDesign, svgDocument, createPart } from './model.mjs';
test('preserves the dockable layout and editable panel dimensions', () => {
  const design = defaultDesign();
  assert.equal(design.parts.length, 9);
  assert.equal(design.panel.width,18);
  assert.equal(design.panel.depth,12);
  assert.equal(design.parts.find(p=>p.id==='b1').x,9.4);
  const resized=resizePanel(design,20,14);
  assert.equal(resized.panel.width,20);
  assert.deepEqual(resized.parts,design.parts);
});
test('movement preserves dimensions, snaps, and clamps the selected part',()=>{
  const d=defaultDesign();
  const m=movePart(d,'stick',100,-4,.125);
  assert.equal(m.parts[0].x,16.9);
  assert.equal(m.parts[0].y,1.1);
  assert.deepEqual(m.parts.slice(1),d.parts.slice(1));
});
test('warnings flag visible overlaps and components outside resized panel',()=>{
  const d=defaultDesign();
  const m=movePart(d,'b1',d.parts[0].x,d.parts[0].y);
  assert.ok(inspectDesign(m).some(w=>w.includes('overlap')));
  assert.ok(inspectDesign(resizePanel(d,8,6)).some(w=>w.includes('edge')));
});
test('validates file imports and rejects malformed geometry and colors',()=>{
  const d=defaultDesign();
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(d))),d);
  assert.throws(()=>normalizeDesign({...d,panel:{...d.panel,width:NaN}}));
  assert.throws(()=>normalizeDesign({...d,parts:[{...d.parts[0],color:'"><script>'}]}));
  assert.throws(()=>normalizeDesign({...d,parts:[d.parts[0],d.parts[0]]}));
});
test('creates independent parts and exports true-scale SVG with escaped names',()=>{
  const d=defaultDesign();
  const part=createPart('button','new',4,4);
  assert.equal(part.kind,'button');
  d.parts.push({...part,label:'A&B <test>'});
  const svg=svgDocument(d);
  assert.match(svg,/width="18in" height="12in"/);
  assert.match(svg,/A&amp;B &lt;test&gt;/);
  assert.match(svgDocument(d,'drill'),/data-part="new"/);
  assert.doesNotMatch(svgDocument(d,'drill'),/fill="#b04b2c"/);
});