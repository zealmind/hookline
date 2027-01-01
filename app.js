(()=>{
const $=i=>document.getElementById(i),au=$('au'),API='https://suogphqcwgtzpcvukvak.supabase.co/functions/v1/hookline';
au.crossOrigin='anonymous';
const ls=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('wm.'+k));localStorage.setItem('wm.'+k,JSON.stringify(v))}catch{return null}};
const fmt=s=>{s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const dur=s=>s.bytes/480*.024;
const device=ls('device')||Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('');ls('device',device);
let songs=[],byId={},tags={},playlists=[],playlistSongs=[];
let mix=null,ready=null,making=null,slot=0,seg=-1,rep=false,asked=0,loaded=false;
let want=false,retries=0,jump=null,mediaPath='',lastT=0;
try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}

/* ---- private link: the part after # in the address. It can only play music. ---- */
const linkKey=()=>/^#([0-9a-f]{48})$/.exec(location.hash)?.[1]||'';
if(linkKey())ls('link',linkKey());else if(ls('link'))history.replaceState(null,'','#'+ls('link')); // so a bookmark or home screen icon keeps working
addEventListener('hashchange',()=>{if(linkKey()&&linkKey()!==ls('link'))location.reload()});
async function api(path,opt={}){const headers=new Headers(opt.headers||{}),key=linkKey()||ls('link');
  if(!key){lock('Private player','Open the link you were sent to start listening.');throw Error('link')}
  if(opt.body)headers.set('content-type','application/json');headers.set('authorization','Bearer '+key);
  const r=await fetch(API+'/api/'+path,{...opt,headers,credentials:'omit'});
  const v=await r.json().catch(()=>({}));
  if(r.status===401){lock('This link no longer works','Ask for a new link to keep listening.');throw Error('link')}
  if(!r.ok)throw Error(v.error||'Something went wrong');
  return v}
function lock(title,text){stop();document.body.classList.add('locked');$('title').textContent=title;$('what').textContent=text}
let tt;function say(m){$('toast').textContent=m;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,3500)}

/* ---- what to play from: all songs or one playlist ---- */
function chosen(){const id=$('collection').value;if(!id)return songs;
  const ids=new Set(playlistSongs.filter(p=>p.playlist_id===id).map(p=>p.song_id));return songs.filter(s=>ids.has(s.id))}
const full=()=>$('full').checked;
const pool=()=>chosen().filter(s=>full()||!$('only').checked||tags[s.id]?.length);
function fillPicker(){const pick=$('collection'),old=ls('playlist')||'';pick.replaceChildren(new Option('All songs',''),...playlists.map(p=>new Option(p.name,p.id)));
  pick.value=playlists.some(p=>p.id===old)?old:'';ls('playlist',pick.value)}
$('collection').onchange=()=>{ls('playlist',$('collection').value);
  if(mix&&!au.paused&&pool().length){ready=null;stale++;newMix()}else{stop();prepareSoon()}};
function stop(){asked++;want=false;mix=null;seg=-1;jump=null;setRep(false);au.pause();au.removeAttribute('src');au.load();playState();screen()}

/* ---- the mix: one long stream, so it keeps going with the screen locked ---- */
const shuffled=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function pickClip(s){if(full())return{start:0,end:dur(s)};const c=tags[s.id]||[];if(c.length)return c[Math.floor(Math.random()*c.length)];
  const D=dur(s),len=Math.min(+$('secs').value||30,D),pad=Math.min(D*.1,(D-len)/2),start=pad+Math.random()*(D-2*pad-len);return{start,end:start+len}}
// keep: the song playing now and its position. It becomes the first part of the next mix.
function carryOn(keep){const s=keep&&pool().find(s=>s.id===keep.id);if(!s)return null;const D=dur(s),start=Math.min(keep.now,D);let end=D;
  if(!full()){const own=tags[s.id]||[];if(own.length){const clip=own.find(c=>start>=c.start&&start<c.end);if(!clip)return null;end=clip.end}else end=Math.min(D,start+(+$('secs').value||30))}
  return end-start<3?null:{id:s.id,start,end}}
function plan(keep){const from=pool(),out=[];if(!from.length)return out;
  let total=0,last=null;const first=carryOn(keep);if(first){out.push(first);total=first.end-first.start;last=byId[first.id]}
  while(total<3*3600&&out.length<2000){let r=shuffled(from);if(r.length>1&&r[0]===last)r.push(r.shift());
    for(const s of r){const c=pickClip(s);out.push({id:s.id,start:c.start,end:c.end});total+=c.end-c.start;last=s;if(total>=3*3600)break}}
  return out}
