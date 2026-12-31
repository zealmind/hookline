(()=>{
const $=i=>document.getElementById(i),au=$('au'),cv=$('wave'),API='https://suogphqcwgtzpcvukvak.supabase.co/functions/v1/hookline';
au.crossOrigin='anonymous';
const ls=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('wm.'+k));localStorage.setItem('wm.'+k,JSON.stringify(v))}catch{return null}};
const fmt=s=>{s=Math.round((s||0)*10)/10;const m=Math.floor(s/60);return m+':'+(s-m*60).toFixed(1).padStart(4,'0')};
const parse=t=>{const p=String(t).trim().split(':').map(Number);return p.length<4&&p.every(n=>n>=0)?p.reduce((a,b)=>a*60+b,0):NaN};
const rnd=n=>Math.round(n*10)/10,dur=s=>s.bytes/480*.024;
const device=ls('device')||Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('');ls('device',device);
function albumSongs(){const selected=$('album').value;return songs.filter(s=>!selected||(selected==='__unfiled__'?!s.album:s.album===selected))}
try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}

let songs=[],byId={},tags={},cur=null;      // cur: song on screen
let mode='mix';                             // 'mix' joined stream, 'song' one full song
let mix=null,ready=null,making=null,slot=0,seg=-1,rep=false,resume=null;
let pend=null,sel=null,want=false,retries=0,jump=null,mediaPath='';
let uploadQueue=[],uploading=false,ffmpegPromise=null;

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

function songId(name,size){let a=0xDEADBEEF,b=0x41C6CE57;const text=name+'|'+size;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761)>>>0;b=Math.imul(b^c,1597334677)>>>0}
  return's'+a.toString(36)+b.toString(36)}
async function blobURL(url,type){const response=await fetch(url);if(!response.ok)throw Error('Could not download the audio converter');return URL.createObjectURL(new Blob([await response.arrayBuffer()],{type}))}
async function getFFmpeg(){if(!ffmpegPromise)ffmpegPromise=(async()=>{
    const {FFmpeg}=await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.13.0/dist/esm/index.js');
    const engine=new FFmpeg(),base='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.13.0/dist/umd',moduleBase='https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.13.0/dist/esm',urls=[];
    try{
      const coreURL=await blobURL(base+'/ffmpeg-core.js','text/javascript');urls.push(coreURL);
      const wasmURL=await blobURL(base+'/ffmpeg-core.wasm','application/wasm');urls.push(wasmURL);
      const classWorkerURL=URL.createObjectURL(new Blob([`import ${JSON.stringify(moduleBase+'/worker.js')};`],{type:'text/javascript'}));urls.push(classWorkerURL);
      await engine.load({classWorkerURL,coreURL,wasmURL});return engine
    }catch(error){engine.terminate();throw error}
    finally{for(const url of urls)URL.revokeObjectURL(url)}
  })().catch(e=>{ffmpegPromise=null;throw e});return ffmpegPromise}
async function convertInBrowser(file){const engine=await getFFmpeg(),ext=(file.name.match(/\.[a-z0-9]{1,8}$/i)||['.mp3'])[0].toLowerCase();
  const input='input'+ext,output='output.mp3',wave='peaks.pcm';
  try{
    await engine.writeFile(input,new Uint8Array(await file.arrayBuffer()));
    const encoded=await engine.exec(['-v','error','-y','-i',input,'-map','0:a:0','-ar','48000','-ac','2','-c:a','libmp3lame','-b:a','160k','-reservoir','0','-write_xing','0','-id3v2_version','0','-write_id3v1','0','-map_metadata','-1','-threads','1','-f','mp3',output]);
    if(encoded!==0)throw Error('Could not convert '+file.name+' to Hookline audio');
    const audio=await engine.readFile(output);
    if(!audio.length||audio.length%480)throw Error('Conversion produced an invalid audio frame size for '+file.name);
    for(let i=0;i<audio.length;i+=480)if(audio[i]!==255||audio[i+1]!==251||audio[i+2]!==164)throw Error('Conversion produced unsupported MP3 frames for '+file.name);
    const peakCode=await engine.exec(['-v','error','-y','-i',input,'-map','0:a:0','-ac','1','-ar','4000','-threads','1','-f','s16le',wave]);
    if(peakCode!==0)throw Error('Could not analyze '+file.name);
    const pcm=await engine.readFile(wave),view=new DataView(pcm.buffer,pcm.byteOffset,pcm.byteLength),samples=Math.floor(pcm.length/2),step=samples/400,values=[];let top=0;
    for(let i=0;i<400;i++){const start=Math.floor(i*step),end=Math.max(start+1,Math.floor((i+1)*step));let max=0;
      for(let j=start;j<Math.min(end,samples);j++)max=Math.max(max,Math.abs(view.getInt16(j*2,true)));
      values.push(max);top=Math.max(top,max)}
    const peaks=values.map(v=>Math.min(255,Math.floor(v*255/(top||1))).toString(16).padStart(2,'0')).join('');
    return{audio:new Uint8Array(audio),peaks}
  }finally{
    const entries=await engine.listDir('/');
    for(const name of [input,output,wave])if(entries.some(entry=>entry.name===name&&!entry.isDir))await engine.deleteFile(name)
  }}

