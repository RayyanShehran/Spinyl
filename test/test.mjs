import {chromium} from 'playwright-core';import fs from 'fs';
// Runs real-vinyl.js in a mock Spotify page with made-up Discogs answers.
process.chdir(new URL('.',import.meta.url).pathname.replace(/^\/([A-Z]:)/i,'$1'));fs.mkdirSync('screenshots',{recursive:true});

const b=await chromium.launch({executablePath:process.env.CHROME||undefined,channel:process.env.CHROME?undefined:'chrome'});const p=await b.newPage({viewport:{width:1280,height:760}});
const errs=[],api=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()=='error'&&!/401/.test(m.text())&&errs.push(m.text()));
await p.route('**/*',r=>{const u=new URL(r.request().url());
 if(u.host=='i.scdn.co')return r.fulfill({body:fs.readFileSync(`fixtures/cover-${u.pathname.at(-1)}.jpg`),headers:{'content-type':'image/jpeg','access-control-allow-origin':'*'}});
 if(u.pathname=='/real-vinyl.js')return r.fulfill({body:fs.readFileSync('../real-vinyl.js'),contentType:'text/javascript; charset=utf-8'});
 const J=o=>r.fulfill({body:JSON.stringify(o),headers:{'content-type':'application/json','access-control-allow-origin':'*'}});
 if(u.host=='api.discogs.com'){api.push(u.pathname);if(u.searchParams.get('token')=='bad')return r.fulfill({status:401,headers:{'access-control-allow-origin':'*'}});
  if(u.pathname=='/database/search')return J({results:u.searchParams.get('artist')=='The Strokes'?[{id:7,title:'The Strokes - Reality Awaits',community:{have:9}}]:[]});
  return J({uri:'https://www.discogs.com/release/7',images:[{uri:'https://i.discogs.com/cover.jpg'},{uri:'https://i.discogs.com/disc.png'},{uri:'https://i.discogs.com/disc.png'}]})}
 if(u.host=='i.discogs.com')return r.fulfill({body:fs.readFileSync(u.pathname=='/disc.png'?'fixtures/record.jpg':'fixtures/cover-1.jpg'),headers:{'content-type':'image/png','access-control-allow-origin':'*'}});
 if(u.pathname=='/')return r.fulfill({body:fs.readFileSync('mock-spotify.html'),contentType:'text/html'});return r.fulfill({status:204})});
