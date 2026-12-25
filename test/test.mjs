import {chromium} from 'playwright-core';import fs from 'fs';import {spawn} from 'child_process';import {fileURLToPath} from 'url';
// Runs real-vinyl.js in a mock Spotify page with made-up Discogs answers.
// The two halves don't depend on each other, so they run side by side: node test/test.mjs [1|2]
const part=process.argv[2];
if(!part){const codes=await Promise.all(['1','2'].map(n=>new Promise(r=>spawn(process.execPath,[fileURLToPath(import.meta.url),n],{stdio:'inherit'}).on('exit',r))));process.exit(codes.some(Boolean)?1:0)}
process.chdir(new URL('.',import.meta.url).pathname.replace(/^\/([A-Z]:)/i,'$1'));fs.mkdirSync('screenshots',{recursive:true});

const b=await chromium.launch({executablePath:process.env.CHROME||undefined,channel:process.env.CHROME?undefined:'chrome'});const p=await b.newPage({viewport:{width:1280,height:760}});
const errs=[],api=[];let graphite=true,colored=true;p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()=='error'&&!/401/.test(m.text())&&errs.push(m.text()));
await p.route('**/*',r=>{const u=new URL(r.request().url());
 if(u.host=='i.scdn.co')return r.fulfill({body:fs.readFileSync(`fixtures/cover-${u.pathname.at(-1)}.jpg`),headers:{'content-type':'image/jpeg','access-control-allow-origin':'*'}});
 if(u.pathname=='/real-vinyl.js')return r.fulfill({body:fs.readFileSync('../real-vinyl.js'),contentType:'text/javascript; charset=utf-8'});
 const J=o=>r.fulfill({body:JSON.stringify(o),headers:{'content-type':'application/json','access-control-allow-origin':'*'}});
 if(u.host=='api.discogs.com'){api.push(u.pathname);if(u.searchParams.get('token')=='bad')return r.fulfill({status:401,headers:{'access-control-allow-origin':'*'}});
  if(u.pathname=='/database/search')return J({results:u.searchParams.get('artist')=='The Strokes'?[{id:8,title:'The Strokes - Reality Awaits',community:{have:900},formats:[{name:'Vinyl',text:'Black'}]},{id:9,title:'The Strokes - Reality Awaits',community:{have:40},formats:[{name:'Vinyl',text:colored?'Blue Marbled':'180g, red labels'}]},...(graphite?[{id:7,title:'The Strokes - Reality Awaits',community:{have:9},formats:[{name:'Vinyl',text:'Graphite Marbled'}]}]:[])]:[]});
  const rid=u.pathname.split('/').pop();return J({uri:'https://www.discogs.com/release/'+rid,formats:rid==7?[{name:'Vinyl',text:'Graphite Marbled'}]:[],images:[{uri:'https://i.discogs.com/cover.jpg'},{uri:'https://i.discogs.com/disc.png'},{uri:'https://i.discogs.com/disc.png'}]})}
 if(u.host=='i.discogs.com')return r.fulfill({body:fs.readFileSync(u.pathname=='/disc.png'?'fixtures/record.jpg':'fixtures/cover-1.jpg'),headers:{'content-type':'image/png','access-control-allow-origin':'*'}});
 if(u.pathname=='/')return r.fulfill({body:fs.readFileSync('mock-spotify.html'),contentType:'text/html'});return r.fulfill({status:204})});
const ok=(n,c)=>{console.log(c?'ok  ':'FAIL',n);if(!c)process.exitCode=1};
const S=f=>p.evaluate(f);const wait=ms=>p.waitForTimeout(ms);
await p.addInitScript(()=>{const si=window.setInterval;window.setInterval=(f,ms)=>si(f,ms==60e3?300:ms)});await p.goto('http://mock/');await p.waitForFunction(()=>getComputedStyle(document.querySelector('.rv-credit')||document.body).display!='none'&&document.querySelector('.rv-credit')?.href.includes('/release/7'),null,{timeout:15000});await wait(3000);
// The record is a circle around the cover's middle line, at least as big as the cover, over nothing else.
const st=()=>S(()=>{const o=document.querySelector('.rv-overlay'),i=document.querySelector('[data-rv-cover]');if(!o||!i)return null;const q=e=>e.getBoundingClientRect(),d=q(o.querySelector('.rv-record')),c=q(i),v=q(o);
 const root=document.querySelector('[data-rv-tint]')||o.closest('aside,.pane,.fs'),r=q(root),over=[...root.querySelectorAll('h2,h3,.ly p,.fb,.hd,.sub,.tabs,.vids img')].filter(e=>{const g=document.createRange();g.selectNodeContents(e);const b=e.matches('img')?q(e):q(g);return b.width&&b.left<v.right&&b.right>v.left&&b.top<v.bottom&&b.bottom>v.top});
 return{n:document.querySelectorAll('.rv-overlay').length,mid:Math.abs(v.x+v.width/2-c.x-c.width/2),round:Math.abs(d.width-d.height),grow:d.width/c.width,inside:v.left>=r.left&&v.right<=r.right+.5&&v.top>=r.top&&v.bottom<=r.bottom,over:over.length,fs:!!o.closest('.fs'),covers:document.querySelectorAll('[data-rv-cover]').length,w:c.width}});