/* ---- the mix: one long stream, so it keeps going with the screen locked ---- */
const shuffled=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function pickClip(s){const c=tags[s.id]||[];if(c.length)return c[Math.floor(Math.random()*c.length)];
  const D=dur(s),len=Math.min(+$('secs').value||30,D),pad=Math.min(D*.1,(D-len)/2),start=pad+Math.random()*(D-2*pad-len);return{start,end:start+len}}
function plan(){const pool=albumSongs().filter(s=>!$('only').checked||tags[s.id]?.length),out=[];if(!pool.length)return out;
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
  if(!ready)return say(albumSongs().length?'No tagged songs yet':'No songs in this album');
  mix=ready;ready=null;slot=1-slot;resume=null;setRep(false);playMix(0);prepare().catch(()=>{})}
async function playMix(at){if(!mix)return;const current=mix;mode='mix';pend=null;seg=-1;au.loop=true;jump=at||null;want=true;mediaPath=current.url;au.pause();au.removeAttribute('src');au.load();screen();
  try{const v=await api('media-ticket?path='+encodeURIComponent(current.url));if(mix!==current||mode!=='mix')return;au.src=v.url;go()}
  catch(e){if(e.message!=='login')say('Could not start playback. Check your connection.')}}
function go(){want=true;au.play().catch(e=>{if(e.name==='NotAllowedError')say('Tap Play to start')})}
const segAt=t=>{let a=0,b=mix.segs.length-1;while(a<b){const m=(a+b+1)>>1;mix.segs[m].at<=t+.01?a=m:b=m-1}return a};
function toSeg(i){if(!mix)return;const n=mix.segs.length;i=(i+n)%n;setRep(false);seg=i;au.currentTime=mix.segs[i].at+.02;show();if(au.paused)go()}
const skip=()=>mode==='mix'?mix?toSeg(seg+1):newMix():step(1);
// Like most players: early in a clip goes back one, later restarts this one.
const back=()=>{if(mode!=='mix')return step(-1);if(!mix)return newMix();au.currentTime-mix.segs[seg].at>3?toSeg(seg):toSeg(seg-1)};
function step(d){const pool=albumSongs();if(!pool.length)return;const i=pool.indexOf(cur);openSong(pool[(Math.max(0,i)+d+pool.length)%pool.length])}
function setRep(v){rep=v;$('rep').classList.toggle('on',v);$('rep').setAttribute('aria-pressed',v)}

/* ---- one full song, for tagging ---- */
function openSong(s,at=0){if(mode==='mix'&&mix)resume=au.currentTime;mode='song';pend=null;setRep(false);au.loop=false;cur=s;jump=at||null;want=true;mediaPath='/audio/song/'+s.id+'.mp3';au.pause();au.removeAttribute('src');au.load();screen();
  api('media-ticket?path='+encodeURIComponent(mediaPath)).then(v=>{if(mode==='song'&&cur===s){au.src=v.url;go()}}).catch(e=>{if(e.message!=='login')say('Could not open song. Check your connection.')})}
function backToMix(){if(mix)playMix(resume||0);else newMix()}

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
function screen(){const s=cur,available=albumSongs();$('title').textContent=s?s.name:available.length?available.length+(available.length===1?' song ready':' songs ready'):'No songs yet';
  const own=mode==='mix'&&mix&&seg>=0&&(tags[s.id]||[]).some(c=>Math.abs(c.start-mix.segs[seg].start)<.05);
  $('what').textContent=!s?available.length?'Tap Play mix, lock your phone and go.':'Import songs from Storage, then reload this page.':mode==='song'?'Full song, for tagging':(own?'Your clip':'Random part')+', '+(seg+1)+' of '+mix.segs.length;
  $('len').textContent=s?fmt(dur(s)):'0:00.0';cv.setAttribute('aria-valuemax',s?Math.round(dur(s)):0);
  $('tagrow').hidden=mode!=='song';$('full').hidden=mode==='song'||!s;$('back').textContent=mix?'Back to mix':'Play mix';
  marks();clipRows();list();head();
  if('mediaSession'in navigator&&s)navigator.mediaSession.metadata=new MediaMetadata({title:s.name,artist:mode==='mix'?own?'Your clip':'Random part':'Full song',album:s.album||'Hookline'})}
