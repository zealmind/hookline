(()=>{
const $=i=>document.getElementById(i),au=$('au'),cv=$('wave'),API='https://suogphqcwgtzpcvukvak.supabase.co/functions/v1/hookline';
au.crossOrigin='anonymous';
const ls=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('wm.'+k));localStorage.setItem('wm.'+k,JSON.stringify(v))}catch{return null}};
const fmt=s=>{s=Math.round((s||0)*10)/10;const m=Math.floor(s/60);return m+':'+(s-m*60).toFixed(1).padStart(4,'0')};
const rnd=n=>Math.round(n*10)/10,dur=s=>s.bytes/480*.024;
const device=ls('device')||Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('');ls('device',device);
let songs=[],byId={},tags={},albums=[],playlists=[],playlistSongs=[],cur=null;
function collectionSongs(){const selected=$('collection').value;
  if(selected.startsWith('album:'))return songs.filter(song=>song.album===selected.slice(6));
  if(selected.startsWith('playlist:')){const ids=new Set(playlistSongs.filter(item=>item.playlist_id===selected.slice(9)).map(item=>item.song_id));return songs.filter(song=>ids.has(song.id))}
  return songs}
try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}

let mode='mix';                             // 'mix' joined stream, 'song' one full song
let mix=null,ready=null,making=null,slot=0,seg=-1,rep=false;
let want=false,retries=0,jump=null,mediaPath='';

async function api(path,opt={}){const headers=new Headers(opt.headers||{}),token=ls('session');
  if(opt.body)headers.set('content-type','application/json');
  if(path!=='login'&&token)headers.set('authorization','Bearer '+token);
  const r=await fetch(API+'/api/'+path,{...opt,headers,credentials:'omit'});
  const v=await r.json().catch(()=>({}));
  if(r.status===401&&path!=='login'){localStorage.removeItem('wm.session');askLogin();throw Error('login')}
  if(!r.ok)throw Error(v.error||'Something went wrong');
  if(path==='login'&&typeof v.token==='string')ls('session',v.token);
  return v}
function askLogin(){if(!$('login').open)$('login').showModal()}
$('login').oncancel=e=>e.preventDefault();
$('lf').onsubmit=async e=>{e.preventDefault();$('lerr').textContent='';try{await api('login',{method:'POST',body:JSON.stringify({password:$('pw').value})});$('pw').value='';$('login').close();boot()}catch(x){$('lerr').textContent=x.message}};
$('out').onclick=async()=>{au.pause();await api('logout',{method:'POST'}).catch(()=>{});localStorage.removeItem('wm.session');location.reload()};

/* ---- the mix: one long stream, so it keeps going with the screen locked ---- */
const shuffled=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function pickClip(s){const c=tags[s.id]||[];if(c.length)return c[Math.floor(Math.random()*c.length)];
  const D=dur(s),len=Math.min(+$('secs').value||30,D),pad=Math.min(D*.1,(D-len)/2),start=pad+Math.random()*(D-2*pad-len);return{start,end:start+len}}
function plan(){const pool=collectionSongs().filter(s=>!$('only').checked||tags[s.id]?.length),out=[];if(!pool.length)return out;
  let total=0,last=null;while(total<3*3600&&out.length<2000){let r=shuffled(pool);if(r.length>1&&r[0]===last)r.push(r.shift());
    for(const s of r){const c=pickClip(s);out.push({id:s.id,start:c.start,end:c.end});total+=c.end-c.start;last=s;if(total>=3*3600)break}}
  return out}
// Always keep the next mix prepared, so Play and Reshuffle start at once.
let stale=0;
function prepare(){const n=++stale;ready=null;const run=(making||Promise.resolve()).catch(()=>{}).then(async()=>{if(n!==stale)return;
    const clips=plan();if(!clips.length)return;const v=await api('mix/'+device+'-'+slot,{method:'PUT',body:JSON.stringify({clips,fade:$('fade').checked})});
    let t=0;for(const s of v.segs){s.at=t;t+=s.len}v.total=t;if(n===stale)ready=v});making=run;return run}
