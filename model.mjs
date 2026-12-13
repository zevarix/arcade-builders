// Geometry is stored in inches, independent of screen zoom and display units.
export const PART_TYPES = Object.freeze({
  stick: {label:'Joystick', diameter:2.2, hole:1.125, color:'#17191c'},
  button: {label:'Action button', diameter:1.32, hole:1.125, color:'#bd252b'},
  auxiliary: {label:'Auxiliary button', diameter:1.32, hole:1.125, color:'#f2f0e9'}
});
export const COLORS = ['#17191c','#bd252b','#e87722','#f6c744','#38a66b','#287cc6','#7449a8','#d75d96','#f2f0e9','#74777d'];
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const round=v=>Math.round(v*10000)/10000;
const number=(v,min,max,label)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new Error('Invalid '+label);return v;};
const color=v=>{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))throw new Error('Invalid color');return v.toLowerCase();};
const name=(v,max=60)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw new Error('Invalid label');return v;};
const id=v=>{if(typeof v!=='string'||!/^[a-z0-9_-]{1,64}$/i.test(v))throw new Error('Invalid part ID');return v;};
export function createPart(kind,partId,x,y,label){
  const type=PART_TYPES[kind];
  if(!Object.hasOwn(PART_TYPES,kind))throw new Error('Unknown component');
  return {id:partId,kind,label:label??type.label,x,y,diameter:type.diameter,hole:type.hole,color:type.color,rim:'#17191c'};
}
export function defaultDesign(){
  const parts=[createPart('stick','stick',4.25,6.1)];
  for(let row=0;row<2;row++)for(let col=0;col<3;col++){
    const n=row*3+col+1;
    parts.push({...createPart('button','b'+n,round(9.4+1.7*col),round(5.1+1.65*row+[.35,0,.15][col]),'Button '+n),color:row===0?'#17191c':'#bd252b'});
  }
  parts.push(createPart('auxiliary','coin',7.95,2.2,'Coin'),createPart('auxiliary','start',9.95,2.2,'Start'));
  return {version:1,panel:{width:18,depth:12,thickness:.75,radius:.25,color:'#b04b2c',trim:'#17191c'},parts,groups:[]};
}
export function normalizeDesign(raw){
  if(!raw||raw.version!==1||!raw.panel||!Array.isArray(raw.parts)||raw.parts.length>100)throw new Error('Unsupported design file');
  const p=raw.panel;
  const width=number(p.width,4,60,'panel width'),depth=number(p.depth,4,60,'panel depth');
  const panel={width,depth,thickness:number(p.thickness,.125,2,'panel thickness'),radius:number(p.radius,0,Math.min(width,depth)/2,'corner radius'),color:color(p.color),trim:color(p.trim)};
  const ids=new Set();
  const parts=raw.parts.map(p=>{
    if(!p||!Object.hasOwn(PART_TYPES,p.kind))throw new Error('Unknown component');
    const partId=id(p.id);if(ids.has(partId))throw new Error('Duplicate part ID');ids.add(partId);
    const diameter=number(p.diameter,.25,8,'visible diameter');
    return {id:partId,kind:p.kind,label:name(p.label),x:number(p.x,-100,100,'X'),y:number(p.y,-100,100,'Y'),diameter,hole:number(p.hole,.125,diameter,'hole diameter'),color:color(p.color),rim:color(p.rim)};
  });
  const rawGroups=raw.groups===undefined?[]:raw.groups;
  if(!Array.isArray(rawGroups)||rawGroups.length>100)throw new Error('Invalid groups');
  const groupIds=new Set(),memberships=new Set();
  const groups=rawGroups.map(g=>{
    if(!g||!Array.isArray(g.members)||g.members.length>100)throw new Error('Invalid group');
    const groupId=id(g.id);
    if(groupIds.has(groupId))throw new Error('Duplicate group ID');
    groupIds.add(groupId);
    const members=g.members.map(member=>{
      if(!ids.has(member)||memberships.has(member))throw new Error('Invalid or duplicate group member');
      memberships.add(member);
      return member;
    });
    return {id:groupId,label:name(g.label),members};
  });
  return {version:1,panel,parts,groups};
}
export function resizePanel(design,width,depth){
  return normalizeDesign({...design,panel:{...design.panel,width,depth,radius:Math.min(design.panel.radius,width/2,depth/2)}});
}
export function groupForPart(design,partId){
  return (design.groups??[]).find(g=>g.members.includes(partId));
}
export function createGroup(design,groupId,label,members=[]){
  return normalizeDesign({...design,groups:[...(design.groups??[]),{id:groupId,label,members:[...members]}]});
}
export function setGroupMember(design,groupId,partId,include){
  if(!design.parts.some(p=>p.id===partId)||!(design.groups??[]).some(g=>g.id===groupId))throw new Error('Unknown group or component');
  const groups=design.groups.map(g=>{
    if(g.id===groupId){
      if(include&&g.members.includes(partId))return g;
      return {...g,members:include?[...g.members,partId]:g.members.filter(m=>m!==partId)};
    }
    return include?{...g,members:g.members.filter(m=>m!==partId)}:g;
  });
  return normalizeDesign({...design,groups});
}
export function removeGroup(design,groupId){
  return normalizeDesign({...design,groups:(design.groups??[]).filter(g=>g.id!==groupId)});
}
export function deletePart(design,partId){
  return normalizeDesign({...design,parts:design.parts.filter(p=>p.id!==partId),groups:(design.groups??[]).map(g=>({...g,members:g.members.filter(m=>m!==partId)}))});
}
export function movePart(design,partId,x,y,snap=0){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(snap)||snap<0)throw new Error('Invalid position');
  const snapTo=v=>snap?Math.round(v/snap)*snap:v;
  const group=groupForPart(design,partId);
  if(group&&group.members.length>1){
    const anchor=design.parts.find(p=>p.id===partId);
    const ids=new Set(group.members);
    const members=design.parts.filter(p=>ids.has(p.id));
    // Compute one legal translation for the entire group. Never clamp or snap individual members.
    const axis=(key,size,target)=>{
      if(target===anchor[key])return 0;
      let min=-Infinity,max=Infinity;
      for(const p of members){
        const radius=p.diameter/2;
        min=Math.max(min,radius-p[key],-100-p[key]);
        max=Math.min(max,size-radius-p[key],100-p[key]);
      }
      // A group larger than the panel cannot fit on this axis; retain its spacing and position.
      if(min>max)return 0;
      // If imported/resized geometry is outside the panel, permit movement toward it without jumping.
      return clamp(snapTo(target)-anchor[key],Math.min(0,min),Math.max(0,max));
    };
    const dx=axis('x',design.panel.width,x),dy=axis('y',design.panel.depth,y);
    return {...design,parts:design.parts.map(p=>ids.has(p.id)?{...p,x:p.x+dx,y:p.y+dy}:p)};
  }
  return {...design,parts:design.parts.map(p=>{
    if(p.id!==partId)return p;
    const rx=Math.min(p.diameter/2,design.panel.width/2),ry=Math.min(p.diameter/2,design.panel.depth/2);
    return {...p,x:round(clamp(snapTo(x),rx,design.panel.width-rx)),y:round(clamp(snapTo(y),ry,design.panel.depth-ry))};
  })};
}
export function inspectDesign(design){
  const warnings=[],{width,depth,radius}=design.panel;
  for(const p of design.parts){
    const r=p.diameter/2;
    const dx=Math.max(radius-p.x,p.x-(width-radius),0);
    const dy=Math.max(radius-p.y,p.y-(depth-radius),0);
    if(p.x-r<0||p.x+r>width||p.y-r<0||p.y+r>depth||(radius>0&&dx>0&&dy>0&&Math.hypot(dx,dy)+r>radius))warnings.push(p.label+' extends beyond the panel edge.');
  }
  for(let i=0;i<design.parts.length;i++)for(let j=i+1;j<design.parts.length;j++){
    const a=design.parts[i],b=design.parts[j];
    if(Math.hypot(a.x-b.x,a.y-b.y)<(a.diameter+b.diameter)/2-1e-6)warnings.push(a.label+' / '+b.label+' overlap.');
  }
  return warnings;
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function svgDocument(raw,mode='layout'){
  const d=normalizeDesign(raw),p=d.panel,drill=mode==='drill';
  const parts=d.parts.map(b=>{
    const r=(drill?b.hole:b.diameter)/2;
    const common='<g data-part="'+esc(b.id)+'"><title>'+esc(b.label)+'</title>';
    if(drill)return common+'<circle cx="'+b.x+'" cy="'+b.y+'" r="'+r+'" fill="none" stroke="#000" stroke-width=".025"/><path d="M'+(b.x-.18)+' '+b.y+'h.36M'+b.x+' '+(b.y-.18)+'v.36" fill="none" stroke="#000" stroke-width=".018"/></g>';
    return common+'<circle cx="'+b.x+'" cy="'+b.y+'" r="'+r+'" fill="'+b.rim+'"/><circle cx="'+b.x+'" cy="'+b.y+'" r="'+(r*(b.kind==='stick'?.59:.79))+'" fill="'+b.color+'"/></g>';
  }).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="'+p.width+'in" height="'+p.depth+'in" viewBox="0 0 '+p.width+' '+p.depth+'">\n<title>Arcade Builders — '+(drill?'provisional drilling layout':'controller layout')+'</title>\n<rect x=".025" y=".025" width="'+(p.width-.05)+'" height="'+(p.depth-.05)+'" rx="'+p.radius+'" fill="'+(drill?'white':p.color)+'" stroke="'+(drill?'black':p.trim)+'" stroke-width=".05"/>\n'+parts+'\n</svg>\n';
}
