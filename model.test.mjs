import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesign, normalizeDesign, resizePanel, movePart, inspectDesign, svgDocument, createPart, createGroup, groupForPart, setGroupMember, removeGroup, deletePart } from './model.mjs';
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

test('groups preserve relative geometry and only move members',()=>{
  const d=defaultDesign();
  const g=createGroup(d,'actions','Action buttons',['b1','b2','b3']);
  assert.deepEqual(g.parts,d.parts);
  const moved=movePart(g,'b2',13.2,6.25,.125);
  const old=g.parts.find(p=>p.id==='b2'),anchor=moved.parts.find(p=>p.id==='b2');
  assert.equal(anchor.x,13.25);assert.equal(anchor.y,6.25);
  for(const p of g.parts){
    const q=moved.parts.find(x=>x.id===p.id);
    if(['b1','b2','b3'].includes(p.id)){
      assert.ok(Math.abs((q.x-p.x)-(anchor.x-old.x))<1e-9);
      assert.ok(Math.abs((q.y-p.y)-(anchor.y-old.y))<1e-9);
    }else assert.deepEqual(q,p);
  }
  const edge=movePart(g,'b2',999,999,.125);
  const b1=edge.parts.find(p=>p.id==='b1'),b3=edge.parts.find(p=>p.id==='b3');
  assert.ok(Math.abs(b3.x+b3.diameter/2-g.panel.width)<1e-9);
  assert.ok(Math.abs(b3.x-b1.x-3.4)<1e-9);
  assert.ok(edge.parts.every(p=>p.x+p.diameter/2<=g.panel.width+1e-9&&p.y+p.diameter/2<=g.panel.depth+1e-9));
});
test('membership edits, transfer, ungroup and deletion preserve surviving geometry',()=>{
  const d=defaultDesign(),g=createGroup(d,'a','Action',['b1','b2']);
  const h=createGroup(g,'b','Other',['coin']);
  const added=setGroupMember(h,'a','b3',true);
  const removed=setGroupMember(added,'a','b2',false);
  const transferred=setGroupMember(removed,'b','b1',true);
  assert.deepEqual(transferred.parts,d.parts);
  assert.deepEqual(transferred.groups.map(g=>g.members),[['b3'],['coin','b1']]);
  assert.equal(groupForPart(transferred,'b1').id,'b');
  const deleted=deletePart(transferred,'coin');
  assert.deepEqual(deleted.groups[1].members,['b1']);
  assert.deepEqual(deleted.parts,d.parts.filter(p=>p.id!=='coin'));
  const ungrouped=removeGroup(deleted,'b');
  assert.deepEqual(ungrouped.parts,deleted.parts);
  assert.equal(groupForPart(ungrouped,'b1'),undefined);
});
test('group metadata round trips, old projects load, malformed membership fails closed',()=>{
  const d=defaultDesign();
  const {groups:ignored,...legacy}=d;
  assert.deepEqual(normalizeDesign(legacy),d);
  const g=createGroup(d,'actions','Action buttons',['b1','b2']);
  assert.deepEqual(normalizeDesign(JSON.parse(JSON.stringify(g))),g);
  assert.throws(()=>normalizeDesign({...g,groups:[{id:'g',label:'Invalid',members:['missing']}]}));
  assert.throws(()=>normalizeDesign({...g,groups:[{id:'g',label:'Invalid',members:['b1','b1']}]}));
  assert.throws(()=>normalizeDesign({...g,groups:[...g.groups,{id:'h',label:'Invalid',members:['b1']}]}));
  assert.equal(svgDocument(g),svgDocument(d));
});
test('oversized groups keep relative spacing after shrinking the panel',()=>{
  const d=createGroup(defaultDesign(),'wide','Wide',['stick','b3']);
  const small=resizePanel(d,5,12);
  const moved=movePart(small,'stick',2,7);
  const a=moved.parts.find(p=>p.id==='stick'),b=moved.parts.find(p=>p.id==='b3');
  assert.equal(a.x,small.parts.find(p=>p.id==='stick').x);
  assert.equal(b.x,small.parts.find(p=>p.id==='b3').x);
  assert.ok(Math.abs(a.y-7)<1e-9);
  assert.ok(Math.abs(b.y-small.parts.find(p=>p.id==='b3').y-(7-6.1))<1e-9);
});