let pt;const prepareSoon=()=>{ready=null;stale++;clearTimeout(pt);pt=setTimeout(()=>prepare().catch(()=>{}),600)};
async function newMix(){want=true;if(!ready){say('Making a new mix');clearTimeout(pt);try{await prepare()}catch(e){return say(e.message==='login'?'Log in first':'Could not make a mix. Check your connection.')}}
  if(!ready)return say(collectionSongs().length?'No tagged songs yet':'No songs in this collection');
  mix=ready;ready=null;slot=1-slot;setRep(false);playMix(0);prepare().catch(()=>{})}
async function playMix(at){if(!mix)return;const current=mix;mode='mix';seg=-1;au.loop=true;jump=at||null;want=true;mediaPath=current.url;au.pause();au.removeAttribute('src');au.load();screen();
  try{const v=await api('media-ticket?path='+encodeURIComponent(current.url));if(mix!==current||mode!=='mix')return;au.src=v.url;go()}
  catch(e){if(e.message!=='login')say('Could not start playback. Check your connection.')}}
function go(){want=true;au.play().catch(e=>{if(e.name==='NotAllowedError')say('Tap Play to start')})}
const segAt=t=>{let a=0,b=mix.segs.length-1;while(a<b){const m=(a+b+1)>>1;mix.segs[m].at<=t+.01?a=m:b=m-1}return a};
function toSeg(i){if(!mix)return;const n=mix.segs.length;i=(i+n)%n;setRep(false);seg=i;au.currentTime=mix.segs[i].at+.02;show();if(au.paused)go()}
const skip=()=>mode==='mix'?mix?toSeg(seg+1):newMix():step(1);
// Like most players: early in a clip goes back one, later restarts this one.
const back=()=>{if(mode!=='mix')return step(-1);if(!mix)return newMix();au.currentTime-mix.segs[seg].at>3?toSeg(seg):toSeg(seg-1)};
function step(d){const pool=collectionSongs();if(!pool.length)return;const i=pool.indexOf(cur);openSong(pool[(Math.max(0,i)+d+pool.length)%pool.length])}
function setRep(v){rep=v;$('rep').classList.toggle('on',v);$('rep').setAttribute('aria-pressed',v)}

/* ---- single-song playback ---- */
function openSong(s,at=0){mode='song';setRep(false);au.loop=false;cur=s;jump=at||null;want=true;mediaPath='/audio/song/'+s.id+'.mp3';au.pause();au.removeAttribute('src');au.load();screen();
  api('media-ticket?path='+encodeURIComponent(mediaPath)).then(v=>{if(mode==='song'&&cur===s){au.src=v.url;go()}}).catch(e=>{if(e.message!=='login')say('Could not open song. Check your connection.')})}

/* ---- following playback ---- */
const songTime=()=>mode==='mix'?mix&&seg>=0?mix.segs[seg].start+au.currentTime-mix.segs[seg].at:0:au.currentTime;
let lastT=0;
function tick(){if(mode==='mix'&&mix&&jump==null&&!au.seeking){let i=segAt(au.currentTime);
    if(rep&&seg>=0&&(i!==seg||au.currentTime>mix.segs[seg].at+mix.segs[seg].len-.12)&&!au.paused){au.currentTime=mix.segs[seg].at+.02;i=seg}
    if(i!==seg){seg=i;show()}}
  if(!au.paused)lastT=au.currentTime;head()}
setInterval(tick,100);au.ontimeupdate=tick;
au.onloadedmetadata=()=>{if(jump!=null){au.currentTime=jump;jump=null}if(mode==='mix')show();head()};
au.onplaying=()=>{retries=0};
au.onplay=au.onpause=()=>{$('play').textContent=au.paused?(mode==='mix'&&!mix?'Play mix':'Play'):'Pause';if('mediaSession'in navigator)navigator.mediaSession.playbackState=au.paused?'paused':'playing'};
au.onended=()=>{if(mode==='song'&&rep){au.currentTime=0;go()}};
// A dropped connection while walking: pick up where it stopped.
au.onerror=()=>{if(!au.getAttribute('src'))return;if(!want||retries>=20)return say('Playback stopped. Check your connection, then tap Play.');
  const t=lastT,src=au.src,path=mediaPath;setTimeout(async()=>{if(au.src!==src||mediaPath!==path)return;jump=t;
    try{const v=await api('media-ticket?path='+encodeURIComponent(path));if(au.src!==src||mediaPath!==path)return;au.src=v.url;go()}
    catch(e){if(e.message!=='login')say('Playback stopped. Check your connection, then tap Play.')}},Math.min(15000,1000*2**retries++))};