const good=s=>s&&s.n==1&&s.covers==1&&s.mid<1.5&&s.round<1&&s.inside&&!s.over;
let s,pose;
if(part=='1'){
s=await st();ok(`panel: record in place of the cover, ${s?.grow.toFixed(2)} times as wide`,good(s)&&!s.fs&&s.grow>=1);
await p.screenshot({path:'screenshots/panel.png'});
pose=await S(()=>__realVinyl.ui.tonearm.getPose());ok('arm down while playing',pose.lift==0&&Math.abs(pose.angle-pose.target)<.05);
const needle=()=>S(()=>{const{angle}=__realVinyl.ui.tonearm.getPose(),a=angle*Math.PI/180;return Math.hypot(94-Math.sin(a)*66-50,7+Math.cos(a)*66-50)/50});
for(const[v,r]of[[0,.965],[.5,.6925],[1,.42]]){await S(`seek(${v})`);await wait(2600);const q=await needle();ok(`needle on groove at ${v*100}% (${q.toFixed(3)})`,Math.abs(q-r)<.01)}
await S(()=>seek(.35));await wait(2200);
const kept=await S(()=>new Promise(r=>{const q=indexedDB.open('real-vinyl',1);q.onsuccess=()=>{const g=q.result.transaction('discs').objectStore('discs').get('dg:spotify:album:1');g.onsuccess=()=>r(g.result.list.length)}}));ok('Discogs: graphite pressing first although others are more popular; sleeve photos rejected',kept==6&&await S(()=>document.querySelector('.rv-credit').href)=='https://www.discogs.com/release/7');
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
await S(()=>song(2));await wait(2500);const plain=()=>S(()=>{const o=document.querySelector('.rv-overlay'),i=o.parentElement.querySelector('img');return getComputedStyle(i).opacity=='1'&&!document.querySelector('[data-rv-cover],[data-rv-frame]')&&[...o.children].every(e=>e.className=='rv-more'||!e.offsetWidth)});ok("no photo found: Spotify's cover stays, no record",await plain());await p.screenshot({path:'screenshots/coverdisc.png'});await p.click('.rv-more');ok('menu says why: '+await S(()=>document.querySelector('.rv-menu p').textContent),true);await p.keyboard.press('Escape');
await S(()=>song(1));await wait(800);await p.click('.rv-more');ok('own photo remembered for the album',await p.locator('text=Remove my photo').count()==1);const n0=api.length;await p.click('text=Remove my photo');await wait(900);ok('back to the kept Discogs photo without searching again',api.length==n0&&await px()==real);
await p.click('.rv-more');await p.click('.rv-menu >> text=Discogs token');await wait(100);await p.screenshot({path:'screenshots/token.png'});await p.fill('#rv-token',' bad ');await p.keyboard.press('Enter');await wait(200);ok('token saved, trimmed',await S(()=>localStorage['real-vinyl:token'])=='bad');
await S(()=>song(3));await wait(2500);ok('bad token is reported: '+await S(()=>notes.at(-1)),/token/.test(await S(()=>notes.at(-1))));await S(()=>{localStorage['real-vinyl:token']='demo';song(1)});await wait(600);await p.hover('.card');
ok('silver tonearm by default',await S(()=>document.querySelector('.rv-tonearm').offsetWidth>0)&&/Silver/.test(await (async()=>{await p.click('.rv-more');const v=await p.textContent('.rv-menu button:has-text("Tonearm") span');await p.keyboard.press('Escape');return v})()));
await wait(1400);ok('album color background by default',await p.locator('[data-rv-tint="panel"] > .rv-bg canvas').count()==2);
await p.click('.rv-more');for(const v of['Graphite','Off']){await p.click('.rv-menu >> text=Tonearm');ok(`tonearm: ${v}`,(await p.textContent('.rv-menu button:has-text("Tonearm") span'))==v);await p.keyboard.press('Escape');await p.mouse.move(200,300);await wait(300);await p.locator('aside').screenshot({path:`screenshots/arm-${v}.png`});if(v=='Off')ok('off: arm hidden',await S(()=>{return !document.querySelector('.rv-tonearm').offsetWidth}));await p.hover('.card');await wait(200);await p.click('.rv-more')}
await p.click('.rv-menu >> text=Tonearm');await p.click('text=Album color background');ok('background can be turned off',!(await p.locator('[data-rv-tint],[data-rv-clear],.rv-bg').count()));await p.click('text=Album color background');await wait(300);ok('and on again',await p.locator('[data-rv-tint]').count()==1);await p.keyboard.press('Escape');await wait(1300);await p.screenshot({path:'screenshots/tint.png'});await p.mouse.click(200,300);
const place=()=>S(()=>{const o=document.querySelector('.rv-overlay'),a=o.getBoundingClientRect(),c=o.parentElement.querySelector('img').getBoundingClientRect();return{n:document.querySelectorAll('.rv-overlay').length,fit:Math.max(Math.abs(a.x-c.x),Math.abs(a.y-c.y),Math.abs(a.width-c.width))}});
// song change, Spotify swapping its DOM, old layout
const col=()=>S(()=>getComputedStyle(document.documentElement).getPropertyValue('--rv-head'));const c1=await col();
await S(()=>song(2,'old'));await wait(1800);s=await place();ok('older panel layout + new song',s.n==1&&s.fit<1&&await col()!=c1);await p.screenshot({path:'screenshots/panel2.png'});
await S(()=>{document.querySelector('aside .card img').src=U(3);n=3;fire('songchange')});await wait(1500);s=await place();ok('image swapped in place',s.fit<1);
// how light the background gets, and whether it has any color
for(const k of[1,2,3]){await S(`song(${k})`);await wait(1800);const r=await S(()=>{const c=[...document.querySelectorAll('.rv-bg canvas')];const d=c[0].getContext('2d').getImageData(0,0,512,512).data;let m=0,sat=0;const l=x=>(x/=255)<=.04045?x/12.92:((x+.055)/1.055)**2.4;for(let i=0;i<d.length;i+=4){m=Math.max(m,.2126*l(d[i])+.7152*l(d[i+1])+.0722*l(d[i+2]));sat+=(Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2]))/(d.length/4)}return{white:1.05/(m+.05),sat,layers:c.length}});ok(`background ${k}: white text contrast at its lightest ${r.white.toFixed(1)}, colorfulness ${r.sat.toFixed(0)}`,r.white>=4.9&&(k==3||r.sat>25)&&r.layers==2)}
await S(()=>song(1));await wait(800);{const n=api.length;await S(()=>{const now=Date.now.bind(Date);Date.now=()=>now()+6*3600e3+1e3});await wait(700);ok('photos older than six hours are fetched again, same album still playing',api.length>n);await wait(2500)}
}else{
// moving the arm by hand
await S(()=>{song(1);setPlay(true);seek(.2)});await p.waitForSelector('.rv-overlay:not(.rv-empty)');await wait(3000);
const at=a=>p.evaluate(a=>{const r=document.querySelector('.rv-tonearm').getBoundingClientRect(),t=a*Math.PI/180;return[r.left+r.width*(94-Math.sin(t)*60)/100,r.top+r.height*(7+Math.cos(t)*60)/100]},a);
const armTo=async(a,shot)=>{const from=(await S(()=>__realVinyl.ui.tonearm.getPose())).angle;await p.mouse.move(...await at(from));await p.mouse.down();await p.mouse.move(...await at((from+a)/2),{steps:4});await p.mouse.move(...await at(a),{steps:4});await wait(250);const label=await S(()=>document.querySelector('.rv-time').textContent);if(shot)await p.screenshot({path:'screenshots/'+shot});const held=(await S(()=>__realVinyl.ui.tonearm.getPose())).lift;await p.mouse.up();return{label,held}};
let d=await armTo(24,'dragging.png');await wait(120);const sk=await S(()=>seeks.at(-1));await wait(2500);pose=await S(()=>__realVinyl.ui.tonearm.getPose());ok(`arm dragged across: song jumps to ${d.label}`,d.held>.9&&sk>45000&&sk<200000&&Math.abs(pose.angle-24)<1&&pose.lift==0&&d.label==`${Math.floor(sk/6e4)}:${String(Math.floor(sk/1e3)%60).padStart(2,'0')}`);
let ns=await S(()=>seeks.length);d=await armTo(-5);await wait(300);ok('arm lifted off: song pauses',d.label=='Pause'&&!(await S(()=>Spicetify.Player.isPlaying()))&&await S(()=>seeks.length)==ns);await wait(2500);
d=await armTo(18);await wait(300);ok('arm put back on: song plays from there',await S(()=>Spicetify.Player.isPlaying())&&await S(()=>seeks.length)==ns+1);await wait(2200);
await p.mouse.move(...await at((await S(()=>__realVinyl.ui.tonearm.getPose())).angle));await p.mouse.down();await p.mouse.up();await wait(300);ok('a click on the arm changes nothing',await S(()=>seeks.length)==ns+1&&await S(()=>Spicetify.Player.isPlaying()));
// record and cover together
ok('using the arm did not click the record or the link',await S(()=>!document.querySelector('.rv-both')&&!location.href.endsWith('#')));
const clickDisc=async()=>{const r=await p.locator('.rv-record').boundingBox();await p.mouse.click(r.x+r.width*.45,r.y+r.height*.8);await wait(900)};
const both=()=>S(()=>{const q=e=>document.querySelector(e).getBoundingClientRect(),a=q('.rv-sleeve'),r=q('.rv-record');return{on:!!document.querySelector('.rv-both')&&getComputedStyle(document.querySelector('.rv-sleeve')).opacity=='1',out:(r.x-a.x)/r.width,same:Math.abs(a.width-r.width)<1,art:document.querySelector('.rv-sleeve').src==document.querySelector('[data-rv-cover]').src}});
await clickDisc();s=await both();ok('click: record next to its album cover',s.on&&Math.abs(s.out-.66)<.01&&s.same&&s.art&&(await st()).inside);await p.screenshot({path:'screenshots/both-panel.png'});
await p.locator('.rv-sleeve').click({position:{x:60,y:90}});await wait(900);ok('click again: only the record',!(await both()).on&&good(await st()));
for(const[m,f]of[['lyr','s-full-lyrics'],['nolyr','s-full']]){await S(`full('${m}')`);await wait(2200);s=await st();ok(`${m=='lyr'?'full screen with lyrics':'full screen'}, record ${s?.grow.toFixed(2)} times as wide`,good(s)&&s.fs&&s.grow>1.1);await p.screenshot({path:'screenshots/'+f.slice(2)+'.png'})}
await S(()=>{full(null);full2(true)});await wait(2200);s=await st();ok(`full screen under unknown class names, record ${s?.grow.toFixed(2)} times as wide`,good(s)&&s.w>400&&s.grow>1.15&&await S(()=>!!document.querySelector('.f2 .rv-overlay')));await p.screenshot({path:'screenshots/full-new.png'});
const seen=()=>S(()=>+getComputedStyle(document.querySelector('.rv-more')).opacity);await p.hover('.f2 .c9x');await wait(300);const on=await seen();await wait(2800);ok('options button hides when the mouse rests',on==1&&await seen()==0);await clickDisc();ok('both, full screen',(await both()).on&&(await st()).inside&&!(await st()).over);await p.screenshot({path:'screenshots/both-full.png'});await clickDisc();
await p.setViewportSize({width:1000,height:640});await wait(200);await wait(300);s=await st();ok('follows a resize',good(s));
await p.setViewportSize({width:1280,height:760});await S(()=>full2(false));await wait(400);s=await st();ok('returns to the panel',good(s)&&!s.fs);
await S(()=>document.querySelector('aside').innerHTML='');await wait(200);ok('panel closed: nothing left behind',await S(()=>!document.querySelector('.rv-overlay,[data-rv-cover],[data-rv-tint],[data-rv-frame],[data-rv-clear],.rv-bg')));
await S(()=>profileItem());await wait(100);ok('options reachable without a cover',await p.locator('.rv-menu').count()==1);
await S(()=>{const m=document.getElementById('main-view');m.innerHTML=`<img src="${U(1)}" style="width:400px;height:400px">`});await wait(300);ok('album page cover is left alone',!(await p.locator('.rv-overlay').count()));
const fresh=async()=>{await S(()=>new Promise(r=>{const q=indexedDB.open('real-vinyl',1);q.onsuccess=()=>{const t=q.result.transaction('discs','readwrite');t.objectStore('discs').clear();t.oncomplete=r}}));await p.reload();await p.waitForFunction(()=>document.querySelector('.rv-credit')?.href.includes('/release/'),null,{timeout:15000});return S(()=>document.querySelector('.rv-credit').href.split('/').pop())};
graphite=false;ok('no graphite pressing: the colored one',await fresh()=='9');colored=false;ok('nor a colored one: the most popular',await fresh()=='8');
}
ok('no page errors '+errs.join('|'),!errs.length);await b.close();