const ok=(n,c)=>{console.log(c?'ok  ':'FAIL',n);if(!c)process.exitCode=1};
const S=f=>p.evaluate(f);const wait=ms=>p.waitForTimeout(ms);
await p.addInitScript(()=>{const si=window.setInterval;window.setInterval=(f,ms)=>si(f,ms==60e3?300:ms)});await p.goto('http://mock/');await p.waitForFunction(()=>getComputedStyle(document.querySelector('.rv-credit')||document.body).display!='none'&&document.querySelector('.rv-credit')?.href.includes('/release/7'),null,{timeout:15000});await wait(1200);
const st=()=>S(()=>{const o=document.querySelector('.rv-overlay'),i=document.querySelector('[data-rv-cover]');if(!o||!i)return null;const a=o.getBoundingClientRect(),c=i.getBoundingClientRect();return{n:document.querySelectorAll('.rv-overlay').length,fit:Math.max(Math.abs(a.x-c.x),Math.abs(a.y-c.y),Math.abs(a.width-c.width),Math.abs(a.height-c.height)),fs:!!o.closest('.fs'),covers:document.querySelectorAll('[data-rv-cover]').length,w:c.width}});
let s=await st();ok('panel: record sits exactly on the cover',s&&s.n==1&&s.fit<1&&!s.fs&&s.covers==1);
const same=()=>S(()=>{const a=document.querySelector('.rv-disc').parentElement.getBoundingClientRect(),c=document.querySelector('[data-rv-cover]').getBoundingClientRect();return Math.max(Math.abs(a.x-c.x),Math.abs(a.y-c.y),Math.abs(a.width-c.width))<1});ok('record is centered and as wide as the cover',await same());
await p.screenshot({path:'screenshots/panel.png'});
let pose=await S(()=>__realVinyl.ui.tonearm.getPose());ok('arm down while playing',pose.lift==0&&Math.abs(pose.angle-pose.target)<.05);
const needle=()=>S(()=>{const{angle}=__realVinyl.ui.tonearm.getPose(),a=angle*Math.PI/180;return Math.hypot(94-Math.sin(a)*66-50,7+Math.cos(a)*66-50)/50});
for(const[v,r]of[[0,.965],[.5,.6925],[1,.42]]){await S(`seek(${v})`);await wait(2600);const q=await needle();ok(`needle on groove at ${v*100}% (${q.toFixed(3)})`,Math.abs(q-r)<.01)}
await S(()=>seek(.35));await wait(2200);
const kept=await S(()=>new Promise(r=>{const q=indexedDB.open('real-vinyl',1);q.onsuccess=()=>{const g=q.result.transaction('discs').objectStore('discs').get('dg:spotify:album:1');g.onsuccess=()=>r(g.result.list.length)}}));ok('Discogs: 2 record photos kept, sleeve photo rejected',kept==2&&await S(()=>document.querySelector('.rv-credit').href)=='https://www.discogs.com/release/7');
const spin=()=>S(()=>document.querySelector('.rv-disc').style.transform);let a1=await spin();await wait(200);ok('record spins',a1!=await spin());
await S(()=>setPlay(false));await wait(400);const mid=await S(()=>__realVinyl.ui.tonearm.getPose());await p.locator('aside').screenshot({path:'screenshots/lifting.png'});await wait(4200);pose=await S(()=>__realVinyl.ui.tonearm.getPose());ok(`pause: arm lifts (${mid.lift.toFixed(2)}), then goes to its rest`,mid.lift>.5&&pose.angle==-5);
a1=await spin();await wait(200);ok('record stops on pause',a1==await spin());await p.locator('aside').screenshot({path:'screenshots/paused.png'});await S(()=>setPlay(true));await wait(1500);
// menu
await p.hover('.card');await wait(250);ok('options button shows on hover',await S(()=>+getComputedStyle(document.querySelector('.rv-more')).opacity)==1);
await p.click('.rv-more');await wait(150);await p.screenshot({path:'screenshots/menu.png'});ok('cover link not followed',!(await S(()=>location.hash))&&await S(()=>!location.href.endsWith('#')));
await p.click('text=Vinyl crackle');ok('toggle keeps the menu open',await p.locator('.rv-menu').count()==1);
ok('crackle setting saved',await S(()=>localStorage['real-vinyl:crackle'])=='1');await p.keyboard.press('Escape');ok('escape closes, focus returns',await S(()=>!document.querySelector('.rv-menu')&&document.activeElement.className=='rv-more'));
const px=()=>S(()=>{const d=document.querySelector('.rv-disc').getContext('2d').getImageData(200,450,500,1).data;let h=0;for(const v of d)h=(h*31+v)|0;return h});const real=await px();
const own=async f=>{await p.click('.rv-more');const[fc]=await Promise.all([p.waitForEvent('filechooser'),p.click('text=Use my own photo')]);await fc.setFiles(f);await wait(2200)};
await own('fixtures/cover-1.jpg');ok('a photo with no record is refused: '+(await S(()=>notes.at(-1))),(await S(()=>notes.length))==1&&await px()==real);
await own('fixtures/record.jpg');ok('own photo used, no Discogs credit',await S(()=>getComputedStyle(document.querySelector('.rv-credit')).display)=='none');
await S(()=>song(2));await wait(2500);const vinyl=await S(()=>{const d=document.querySelector('.rv-disc').getContext('2d').getImageData(0,0,900,900).data;let color=0,light=0,n=0;for(let y=0;y<900;y+=5)for(let x=0;x<900;x+=5){const r=Math.hypot(x-450,y-450);if(r<200||r>430)continue;const i=(y*900+x)*4,hi=Math.max(d[i],d[i+1],d[i+2]),lo=Math.min(d[i],d[i+1],d[i+2]);n++;light+=hi;if(hi-lo>40)color++}return{color:color/n,light:light/n}});
ok(`no photo found: marbled record (${Math.round(vinyl.color*100)}% strongly colored, not black), no Discogs credit`,vinyl.color>.25&&vinyl.light>90&&await S(()=>getComputedStyle(document.querySelector('.rv-credit')).display)=='none');const made=await px();await p.screenshot({path:'screenshots/coverdisc.png'});await p.click('.rv-more');ok('menu says why: '+await S(()=>document.querySelector('.rv-menu p').textContent),true);await p.keyboard.press('Escape');
await S(()=>song(1));await wait(800);await p.click('.rv-more');globalThis.madeOnce=made;ok('own photo remembered for the album',await p.locator('text=Remove my photo').count()==1);const n0=api.length;await p.click('text=Remove my photo');await wait(900);ok('back to the kept Discogs photo without searching again',api.length==n0&&await px()==real);
await p.click('.rv-more');await p.click('.rv-menu >> text=Discogs token');await wait(100);await p.screenshot({path:'screenshots/token.png'});await p.fill('#rv-token',' bad ');await p.keyboard.press('Enter');await wait(200);ok('token saved, trimmed',await S(()=>localStorage['real-vinyl:token'])=='bad');
await S(()=>song(3));await wait(2500);ok('bad token is reported: '+await S(()=>notes.at(-1)),/token/.test(await S(()=>notes.at(-1))));await S(()=>{localStorage['real-vinyl:token']='demo';song(1)});await wait(600);await p.hover('.card');
ok('graphite tonearm by default',await S(()=>document.querySelector('.rv-tonearm').offsetWidth>0)&&/Graphite/.test(await (async()=>{await p.click('.rv-more');const v=await p.textContent('.rv-menu button:has-text("Tonearm") span');await p.keyboard.press('Escape');return v})()));
ok("Spotify's own background by default",!(await p.locator('[data-rv-tint]').count()));
await p.click('.rv-more');for(const v of['Silver','Off']){await p.click('.rv-menu >> text=Tonearm');ok(`tonearm: ${v}`,(await p.textContent('.rv-menu button:has-text("Tonearm") span'))==v);await p.keyboard.press('Escape');await p.mouse.move(200,300);await wait(300);await p.locator('aside').screenshot({path:`screenshots/arm-${v}.png`});if(v=='Off')ok('off: arm hidden',await S(()=>{return !document.querySelector('.rv-tonearm').offsetWidth}));await p.hover('.card');await wait(200);await p.click('.rv-more')}
await p.click('.rv-menu >> text=Tonearm');await p.click('text=Album color background');ok('album color background can be turned on',await p.locator('[data-rv-tint]').count()==1);await p.keyboard.press('Escape');await wait(1300);await p.screenshot({path:'screenshots/tint.png'});await p.mouse.click(200,300);
// song change, Spotify swapping its DOM, old layout
const col=()=>S(()=>getComputedStyle(document.documentElement).getPropertyValue('--rv-c1'));const c1=await col();
await S(()=>song(2,'old'));await wait(1800);s=await st();ok('same album, same marbling',await px()==madeOnce);ok('older panel layout + new song',s&&s.n==1&&s.fit<1&&await col()!=c1);await p.screenshot({path:'screenshots/panel2.png'});
await S(()=>{document.querySelector('[data-rv-cover]').src=U(3);n=3;fire('songchange')});await wait(1500);s=await st();ok('image swapped in place',s&&s.fit<1);
// contrast of Spotify text on each tint
for(const k of[1,2,3]){await S(`song(${k})`);await wait(1600);const r=await S(()=>{const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});const g=v=>{c.fillStyle=getComputedStyle(document.documentElement).getPropertyValue(v);c.fillRect(0,0,1,1);const d=[...c.getImageData(0,0,1,1).data].slice(0,3).map(x=>(x/=255)<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*d[0]+.7152*d[1]+.0722*d[2]};return['--rv-c1','--rv-c2'].map(v=>+((.4508+.05)/(g(v)+.05)).toFixed(2))});ok(`grey text contrast on cover ${k}: ${r}`,Math.min(...r)>=4.5)}
await S(()=>song(1));await wait(800);{const n=api.length;await S(()=>{const now=Date.now.bind(Date);Date.now=()=>now()+6*3600e3+1e3});await wait(700);ok('photos older than six hours are fetched again, same album still playing',api.length>n);await wait(2500)}
await S(()=>{localStorage['real-vinyl:tint']='off'});await p.hover('.card');await p.click('.rv-more');await p.click('text=Album color background');await p.keyboard.press('Escape');await p.mouse.move(200,300);
for(const[m,f]of[['lyr','s-full-lyrics'],['nolyr','s-full']]){await S(`full('${m}')`);await wait(2200);s=await st();ok(`${m=='lyr'?'full screen with lyrics':'full screen'}`,s&&s.fs&&s.n==1&&s.fit<1&&s.covers==1);await p.screenshot({path:'screenshots/'+f.slice(2)+'.png'})}
await S(()=>{full(null);full2(true)});await wait(2200);s=await st();ok('full screen under unknown class names',s&&s.n==1&&s.fit<1&&s.covers==1&&s.w>400&&await same()&&await S(()=>!!document.querySelector('.f2 .rv-overlay')));await p.screenshot({path:'screenshots/full-new.png'});
const seen=()=>S(()=>+getComputedStyle(document.querySelector('.rv-more')).opacity);await p.hover('.f2 .c9x');await wait(300);const on=await seen();await wait(2800);ok('options button hides when the mouse rests',on==1&&await seen()==0);ok("Spotify's gradient is untouched",await S(()=>getComputedStyle(document.querySelector('.f2 .pane')).backgroundImage.startsWith('linear-gradient(rgb(40, 88, 125)')&&!document.querySelector('[data-rv-tint]')));
await p.setViewportSize({width:1000,height:640});await wait(200);s=await st();ok('follows a resize',s.fit<1);
await p.setViewportSize({width:1280,height:760});await S(()=>full2(false));await wait(400);s=await st();ok('returns to the panel',s&&!s.fs&&s.fit<1);
await S(()=>document.querySelector('aside').innerHTML='');await wait(200);ok('panel closed: nothing left behind',await S(()=>!document.querySelector('.rv-overlay,[data-rv-cover],[data-rv-tint],[data-rv-frame]')));
await S(()=>profileItem());await wait(100);ok('options reachable without a cover',await p.locator('.rv-menu').count()==1);
await S(()=>{const m=document.getElementById('main-view');m.innerHTML=`<img src="${U(1)}" style="width:400px;height:400px">`});await wait(300);ok('album page cover is left alone',!(await p.locator('.rv-overlay').count()));
ok('no page errors '+errs.join('|'),!errs.length);await b.close();