addEventListener('online',()=>{if(au.error&&want){retries=0;au.onerror()}});
function show(){if(mode==='mix'){if(!mix||seg<0)return;cur=byId[mix.segs[seg].id]}screen()}
function screen(){const s=cur,available=collectionSongs();$('title').textContent=s?s.name:available.length?available.length+(available.length===1?' song ready':' songs ready'):'No songs yet';
  const own=mode==='mix'&&mix&&seg>=0&&(tags[s.id]||[]).some(c=>Math.abs(c.start-mix.segs[seg].start)<.05);
  $('what').textContent=!s?available.length?'Tap Play mix, lock your phone and go.':'Add songs in Manage library, then reload this page.':mode==='song'?'Full song playback':(own?'Your clip':'Random part')+', '+(seg+1)+' of '+mix.segs.length;
  $('len').textContent=s?fmt(dur(s)):'0:00.0';cv.setAttribute('aria-valuemax',s?Math.round(dur(s)):0);
  list();head();
  if('mediaSession'in navigator&&s)navigator.mediaSession.metadata=new MediaMetadata({title:s.name,artist:mode==='mix'?own?'Your clip':'Random part':'Full song',album:s.album||'Hookline'})}
if('mediaSession'in navigator){const h={play:()=>go(),pause:()=>{want=false;au.pause()},nexttrack:skip,previoustrack:back};for(const k in h)try{navigator.mediaSession.setActionHandler(k,h[k])}catch{}}

/* ---- waveform ---- */
function head(){const t=songTime();$('now').textContent=fmt(cur?t:0);cv.setAttribute('aria-valuenow',Math.round(t));cv.setAttribute('aria-valuetext',fmt(t));if(!document.hidden)draw()}
function draw(){const w=cv.clientWidth,h=cv.clientHeight,r=devicePixelRatio||1;if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);const D=cur?dur(cur):0,x=t=>D?t/D*w:0,box=(a,b,c)=>{g.fillStyle=c;g.fillRect(x(a),0,Math.max(2,x(b)-x(a)),h)};
  if(cur){if(mode==='mix'&&mix&&seg>=0){const s=mix.segs[seg];box(s.start,s.start+s.len,'#ffffffd9')}else for(const c of tags[cur.id]||[])box(c.start,c.end,'#ffffffd9')}
  const n=Math.floor(w/5),p=cur?.peaks,k=p?p.length/2:0;for(let i=0;i<n;i++){const v=k?parseInt(p.substr(Math.floor(i/n*k)*2,2),16)/255:.12+.5*Math.abs(Math.sin(i*.31)*Math.sin(i*.07+1)),bh=Math.max(3,v*h*.86);
    g.fillStyle=cur?'#293b30':'#293b3040';g.fillRect(i*5,(h-bh)/2,3,bh)}
  if(cur){g.fillStyle='#617a67';g.fillRect(x(songTime())-1.5,0,3,h)}}
const ro=new ResizeObserver(draw);ro.observe(cv);
let seeking=false;const at=e=>{const b=cv.getBoundingClientRect();return Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*dur(cur)};
cv.onpointerdown=e=>{if(!cur||mode!=='song')return;seeking=true;cv.setPointerCapture(e.pointerId);au.currentTime=at(e);draw()};
cv.onpointermove=e=>{if(!seeking)return;au.currentTime=at(e);draw()};
cv.onpointerup=()=>{seeking=false};
cv.onpointercancel=()=>{seeking=false};
cv.onkeydown=e=>{const k={ArrowLeft:-5,ArrowRight:5}[e.key];if(k&&mode==='song'){e.preventDefault();au.currentTime=Math.max(0,au.currentTime+k)}};