if('mediaSession'in navigator){const h={play:()=>go(),pause:()=>{want=false;au.pause()},nexttrack:skip,previoustrack:back};for(const k in h)try{navigator.mediaSession.setActionHandler(k,h[k])}catch{}}

/* ---- tags ---- */
async function setClips(id,clips){clips=[...clips].sort((a,b)=>a.start-b.start);if(clips.length)tags[id]=clips;else delete tags[id];
  const w=ls('wait')||{};w[id]=clips;ls('wait',w);screen();prepareSoon();await flush()}
let busy=false;
async function flush(){if(busy)return;busy=true;try{for(;;){const w=ls('wait')||{},id=Object.keys(w)[0];if(!id)break;const sent=JSON.stringify(w[id]);
      await api('tags/'+id,{method:'PUT',body:sent});const n=ls('wait')||{};if(JSON.stringify(n[id])===sent){delete n[id];ls('wait',n)}}}
  catch{say('Tag kept on this device. It will be saved when you are back online.')}busy=false}
addEventListener('online',flush);
function addClip(a,b){const D=dur(cur);a=rnd(Math.max(0,Math.min(a,b)));b=rnd(Math.min(D,Math.max(a,b)));if(b-a<1)return say('A clip needs at least 1 second');
  setClips(cur.id,[...(tags[cur.id]||[]),{start:a,end:b}]);say('Clip saved, '+fmt(a)+' to '+fmt(b))}
function marks(){$('mstart').textContent=pend==null?'Mark start':'Start at '+fmt(pend);$('mstart').classList.toggle('on',pend!=null)}
function clipRows(){if($('clips').contains(document.activeElement)&&document.activeElement.tagName==='INPUT')return;
  $('clips').innerHTML=mode!=='song'||!cur?'':(tags[cur.id]||[]).map((c,i)=>`<li data-i="${i}"><button data-a="play">Hear it</button><input id="a${i}" data-k="start" aria-label="Clip ${i+1} start" value="${fmt(c.start)}"> to <input id="b${i}" data-k="end" aria-label="Clip ${i+1} end" value="${fmt(c.end)}"><span>${rnd(c.end-c.start)} s</span><button data-a="del">Delete</button></li>`).join('')}
$('clips').onclick=e=>{const a=e.target.dataset.a;if(!a)return;const id=cur.id,all=tags[id]||[],i=+e.target.closest('li').dataset.i,c=all[i];
  if(a==='play'){au.currentTime=c.start;go()}else{setClips(id,all.filter((_,j)=>j!==i));say('Clip deleted',()=>setClips(id,[...(tags[id]||[]),c]))}};
$('clips').onchange=e=>{const i=+e.target.closest('li').dataset.i,all=(tags[cur.id]||[]).map(c=>({...c})),v=parse(e.target.value);all[i][e.target.dataset.k]=rnd(v);e.target.blur();
  if(!(v>=0)||v>dur(cur)+.1||all[i].end-all[i].start<1){say('Use a time like 1:05, with the end after the start');return clipRows()}setClips(cur.id,all)};

/* ---- waveform ---- */
function head(){const t=songTime();$('now').textContent=fmt(cur?t:0);cv.setAttribute('aria-valuenow',Math.round(t));cv.setAttribute('aria-valuetext',fmt(t));if(!document.hidden)draw()}
function draw(){const w=cv.clientWidth,h=cv.clientHeight,r=devicePixelRatio||1;if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);const D=cur?dur(cur):0,x=t=>D?t/D*w:0,box=(a,b,c)=>{g.fillStyle=c;g.fillRect(x(a),0,Math.max(2,x(b)-x(a)),h)};
  if(cur){if(mode==='mix'&&mix&&seg>=0){const s=mix.segs[seg];box(s.start,s.start+s.len,'#ffffffd9')}else for(const c of tags[cur.id]||[])box(c.start,c.end,'#ffffffd9');if(sel)box(sel[0],sel[1],'#ffffff99')}
  const n=Math.floor(w/5),p=cur?.peaks,k=p?p.length/2:0;for(let i=0;i<n;i++){const v=k?parseInt(p.substr(Math.floor(i/n*k)*2,2),16)/255:.12+.5*Math.abs(Math.sin(i*.31)*Math.sin(i*.07+1)),bh=Math.max(3,v*h*.86);
    g.fillStyle=cur?'#293b30':'#293b3040';g.fillRect(i*5,(h-bh)/2,3,bh)}
  if(cur){if(pend!=null){g.fillStyle='#fff';g.fillRect(x(pend)-2,0,4,h)}g.fillStyle='#617a67';g.fillRect(x(songTime())-1.5,0,3,h)}}