// Always keep the next mix prepared, so Play and Reshuffle start at once.
let stale=0,pt;
function prepare(keep){const n=++stale;ready=null;const run=(making||Promise.resolve()).catch(()=>{}).then(async()=>{if(n!==stale)return;
    const clips=plan(keep),whole=full();if(!clips.length)return;const v=await api('mix/'+device+'-'+slot,{method:'PUT',body:JSON.stringify({clips,fade:true})});
    let t=0;for(const s of v.segs){s.at=t;t+=s.len}v.full=whole;if(n===stale)ready=v});making=run;return run}
const prepareSoon=()=>{ready=null;stale++;clearTimeout(pt);pt=setTimeout(()=>prepare().catch(()=>{}),600)};
async function newMix(keep){const mine=++asked;want=true;
  // If the choice changes while a mix is being made, make it again from the new choice.
  while(!ready){if(!pool().length)return say(chosen().length?'No tagged clips here yet':'No songs here yet');
    clearTimeout(pt);$('what').textContent='Making your mix';const turn=stale+1;
    try{await prepare(keep)}catch(e){if(mine===asked){screen();if(e.message!=='link')say('Could not make a mix. Check your connection.')}return}
    if(mine!==asked)return;
    if(!ready&&turn===stale){screen();return say('Could not make a mix')}}
  mix=ready;ready=null;slot=1-slot;setRep(false);playMix();prepare().catch(()=>{})}
async function playMix(){const current=mix;seg=-1;au.loop=true;jump=null;want=true;mediaPath=current.url;au.pause();au.removeAttribute('src');au.load();$('what').textContent='Starting';
  try{const v=await api('media-ticket?path='+encodeURIComponent(current.url));if(mix!==current)return;au.src=v.url;seg=0;screen();if(want)go()}
  catch(e){if(mix!==current)return;stop();if(e.message!=='link')say('Could not start playback. Check your connection.')}}
function go(){want=true;au.play().catch(e=>{if(e.name==='NotAllowedError')say('Tap Play to start')})}
const segAt=t=>{let a=0,b=mix.segs.length-1;while(a<b){const m=(a+b+1)>>1;mix.segs[m].at<=t+.01?a=m:b=m-1}return a};
function toSeg(i){const n=mix.segs.length;i=(i+n)%n;setRep(false);seg=i;au.currentTime=mix.segs[i].at+.02;screen();if(au.paused)go()}
const skip=()=>{if(!mix)newMix();else if(seg>=0)toSeg(seg+1)};
// Like most players: early in a clip goes back one, later restarts this one.
const back=()=>{if(!mix)newMix();else if(seg>=0)toSeg(au.currentTime-mix.segs[seg].at>3?seg:seg-1)};
// 15 seconds back or forward. Back stops at the start of this song's part; forward past its end goes to the next one.
function jump15(by){if(!mix||seg<0)return;const c=mix.segs[seg],to=au.currentTime+by;
  if(to>=c.at+c.len-.5)return toSeg(seg+1);au.currentTime=Math.max(c.at+.02,to);lastT=au.currentTime;progress()}
function setRep(v){rep=v;$('rep').classList.toggle('on',v);$('rep').setAttribute('aria-pressed',v)}

/* ---- following playback ---- */
function tick(){if(mix&&seg>=0&&jump==null&&!au.seeking){let i=segAt(au.currentTime);
    if(rep&&(i!==seg||au.currentTime>mix.segs[seg].at+mix.segs[seg].len-.12)&&!au.paused){au.currentTime=mix.segs[seg].at+.02;i=seg}
    if(i!==seg){seg=i;screen()}}
  if(!au.paused)lastT=au.currentTime;progress()}
setInterval(tick,100);au.ontimeupdate=tick;
au.onloadedmetadata=()=>{if(jump!=null){au.currentTime=jump;jump=null}tick()};
au.onplaying=()=>{retries=0};
au.onplay=au.onpause=playState;
function playState(){document.body.classList.toggle('playing',!au.paused);$('play').setAttribute('aria-label',au.paused?'Play':'Pause');if('mediaSession'in navigator)navigator.mediaSession.playbackState=au.paused?'paused':'playing'}
// A dropped connection while walking: pick up where it stopped.
au.onerror=()=>{if(!au.getAttribute('src'))return;if(!want||retries>=20)return say('Playback stopped. Check your connection, then tap Play.');
  const t=lastT,src=au.src,path=mediaPath;setTimeout(async()=>{if(au.src!==src||mediaPath!==path)return;jump=t;
    try{const v=await api('media-ticket?path='+encodeURIComponent(path));if(au.src!==src||mediaPath!==path)return;au.src=v.url;go()}
    catch(e){if(e.message!=='link')say('Playback stopped. Check your connection, then tap Play.')}},Math.min(15000,1000*2**retries++))};