/* ---- song list ---- */
let drawn='';
function refreshCollections(){const select=$('collection'),previous=select.value||ls('collection')||'';
  select.replaceChildren();const all=document.createElement('option');all.value='';all.textContent='All songs';select.append(all);
  const appendGroup=(label,items,makeValue,makeLabel)=>{if(!items.length)return;const group=document.createElement('optgroup');group.label=label;
    for(const item of items){const option=document.createElement('option');option.value=makeValue(item);option.textContent=makeLabel(item);group.append(option)}select.append(group)};
  appendGroup('Albums',albums,(item)=>'album:'+item.name,(item)=>item.name);
  appendGroup('Playlists',playlists,(item)=>'playlist:'+item.id,(item)=>item.name);
  if([...select.options].some(option=>option.value===previous))select.value=previous;
  ls('collection',select.value)}
function list(force){const q=$('find').value.trim().toLowerCase(),selected=$('collection').value,key=q+selected+JSON.stringify(tags)+JSON.stringify(playlistSongs)+JSON.stringify(songs.map(s=>s.album));
  if(force||key!==drawn){drawn=key;const L=$('list');L.textContent='';
    for(const s of collectionSongs()){if(q&&!s.name.toLowerCase().includes(q))continue;const li=document.createElement('li'),b=document.createElement('button'),n=document.createElement('span'),m=document.createElement('small'),k=(tags[s.id]||[]).length;
      li.dataset.id=s.id;b.className='s';n.textContent=s.name;m.textContent=(s.album?s.album+' · ':'')+(k?k+(k===1?' clip':' clips'):'Random part');b.append(n,m);b.onclick=()=>{openSong(s);scrollTo({top:0})};
      li.append(b);L.append(li)}
    if(!L.children.length){const li=document.createElement('li');li.textContent=q?'No songs match your search.':'No songs in this collection yet.';L.append(li)}}
  for(const li of $('list').children)li.className=cur&&li.dataset.id===cur.id?'cur':''}
let tt;function say(m,undo){$('tmsg').textContent=m;$('undo').hidden=!undo;$('undo').onclick=()=>{undo();$('toast').hidden=true};$('toast').style.paddingRight=undo?'':'16px';$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,undo?7000:3000)}

/* ---- buttons ---- */
$('play').onclick=()=>{if(mode==='mix'&&!mix)return newMix();if(au.paused){if(au.error){jump=lastT;au.src=au.src}retries=0;go()}else{want=false;au.pause()}};
$('next').onclick=skip;$('prev').onclick=back;$('rep').onclick=()=>{if(cur)setRep(!rep)};
$('shuffle').onclick=newMix;
$('find').oninput=()=>list();
$('collection').onchange=()=>{ls('collection',$('collection').value);list(true);prepareSoon()};
const set=ls('set')||{};$('secs').value=set.secs||30;$('fade').checked=set.fade!==false;$('only').checked=!!set.only;
for(const i of['secs','fade','only'])$(i).addEventListener('change',()=>{$('secs').value=Math.max(5,Math.min(300,+$('secs').value||30));ls('set',{secs:+$('secs').value,fade:$('fade').checked,only:$('only').checked});prepareSoon()});
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||/INPUT/.test(e.target.tagName)||$('login').open)return;
  if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click()}else if(e.key.toLowerCase()==='n')skip()});
async function boot(){try{const v=await api('library');tags=v.tags;albums=v.albums||[];playlists=v.playlists||[];playlistSongs=v.playlistSongs||[];
    songs=Object.entries(v.songs).map(([id,s])=>({id,...s})).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));byId=Object.fromEntries(songs.map(s=>[s.id,s]));
    refreshCollections();screen();if(songs.length)prepare().catch(()=>{})}
  catch(e){if(e.message!=='login'){$('title').textContent='Could not load';$('what').textContent=e.message}}}
draw();boot();
addEventListener('pageshow',event=>{if(event.persisted)boot()});
})();