const ro=new ResizeObserver(draw);ro.observe(cv);
let down=null;const at=e=>{const b=cv.getBoundingClientRect();return Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*dur(cur)};
cv.onpointerdown=e=>{if(!cur||mode!=='song')return;down={x:e.clientX,t:at(e)};cv.setPointerCapture(e.pointerId)};
cv.onpointermove=e=>{if(!down)return;sel=Math.abs(e.clientX-down.x)>8?[down.t,at(e)].sort((a,b)=>a-b):null;draw()};
cv.onpointerup=()=>{if(!down)return;const d=down,s=sel;down=sel=null;s?addClip(s[0],s[1]):au.currentTime=d.t;draw()};
cv.onpointercancel=()=>{down=sel=null;draw()};
cv.onkeydown=e=>{const k={ArrowLeft:-5,ArrowRight:5}[e.key];if(k&&mode==='song'){e.preventDefault();au.currentTime=Math.max(0,au.currentTime+k)}};

/* ---- song list ---- */
let drawn='';
function refreshAlbums(){const select=$('album'),previous=select.value||ls('album')||'',counts=new Map();
  for(const s of songs){const album=s.album||'';counts.set(album,(counts.get(album)||0)+1)}
  select.replaceChildren();const add=(value,label)=>{const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option)};
  add('','All albums');
  for(const [album,count] of [...counts].filter(([name])=>name).sort(([a],[b])=>a.localeCompare(b)))add(album,`${album} (${count})`);
  const unfiled=counts.get('')||0;if(unfiled)add('__unfiled__',`Unsorted (${unfiled})`);
  if([...select.options].some(option=>option.value===previous))select.value=previous;
  const options=$('album-options');options.replaceChildren();
  for(const [album] of [...counts].filter(([name])=>name).sort(([a],[b])=>a.localeCompare(b))){const option=document.createElement('option');option.value=album;options.append(option)}
  if(select.value&&select.value!=='__unfiled__'&&!$('upload-album').value)$('upload-album').value=select.value;
  ls('album',select.value);updateAlbumControls()}
function updateAlbumControls(){const selected=$('album').value,active=!!selected&&selected!=='__unfiled__';$('album-rename').hidden=!active;$('album-delete').hidden=!active}
function list(force){const q=$('find').value.trim().toLowerCase(),selected=$('album').value,key=q+selected+JSON.stringify(tags)+JSON.stringify(songs.map(s=>s.album));
  if(force||key!==drawn){drawn=key;const L=$('list');L.textContent='';
    for(const s of albumSongs()){if(q&&!s.name.toLowerCase().includes(q))continue;const li=document.createElement('li'),b=document.createElement('button'),n=document.createElement('span'),m=document.createElement('small'),k=(tags[s.id]||[]).length;
      li.dataset.id=s.id;b.className='s';n.textContent=s.name;m.textContent=(s.album?s.album+' · ':'')+(k?k+(k===1?' clip':' clips'):'Random part');b.append(n,m);b.onclick=()=>{openSong(s);scrollTo({top:0})};
      const move=document.createElement('button');move.textContent='Move';move.setAttribute('aria-label','Move '+s.name+' to another album');move.onclick=async()=>{const value=prompt('Album name for this song. Leave blank for Unsorted.',s.album||'');if(value===null)return;
        const next=value.trim();if(next.length>200)return say('Album names must be 200 characters or fewer');
        try{await api('songs/'+s.id,{method:'PATCH',body:JSON.stringify({album:next})});s.album=next;refreshAlbums();screen();prepareSoon();say(next?'Song moved to '+next:'Song moved to Unsorted')}
        catch(e){say('Could not move song: '+e.message)}};
      const x=document.createElement('button');x.textContent='Remove';x.setAttribute('aria-label','Remove '+s.name);x.onclick=()=>{if(x.dataset.sure){api('songs/'+s.id,{method:'DELETE'}).then(()=>{if(cur===s&&mode==='song'){au.pause();mode='mix';cur=mix&&seg>=0?byId[mix.segs[seg].id]:null}songs=songs.filter(y=>y!==s);refreshAlbums();screen();prepareSoon();say('Song removed')}).catch(()=>say('Could not remove it'))}else{x.dataset.sure=1;x.textContent='Really remove?';setTimeout(()=>{delete x.dataset.sure;x.textContent='Remove'},4000)}};
      li.append(b,move,x);L.append(li)}
    if(!L.children.length){const li=document.createElement('li');li.textContent=q?'No songs match your search.':'No songs in this album yet.';L.append(li)}}
  for(const li of $('list').children)li.className=cur&&li.dataset.id===cur.id?'cur':''}
