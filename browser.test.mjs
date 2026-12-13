import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { serve } from './scripts/serve.mjs';
let browser,server,url;
before(async()=>{server=await serve();url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});});
after(async()=>{await browser?.close();await new Promise(r=>server?server.close(r):r());});
async function open(viewport={width:1440,height:1000}){
  const page=await browser.newPage({viewport,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.locator('.component').first().waitFor();return {page,errors};
}
const change=async(page,id,value)=>{const input=page.locator('#'+id);await input.fill(String(value));await input.press('Tab');};
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('arcade-planner/design-v1')));
test('controller editor: color, dimensions, theme, units, keyboard, drag, undo and persistence',async()=>{
  const {page,errors}=await open();
  try{
    assert.equal(await page.locator('.component').count(),9);
    assert.equal(await page.locator('#theme-palette option').count(),122);
    await page.locator('#part-list').selectOption('b1');
    await page.getByRole('button',{name:'Set face color Blue'}).click();
    assert.equal((await stored(page)).parts.find(p=>p.id==='b1').color,'#287cc6');
    await change(page,'width',20);
    await change(page,'depth',14);
    let d=await stored(page);assert.equal(d.panel.width,20);assert.equal(d.panel.depth,14);assert.equal(d.parts.find(p=>p.id==='b1').x,9.4);
    await page.locator('#theme-palette').selectOption('gaming/arcade/cps2');
    await page.locator('#theme-mode').selectOption('light');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    assert.equal(await page.locator('html').getAttribute('data-palette'),'gaming/arcade/cps2');
    assert.equal((await stored(page)).parts.find(p=>p.id==='b1').color,'#287cc6');
    await page.locator('#units').selectOption('mm');assert.equal(await page.locator('#width').inputValue(),'508');
    await page.locator('#units').selectOption('in');
    await page.locator('[data-id="stick"]').focus();
    await page.keyboard.press('ArrowRight');assert.equal((await stored(page)).parts.find(p=>p.id==='stick').x,4.375);
    const b=await page.locator('[data-id="b2"] circle').first().boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+32,b.y+b.height/2+20,{steps:5});await page.mouse.up();
    d=await stored(page);assert.ok(d.parts.find(p=>p.id==='b2').x>11.1);
    await page.locator('#undo').click();assert.equal((await stored(page)).parts.find(p=>p.id==='b2').x,11.1);
    await page.locator('#redo').click();assert.ok((await stored(page)).parts.find(p=>p.id==='b2').x>11.1);
    await page.reload();await page.locator('.component').first().waitFor();assert.equal(await page.locator('#width').inputValue(),'20');
    assert.equal(await page.locator('html').getAttribute('data-palette'),'gaming/arcade/cps2');
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
});
test('component edits, JSON round trip and actual-scale SVG export',async()=>{
  const {page,errors}=await open();
  try{
    await page.locator('#add-button').click();assert.equal(await page.locator('.component').count(),10);
    await page.locator('#duplicate').click();assert.equal(await page.locator('.component').count(),11);
    await page.locator('#remove').click();assert.equal(await page.locator('.component').count(),10);
    const savePromise=page.waitForEvent('download');await page.locator('#save').click();const download=await savePromise;const data=await readFile(await download.path(),'utf8');
    assert.equal(JSON.parse(data).parts.length,10);
    await page.locator('#view').selectOption('drill');
    const svgPromise=page.waitForEvent('download');await page.locator('#export').click();const svgDownload=await svgPromise;const svg=await readFile(await svgDownload.path(),'utf8');
    assert.match(svg,/width="18in" height="12in"/);assert.match(svg,/provisional drilling layout/);
    await page.locator('#file').setInputFiles({name:'design.json',mimeType:'application/json',buffer:Buffer.from(data)});
    assert.equal(await page.locator('.component').count(),10);
    await page.locator('#file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"version":5}')});
    await page.getByText(/Could not open design:/).last().waitFor();assert.equal(await page.locator('.component').count(),10);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
});
test('mobile canvas and inspector stay inside viewport',async()=>{
  const {page,errors}=await open({width:390,height:844});
  try{
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    assert.equal(await page.locator('.component').count(),9);
    await page.locator('#part-list').selectOption('b3');
    await page.getByRole('button',{name:'Set face color Yellow'}).click();
    assert.equal((await stored(page)).parts.find(p=>p.id==='b3').color,'#f6c744');
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
});