addEventListener('online',()=>{if(au.error&&want){retries=0;au.onerror()}});

/* ---- screen ---- */
function screen(){const s=mix&&seg>=0?byId[mix.segs[seg].id]:null,n=pool().length;
  if(s){const kind=mix.full?'Full song':(tags[s.id]||[]).length?'Your clip':'Random part';
    $('title').textContent=s.name;$('what').textContent=kind;
    if('mediaSession'in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:s.name,artist:kind,album:$('collection').selectedOptions[0]?.text||'Hookline'})}
  else if(loaded&&!document.body.classList.contains('locked')){$('title').textContent=n?'Ready to play':chosen().length?'No tagged clips here':'No songs here yet';
    $('what').textContent=n?n+(n===1?' song':' songs'):chosen().length?'Turn off "Only play tagged clips" in Mix options.':'Songs will show up here once they are added.'}
  for(const i of['play','shuffle'])$(i).disabled=!n&&!mix;
  for(const i of['prev','next','rep','back15','fwd15'])$(i).disabled=!mix;
  progress()}
function progress(){const c=mix&&seg>=0?mix.segs[seg]:null,t=c?Math.max(0,Math.min(c.len,(jump??au.currentTime)-c.at)):0;
  $('fill').style.transform='scaleX('+(c?t/c.len:0)+')';$('now').textContent=fmt(t);$('len').textContent=fmt(c?Math.round(c.len):0)}

/* ---- buttons ---- */
$('play').onclick=()=>{if(!mix)return newMix();if(au.paused){retries=0;if(au.error){want=true;au.onerror()}else go()}else{want=false;au.pause()}};
$('next').onclick=skip;$('prev').onclick=back;$('back15').onclick=()=>jump15(-15);$('fwd15').onclick=()=>jump15(15);$('rep').onclick=()=>setRep(!rep);$('shuffle').onclick=()=>newMix();
if('mediaSession'in navigator){const h={play:()=>$('play').click(),pause:()=>{want=false;au.pause()},nexttrack:skip,previoustrack:back};for(const k in h)try{navigator.mediaSession.setActionHandler(k,h[k])}catch{}}
const set=ls('set')||{};$('secs').value=set.secs||30;$('only').checked=set.only!==false;$('full').checked=!!set.full;
const clipOptions=()=>{for(const i of['only','secs'])$(i).disabled=full()};clipOptions();
// Options apply at once: the song playing now carries on in a new mix.
for(const i of['secs','only','full'])$(i).addEventListener('change',()=>{$('secs').value=Math.max(5,Math.min(300,+$('secs').value||30));ls('set',{secs:+$('secs').value,only:$('only').checked,full:full()});clipOptions();
  if(mix&&seg>=0&&!au.paused&&pool().length){ready=null;stale++;const c=mix.segs[seg];newMix({id:c.id,now:Math.max(0,c.start+au.currentTime-c.at-(c.lead||0))})}else{stop();prepareSoon()}});
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||/INPUT|SELECT|BUTTON|SUMMARY|^A$/.test(e.target.tagName))return;
  if(e.key===' '){e.preventDefault();$('play').click()}else if(e.key==='ArrowLeft')jump15(-15);else if(e.key==='ArrowRight')jump15(15);else if(e.key.toLowerCase()==='n'&&mix)skip()});
async function boot(){try{const v=await api('library');document.body.classList.remove('locked');tags=v.tags||{};playlists=v.playlists||[];playlistSongs=v.playlistSongs||[];
    songs=Object.entries(v.songs||{}).map(([id,s])=>({id,...s}));byId=Object.fromEntries(songs.map(s=>[s.id,s]));
    loaded=true;fillPicker();screen();if(pool().length)prepare().catch(()=>{})}
  catch(e){if(e.message!=='link'){$('title').textContent='Could not load';$('what').textContent=e.message}}}
screen();boot();
addEventListener('pageshow',e=>{if(e.persisted)boot()});
})();