let tt;function say(m,undo){$('tmsg').textContent=m;$('undo').hidden=!undo;$('undo').onclick=()=>{undo();$('toast').hidden=true};$('toast').style.paddingRight=undo?'':'16px';$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,undo?7000:3000)}

function updateUploadQueue(){const groups=[...new Set(uploadQueue.map(item=>item.album||'Unsorted'))];
  $('upload-status').textContent=uploading?'':uploadQueue.length?`${uploadQueue.length} song(s) queued for ${groups.slice(0,4).join(', ')}${groups.length>4?'…':''}`:'';
  $('upload-start').disabled=uploading||!uploadQueue.length;$('upload-clear').hidden=uploading||!uploadQueue.length;
  $('upload-files').disabled=uploading;$('upload-folders').disabled=uploading;$('upload-album').disabled=uploading}
function enqueueFiles(files,folders){
  if(uploading)return;
  const items=[],bad=[],target=$('upload-album').value.trim();
  for(const file of files){
    const ext=(file.name.match(/\.[a-z0-9]{1,8}$/i)||[''])[0].toLowerCase();
    if(!['.mp3','.m4a','.aac','.wav','.ogg','.opus','.flac'].includes(ext)||!file.size){bad.push(file.name);continue}
    let album=target,identity;
    if(folders){
      const parts=(file.webkitRelativePath||file.name).split('/').filter(Boolean);
      const relative=parts.length>1?parts.slice(1).join('/'):parts[0];
      if(parts.length>1)album=parts[parts.length-2];
      identity=relative.includes('/')?relative:album?album+'/'+file.name:file.name;
    }else identity=album?album+'/'+file.name:file.name;
    if(album.length>200){bad.push(file.name+' (album name too long)');continue}
    items.push({file,album,identity});
  }
  if(!folders&&!target&&files.length){$('upload-status').textContent='Enter an album name for the selected songs.';$('upload-files').value='';return}
  uploadQueue.push(...items);updateUploadQueue();
  if(bad.length)$('upload-status').textContent=`Skipped ${bad.length} unsupported or empty file(s): ${bad.slice(0,3).join(', ')}`;
  $('upload-files').value='';
  $('upload-folders').value='';
}
async function uploadSelected(){if(uploading||!uploadQueue.length)return;uploading=true;const pending=uploadQueue;uploadQueue=[];updateUploadQueue();
  let uploaded=0,skipped=0;const remaining=[],errors=[];
  for(let i=0;i<pending.length;i++){const item=pending[i],id=songId(item.identity,item.file.size);
    if(byId[id]){skipped++;continue}
    $('upload-status').textContent=`Converting ${i+1}/${pending.length}: ${item.file.name} (first use downloads the converter)`;
    try{
      const result=await convertInBrowser(item.file);
      $('upload-status').textContent=`Uploading ${i+1}/${pending.length}: ${item.file.name}`;
      const signed=await api('upload-url/'+id,{method:'POST'});
      const response=await fetch(signed.url,{method:'PUT',mode:'cors',credentials:'omit',headers:{'content-type':'audio/mpeg'},body:result.audio});
      if(!response.ok)throw Error(`Storage upload failed (${response.status}): ${(await response.text()).slice(0,180)}`);
      await api('songs/'+id,{method:'PUT',body:JSON.stringify({
        name:item.file.name.replace(/\.[^.]+$/,'')||item.file.name,album:item.album,peaks:result.peaks,
      })});
      const song={id,name:item.file.name.replace(/\.[^.]+$/,'')||item.file.name,album:item.album,bytes:result.audio.length,peaks:result.peaks};
      songs.push(song);byId[id]=song;uploaded++
    }catch(error){remaining.push(item);errors.push(`${item.file.name}: ${error.message}`);
      if(error.message==='login'){remaining.push(...pending.slice(i+1));break}}
  }
  uploadQueue=remaining;uploading=false;songs.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  refreshAlbums();screen();if(uploaded)prepareSoon();updateUploadQueue();
  $('upload-status').textContent=errors.length?`${uploaded} uploaded, ${skipped} already present, ${errors.length} failed; ${remaining.length} remain queued. ${errors[0]}`:`${uploaded} uploaded, ${skipped} already present.`}
