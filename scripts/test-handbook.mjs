import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readdir,readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {resolve,relative,sep,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';

const mount=process.env.TEST_SITE_BASE??'/arcade-builders';
const docs=mount+'/docs/';
const temp=await mkdtemp(join(tmpdir(),'arcade-pages-test-'));
const output=join(temp,'site');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.xml':'application/xml','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.wasm':'application/wasm','.woff2':'font/woff2'};
const assembled=spawnSync(process.execPath,['scripts/assemble-site.mjs',output],{stdio:'inherit'});
if(assembled.status!==0)throw Error('Static site assembly failed');

async function walk(dir){
  const entries=await readdir(dir,{withFileTypes:true});
  return (await Promise.all(entries.map(e=>e.isDirectory()?walk(join(dir,e.name)):join(dir,e.name)))).flat();
}

test('combined Pages build has working handbook navigation, local assets and search',async()=>{
  const server=createServer(async(req,res)=>{
    try{
      const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(mount&&!path.startsWith(mount+'/'))throw Error('outside site');
      const tail=path.slice(mount.length);
      let file=resolve(output,'.'+tail);
      if(file!==output&&!file.startsWith(output+sep))throw Error('outside directory');
      if((await stat(file)).isDirectory())file=join(file,'index.html');
      const data=await readFile(file);
      res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream'});res.end(data);
    }catch{res.writeHead(404);res.end('Not found');}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    const errors=[],badAssets=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.url().startsWith(origin)&&r.status()>=400)badAssets.push(r.url()+' '+r.status());});
    await page.goto(origin+mount+'/');
    await page.locator('.component').first().waitFor();
    assert.equal(await page.title(),'Arcade Builders — Controller studio');
    await page.getByRole('link',{name:'Handbook'}).click();
    await page.waitForURL(origin+docs);
    assert.equal(await page.locator('main h1').innerText(),'Arcade Builders Handbook');

    const routes=(await walk(join(output,'docs'))).filter(p=>p.endsWith(sep+'index.html')).map(p=>docs+relative(join(output,'docs'),p).replace(/index\.html$/,'').split(sep).join('/'));
    assert.equal(routes.length,23);
    const seen=new Set();
    for(const route of routes){
      const response=await page.goto(origin+route);
      assert.equal(response.status(),200,route);
      const h1=page.locator('main h1');
      assert.equal(await h1.count(),1,route);
      const refs=await page.locator('main a[href], nav a[href], header a[href]').evaluateAll(els=>els.map(e=>e.href));
      for(const href of refs){
        const target=new URL(href);
        if(target.origin!==origin)continue;
        if(target.pathname.startsWith(mount+'/'))seen.add(target.pathname);
      }
      const broken=await page.locator('main img').evaluateAll(async imgs=>{
        await Promise.all(imgs.map(i=>i.decode().catch(()=>{})));
        return imgs.filter(i=>!i.naturalWidth).map(i=>i.src);
      });
      assert.deepEqual(broken,[],route);
    }
    for(const path of seen){
      const response=await page.request.get(origin+path);
      assert.equal(response.status(),200,path);
    }

    await page.goto(origin+docs);
    const appearance=page.locator('header starlight-theme-select select');
    const colors=()=>page.evaluate(()=>{
      const style=s=>getComputedStyle(document.querySelector(s));
      return {
        mode:document.documentElement.dataset.theme,
        header:style('header.header').backgroundColor,
        headerScheme:style('header.header').colorScheme,
        logo:style('header .site-title img').backgroundColor,
        title:style('header .site-title').color,
        search:style('header button[data-open-modal]').color,
        selector:style('header starlight-theme-select select').color,
        github:style('header .social-icons a').color,
        body:style('body').backgroundColor,
        sidebar:style('.sidebar-pane').backgroundColor
      };
    });
    await appearance.selectOption('light');
    const light=await colors();
    assert.equal(light.mode,'light');
    assert.equal(light.header,'rgb(11, 16, 32)');
    assert.match(light.headerScheme,/dark/);
    assert.equal(light.logo,'rgba(0, 0, 0, 0)');
    assert.equal(light.body,'rgb(247, 247, 244)');
    assert.equal(light.sidebar,'rgb(247, 247, 244)');
    await appearance.selectOption('dark');
    const dark=await colors();
    assert.equal(dark.mode,'dark');
    for(const key of ['header','headerScheme','logo','title','search','selector','github'])assert.equal(dark[key],light[key],key);
    assert.equal(dark.body,'rgb(22, 22, 22)');
    assert.notEqual(dark.sidebar,light.sidebar);
    await appearance.selectOption('light');
    const search=page.getByRole('button',{name:'Search',exact:true});
    await search.click();
    const box=page.getByPlaceholder('Search');
    await box.fill('retaining nut');
    await page.locator('a[href*="panel-and-mounting"]').filter({hasText:/mounting/i}).last().waitFor({timeout:15000});
    // Verify the actual Pagefind index and results, not merely the navigation link.
    const result=page.locator('[data-pagefind-ui] a, .pagefind-ui__result-link, site-search dialog a').filter({hasText:/mounting|hardware|clearance/i}).first();
    await result.waitFor({timeout:15000});
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+docs+'build/panel-and-mounting/');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const menu=page.locator('.sl-menu-button');
    assert.equal(await menu.isVisible(),true);
    assert.equal(await menu.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(11, 16, 32)');
    assert.equal(await menu.evaluate(e=>getComputedStyle(e).color),'rgb(240, 240, 236)');
    await menu.click();
    const mobileAppearance=page.locator('.sidebar-pane starlight-theme-select select');
    await mobileAppearance.selectOption('dark');
    assert.equal(await page.locator('header.header').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(11, 16, 32)');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await mobileAppearance.selectOption('light');
    await menu.click();
    await page.goto(origin+docs);
    await page.getByRole('link',{name:'Open the controller studio',exact:true}).click();
    await page.waitForURL(origin+mount+'/');
    await page.locator('.component').first().waitFor();
    assert.deepEqual(errors,[]);
    assert.deepEqual(badAssets,[]);
    console.log('Verified '+routes.length+' handbook pages, '+seen.size+' unique internal paths, images, search, mobile and editor return at '+mount+'/');
  }finally{
    await browser.close();await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});
  }
});