$('upload-files').onchange=e=>enqueueFiles([...e.target.files],false);
$('upload-folders').onchange=e=>enqueueFiles([...e.target.files],true);
$('upload-start').onclick=uploadSelected;
$('upload-clear').onclick=()=>{uploadQueue=[];updateUploadQueue()};
$('album-rename').onclick=async()=>{const from=$('album').value;if(!from||from==='__unfiled__')return;
  const to=prompt('New album name',from);if(to===null)return;const next=to.trim();
  if(!next||next.length>200)return say('Enter an album name of 1 to 200 characters');
  try{await api('albums',{method:'PATCH',body:JSON.stringify({from,to:next})});
    for(const song of songs)if(song.album===from)song.album=next;
    if($('upload-album').value===from)$('upload-album').value=next;
    refreshAlbums();$('album').value=next;ls('album',next);updateAlbumControls();screen();prepareSoon();say('Album renamed')}
  catch(error){say('Could not rename album: '+error.message)}};
$('album-delete').onclick=async()=>{const album=$('album').value;if(!album||album==='__unfiled__')return;
  if(!confirm(`Delete album "${album}"? Its songs will stay in your library as Unsorted.`))return;
  try{await api('albums?name='+encodeURIComponent(album),{method:'DELETE'});
    for(const song of songs)if(song.album===album)song.album='';
    if($('upload-album').value===album)$('upload-album').value='';
    refreshAlbums();screen();prepareSoon();say('Album deleted; songs kept as Unsorted')}
  catch(error){say('Could not delete album: '+error.message)}};

/* ---- buttons ---- */
$('play').onclick=()=>{if(mode==='mix'&&!mix)return newMix();if(au.paused){if(au.error){jump=lastT;au.src=au.src}retries=0;go()}else{want=false;au.pause()}};
$('next').onclick=skip;$('prev').onclick=back;$('rep').onclick=()=>{if(cur)setRep(!rep)};
$('shuffle').onclick=newMix;$('full').onclick=()=>openSong(cur,songTime());$('back').onclick=backToMix;
$('mstart').onclick=()=>{pend=rnd(au.currentTime);marks();draw()};
$('mend').onclick=()=>{if(pend==null)return say('Mark the start first');const a=pend,b=au.currentTime;if(b-a<1)return say('The end must be at least 1 second after the start');pend=null;addClip(a,b)};
$('find').oninput=()=>list();
$('album').onchange=()=>{ls('album',$('album').value);if($('album').value&&$('album').value!=='__unfiled__')$('upload-album').value=$('album').value;updateAlbumControls();list(true);prepareSoon()};
const set=ls('set')||{};$('secs').value=set.secs||30;$('fade').checked=set.fade!==false;$('only').checked=!!set.only;
for(const i of['secs','fade','only'])$(i).addEventListener('change',()=>{$('secs').value=Math.max(5,Math.min(300,+$('secs').value||30));ls('set',{secs:+$('secs').value,fade:$('fade').checked,only:$('only').checked});prepareSoon()});
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||/INPUT/.test(e.target.tagName)||$('login').open)return;
  if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click()}else if(mode==='song'&&e.key==='[')$('mstart').click();else if(mode==='song'&&e.key===']')$('mend').click();else if(e.key.toLowerCase()==='n')skip()});
async function boot(){try{const v=await api('library');tags=v.tags;for(const[id,c]of Object.entries(ls('wait')||{})){if(c.length)tags[id]=c;else delete tags[id]}
    songs=Object.entries(v.songs).map(([id,s])=>({id,...s})).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));byId=Object.fromEntries(songs.map(s=>[s.id,s]));
    refreshAlbums();screen();flush();if(songs.length)prepare().catch(()=>{})}
  catch(e){if(e.message!=='login'){$('title').textContent='Could not load';$('what').textContent=e.message}}}
draw();boot();
})();
