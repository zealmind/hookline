(()=>{
const $=id=>document.getElementById(id),API='https://suogphqcwgtzpcvukvak.supabase.co/functions/v1/hookline';
const ls=(key,value)=>{try{if(value===undefined)return JSON.parse(localStorage.getItem('wm.'+key));localStorage.setItem('wm.'+key,JSON.stringify(value))}catch{return null}};
const el=(tag,props={},...kids)=>{const node=Object.assign(document.createElement(tag),props);node.append(...kids);return node};
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
const byName=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true});
let songs=[],byId={},albums=[],playlists=[],playlistSongs=[],tags={},loaded=false;

/* ---- server ---- */
async function api(path,opt={}){const headers=new Headers(opt.headers||{}),token=ls('session');
  if(opt.body)headers.set('content-type','application/json');
  if(path!=='login'&&token)headers.set('authorization','Bearer '+token);
  const response=await fetch(API+'/api/'+path,{...opt,headers,credentials:'omit'}),value=await response.json().catch(()=>({}));
  if(response.status===401&&path!=='login'){localStorage.removeItem('wm.session');if(!$('login').open)$('login').showModal();throw Error('login')}
  if(!response.ok)throw Error(value.error||'Something went wrong');
  if(path==='login'&&typeof value.token==='string')ls('session',value.token);
  return value}
const send=(path,method,body)=>api(path,{method,...(body?{body:JSON.stringify(body)}:{})});
async function load(){const value=await api('library');
  songs=Object.entries(value.songs||{}).map(([id,song])=>({id,...song})).sort(byName);byId=Object.fromEntries(songs.map(song=>[song.id,song]));
  albums=(value.albums||[]).sort(byName);playlists=(value.playlists||[]).sort(byName);playlistSongs=value.playlistSongs||[];tags=value.tags||{};
  for(const [id,clips] of Object.entries(waiting()))if(Array.isArray(clips))tags[id]=clips;
  loaded=true;render();syncClips();if(route().kind==='sharing')await loadLinks()}
// Make a change, then show the library as the server now has it.
async function change(work,done){try{await work()}catch(error){render();if(error.message!=='login')toast(error.message);return false}
  if(done)toast(done);
  try{await load()}catch(error){if(error.message!=='login')toast('Saved, but the list could not be refreshed')}
  return true}
$('login').oncancel=event=>event.preventDefault();
$('login-form').onsubmit=async event=>{event.preventDefault();$('login-error').textContent='';
  try{await send('login','POST',{password:$('password').value});$('password').value='';$('login').close()}
  catch(error){$('login-error').textContent=error.message;return}
  start();if(openId&&!audio.hasAttribute('src'))loadAudio(openId)};
$('logout').onclick=async()=>{await send('logout','POST').catch(()=>{});localStorage.removeItem('wm.session');location.reload()};

/* ---- messages and questions ---- */
let toastTimer;
function toast(text){const box=$('toast');box.textContent=text;if(box.matches(':popover-open'))box.hidePopover();box.showPopover();clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.hidePopover(),4000)}
let answer=null;
// Resolves to the typed name, true, or null when cancelled.
function ask({title,text='',yes,value,check}){const input=$('ask-input'),naming=value!==undefined;
  $('ask-title').textContent=title;$('ask-text').textContent=text;$('ask-text').hidden=!text;$('ask-error').textContent='';$('ask-yes').textContent=yes;input.hidden=!naming;input.value=value||'';
  $('ask').showModal();if(naming)input.select();else $('ask-no').focus();
  return new Promise(resolve=>{answer=resolve;$('ask-form').onsubmit=event=>{event.preventDefault();const name=input.value.trim(),problem=naming&&check(name);
    if(problem){$('ask-error').textContent=problem;return}
    answer=null;$('ask').close();resolve(naming?name:true)}})}
$('ask-no').onclick=()=>$('ask').close();
$('ask').onclose=()=>{if(answer){answer(null);answer=null}};
const albumProblem=name=>!name?'Type a name':name.length>200||/[\/\\\u0000-\u001f]/.test(name)?'Names can\'t contain / or \\':'';
const playlistProblem=name=>!name?'Type a name':'';
const taken=(list,name,except)=>list.some(item=>item.name===name&&item!==except)?'That name is already used':'';
async function newPlaylist(){const name=await ask({title:'New playlist',yes:'Create',value:'',check:n=>playlistProblem(n)||taken(playlists,n)});if(!name)return null;
  let made=null;return await change(async()=>{made=await send('playlists','POST',{name})},'Playlist created')?made.id:null}

/* ---- pages: #songs, #playlists, #albums, #playlist/id, #album/name ---- */
function route(){const [kind,...rest]=location.hash.slice(1).split('/');let key='';try{key=decodeURIComponent(rest.join('/'))}catch{}
  return{kind:['songs','playlists','albums','sharing','playlist','album'].includes(kind)?kind:'songs',key}}
function render(){const {kind,key}=route(),tab=kind==='playlist'?'playlists':kind==='album'?'albums':kind;
  for(const link of document.querySelectorAll('nav a'))link.hash==='#'+tab?link.setAttribute('aria-current','page'):link.removeAttribute('aria-current');
  $('p-songs').hidden=kind!=='songs';$('p-groups').hidden=kind!=='playlists'&&kind!=='albums';$('p-detail').hidden=kind!=='playlist'&&kind!=='album';$('p-sharing').hidden=kind!=='sharing';
  $('album-names').replaceChildren(...albums.map(album=>el('option',{value:album.name})));
  renderFilter();
  if(kind==='songs')renderSongs();else if(kind==='playlist'||kind==='album')renderDetail(kind,key);else if(kind==='sharing')renderLinks();else renderGroups(kind);
  if(openId)byId[openId]?renderSongPanel():$('song').close()}
addEventListener('hashchange',()=>{render();scrollTo(0,0);if(route().kind==='sharing')loadLinks()});
const inPlaylist=id=>playlistSongs.filter(item=>item.playlist_id===id).map(item=>byId[item.song_id]).filter(Boolean).sort(byName);
const inAlbum=name=>songs.filter(song=>song.album===name);
function songButton(song,detail){const count=(tags[song.id]||[]).length,button=el('button',{className:'item'},el('span',{},song.name,el('small',{textContent:detail})));
  if(count)button.append(el('span',{className:'tag',textContent:plural(count,'clip')}));button.onclick=()=>openSong(song.id);return button}
const nothing=text=>el('li',{className:'none',textContent:loaded?text:'Loading'});

function renderFilter(){const select=$('filter'),old=select.value;select.replaceChildren(new Option('All songs',''),new Option('Without clips','untagged'));
  if(albums.length){const group=el('optgroup',{label:'Albums'});group.append(...albums.map(album=>new Option(album.name,'album:'+album.name)));select.append(group)}
  select.value=old;if(select.selectedIndex<0)select.value=''}
function renderSongs(){const query=$('search').value.trim().toLowerCase(),filter=$('filter').value;
  const shown=songs.filter(song=>(!query||song.name.toLowerCase().includes(query))&&(!filter||(filter==='untagged'?!(tags[song.id]||[]).length:song.album===filter.slice(6))));
  $('song-list').replaceChildren(...shown.map(song=>el('li',{},songButton(song,song.album||'No album'))));
  if(!shown.length)$('song-list').append(nothing(songs.length?'No songs match.':'No songs yet. Tap "Add songs" to upload some.'))}
$('search').oninput=renderSongs;$('filter').onchange=renderSongs;

function renderGroups(kind){const lists=kind==='playlists';
  $('group-help').textContent=lists?'Pick any of these in the player. A song can be in several playlists.':'Albums keep your songs organised. Each song is in one album.';
  $('group-new').textContent=lists?'New playlist':'New album';
  const items=lists?playlists.map(p=>[p.name,inPlaylist(p.id).length,'#playlist/'+p.id]):albums.map(a=>[a.name,inAlbum(a.name).length,'#album/'+encodeURIComponent(a.name)]);
  $('group-list').replaceChildren(...items.map(([name,count,href])=>{const button=el('button',{className:'item'},el('span',{},name,el('small',{textContent:plural(count,'song')})));button.onclick=()=>location.hash=href;return el('li',{},button)}));
  if(!items.length)$('group-list').append(nothing(lists?'No playlists yet.':'No albums yet.'))}
$('group-new').onclick=async()=>{if(route().kind==='playlists'){const id=await newPlaylist();if(id)location.hash='#playlist/'+id;return}
  const name=await ask({title:'New album',yes:'Create',value:'',check:n=>albumProblem(n)||taken(albums,n)});
  if(name&&await change(()=>send('albums','POST',{name}),'Album created'))location.hash='#album/'+encodeURIComponent(name)};

function renderDetail(kind,key){const list=kind==='playlist',item=list?playlists.find(p=>p.id===key):albums.find(a=>a.name===key);
  $('back').textContent=list?'All playlists':'All albums';$('back').onclick=()=>location.hash=list?'#playlists':'#albums';
  for(const id of['detail-add','detail-rename','detail-delete'])$(id).hidden=!item;
  if(!item){$('detail-name').textContent=loaded?'Not found':'';$('detail-info').textContent='';$('detail-list').replaceChildren(nothing('It may have been renamed or deleted.'));return}
  const inside=list?inPlaylist(key):inAlbum(key);
  $('detail-name').textContent=item.name;$('detail-info').textContent=plural(inside.length,'song')+(!list&&inside.length?'. To delete this album, move or delete its songs first.':'');
  $('detail-add').textContent=list?'Add songs':'Upload songs';$('detail-add').onclick=()=>list?openPicker(item):openUpload(item.name);
  $('detail-rename').onclick=async()=>{const name=await ask({title:list?'Rename playlist':'Rename album',yes:'Rename',value:item.name,check:n=>(list?playlistProblem:albumProblem)(n)||taken(list?playlists:albums,n,item)});
    if(!name||name===item.name)return;
    if(list)change(()=>send('playlists/'+key,'PATCH',{name}),'Playlist renamed');
    else change(async()=>{await send('albums','PATCH',{from:key,to:name});history.replaceState(null,'','#album/'+encodeURIComponent(name))},'Album renamed')};
  $('detail-delete').disabled=!list&&inside.length>0;
  $('detail-delete').onclick=async()=>{if(!await ask({title:`Delete "${item.name}"?`,text:list?'Only the playlist is deleted. Its songs stay in your library.':'This album is empty.',yes:'Delete'}))return;
    if(await change(()=>list?send('playlists/'+key,'DELETE'):send('albums?name='+encodeURIComponent(key),'DELETE'),list?'Playlist deleted':'Album deleted'))location.replace(list?'#playlists':'#albums')};
  $('detail-list').replaceChildren(...inside.map(song=>{const row=el('li',{},songButton(song,list?song.album||'No album':''));
    if(list){const remove=el('button',{textContent:'Remove'});remove.setAttribute('aria-label',`Remove ${song.name} from this playlist`);
      remove.onclick=()=>{remove.disabled=true;change(()=>send('playlists/'+key+'/songs/'+song.id,'DELETE'),'Removed from playlist')};row.append(remove)}
    return row}));
  if(!inside.length)$('detail-list').append(nothing(list?'This playlist is empty.':'This album is empty.'))}

/* ---- private player links ---- */
let links=null,linkError='';
async function loadLinks(){try{links=(await api('links')).links;linkError=''}catch(error){if(error.message==='login')return;linkError=/hookline_links/.test(error.message)?'Sharing is not set up yet. Run the hookline_links migration in Supabase.':'Could not load links: '+error.message}
  renderLinks()}
const linkAddress=link=>new URL('./#'+link.key,location.href).href;
function renderLinks(){$('link-new').disabled=!links;
  $('link-list').replaceChildren(...(links||[]).map(link=>{const copy=el('button',{textContent:'Copy link'}),off=el('button',{textContent:'Turn off',className:'bad'});
    copy.setAttribute('aria-label','Copy link for '+link.name);off.setAttribute('aria-label','Turn off link for '+link.name);
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(linkAddress(link));toast('Link for '+link.name+' copied')}catch{ask({title:'Copy this link',yes:'Done',value:linkAddress(link),check:()=>''})}};
    off.onclick=async()=>{if(await ask({title:`Turn off the link for "${link.name}"?`,text:'Anyone using it stops being able to listen. To share again you would send a new link.',yes:'Turn off'}))change(()=>send('links/'+link.id,'DELETE'),'Link turned off')};
    return el('li',{style:'flex-wrap:wrap;padding:10px 0'},el('strong',{style:'flex:1 1 90px;overflow-wrap:anywhere',textContent:link.name}),copy,off)}));
  if(!links?.length)$('link-list').append(el('li',{className:'none',textContent:linkError||(links?'No links yet. Nobody can use the player until you make one.':'Loading')}))}
$('link-new').onclick=async()=>{const name=await ask({title:'Who is this link for?',yes:'Create',value:'',check:n=>!n?'Type a name, such as Family':taken(links,n)});if(name)change(()=>send('links','POST',{name}),'Link created. Tap "Copy link" to share it.')};

/* ---- choose songs for a playlist ---- */
let pickFor=null,picked=new Set(),pickBusy=false;
function openPicker(playlist){pickFor=playlist;picked=new Set();$('pick-search').value='';$('pick-title').textContent='Add to '+playlist.name;renderPicker();$('picker').showModal()}
function pickable(){const query=$('pick-search').value.trim().toLowerCase(),have=new Set(inPlaylist(pickFor.id).map(song=>song.id));
  return songs.filter(song=>!have.has(song.id)&&(!query||(song.name+' '+song.album).toLowerCase().includes(query)))}
function renderPicker(){const shown=pickable();
  $('pick-list').replaceChildren(...shown.map(song=>{const box=el('input',{type:'checkbox',checked:picked.has(song.id)});
    box.onchange=()=>{box.checked?picked.add(song.id):picked.delete(song.id);pickState()};return el('li',{},el('label',{className:'check'},box,el('span',{},song.name,el('small',{textContent:song.album||'No album'}))))}));
  if(!shown.length)$('pick-list').append(nothing(songs.length?'No more songs to add.':'Your library is empty. Upload songs first.'));pickState()}
function pickState(){const shown=pickable();$('pick-all').checked=shown.length>0&&shown.every(song=>picked.has(song.id));$('pick-all').disabled=!shown.length||pickBusy;
  $('pick-go').disabled=!picked.size||pickBusy;$('pick-go').textContent=pickBusy?'Adding':picked.size?'Add '+plural(picked.size,'song'):'Add songs'}
$('pick-search').oninput=renderPicker;$('pick-close').onclick=()=>$('picker').close();
$('pick-all').onchange=()=>{for(const song of pickable())$('pick-all').checked?picked.add(song.id):picked.delete(song.id);renderPicker()};
$('pick-go').onclick=async()=>{const ids=[...picked],id=pickFor.id;let added=0;pickBusy=true;pickState();
  await change(async()=>{try{for(const song_id of ids){await send('playlists/'+id+'/songs','POST',{song_id});added++;picked.delete(song_id)}}
    catch(error){if(!added||error.message==='login')throw error;toast(`Added ${added} of ${ids.length}. ${error.message}`)}},null);
  pickBusy=false;if(added===ids.length){$('picker').close();toast('Added '+plural(added,'song'))}else renderPicker()};

/* ---- one song: clips, playlists, album, delete ---- */
let openId=null,mark=null,previewEnd=null,saving=false,syncing=false;const audio=$('audio');audio.crossOrigin='anonymous';
const time=seconds=>{seconds=Math.round((seconds||0)*10)/10;const minutes=Math.floor(seconds/60);return minutes+':'+(seconds-minutes*60).toFixed(1).padStart(4,'0')};
const readTime=text=>{const parts=text.trim().split(':').map(part=>part===''?NaN:Number(part));return parts.length<4&&parts.every(n=>Number.isFinite(n)&&n>=0)?parts.reduce((sum,n)=>sum*60+n,0):NaN};
const length=song=>song.bytes/480*.024,status=text=>$('song-status').textContent=text;
const quiet=()=>{audio.pause();audio.removeAttribute('src');audio.load()};
function openSong(id){openId=id;mark=previewEnd=null;quiet();status('Loading song');renderSongPanel();$('song').showModal();$('song').scrollTop=0;loadAudio(id)}
async function loadAudio(id){try{const value=await api('media-ticket?path='+encodeURIComponent('/audio/song/'+id+'.mp3'));if(openId===id){audio.src=value.url;status('')}}
  catch(error){if(openId===id)status('Could not open the song: '+error.message)}}
$('song-close').onclick=()=>$('song').close();
$('song').onclose=()=>{openId=mark=previewEnd=null;quiet()};
function renderSongPanel(){const song=byId[openId];$('song-name').textContent=song.name;$('song-len').textContent=time(length(song)).replace(/\.\d$/,'')+' long';
  renderClips();
  const mine=new Set(playlistSongs.filter(item=>item.song_id===song.id).map(item=>item.playlist_id));
  $('song-playlists').replaceChildren(...playlists.map(playlist=>{const box=el('input',{type:'checkbox',checked:mine.has(playlist.id)});
    box.onchange=()=>{const add=box.checked;box.disabled=true;change(()=>add?send('playlists/'+playlist.id+'/songs','POST',{song_id:song.id}):send('playlists/'+playlist.id+'/songs/'+song.id,'DELETE'),(add?'Added to ':'Removed from ')+playlist.name)};
    return el('li',{},el('label',{className:'check'},box,playlist.name))}));
  const select=$('song-album');select.disabled=false;select.replaceChildren(new Option('No album',''),...albums.map(album=>new Option(album.name,album.name)));select.value=song.album||''}
$('song-album').onchange=()=>{const album=$('song-album').value,id=openId;$('song-album').disabled=true;change(()=>send('songs/'+id,'PATCH',{album}),album?'Moved to '+album:'Removed from album')};
$('song-new-playlist').onclick=async()=>{const id=openId,playlist=await newPlaylist();if(playlist)await change(()=>send('playlists/'+playlist+'/songs','POST',{song_id:id}),'Playlist created with this song')};
$('song-delete').onclick=async()=>{const song=byId[openId];if(!await ask({title:`Delete "${song.name}"?`,text:'It is removed from your library and every playlist. This can\'t be undone.',yes:'Delete song'}))return;
  const done=await change(async()=>{await send('songs/'+song.id,'DELETE');const list=waiting();delete list[song.id];ls('wait',list)},'Song deleted');
  if(!done)load().catch(()=>{})};
function renderClips(){const clips=tags[openId]||[];
  $('clips').replaceChildren(...clips.map((clip,index)=>{const field=(key,label)=>{const input=el('input',{value:time(clip[key]),inputMode:'text'});input.setAttribute('aria-label',`Clip ${index+1} ${label}`);
      input.onchange=()=>{const value=Math.round(readTime(input.value)*10)/10,next=clips.map(c=>({...c}));next[index][key]=value;
        if(!Number.isFinite(value)||next[index].end>length(byId[openId])+.1||next[index].end-next[index].start<1){renderClips();return status('Use a time like 1:05. A clip must fit in the song and last at least a second.')}
        saveClips(next)};return input};
    const play=el('button',{textContent:'Play'}),remove=el('button',{textContent:'Delete',className:'bad end'});play.dataset.play='1';play.setAttribute('aria-label','Play clip '+(index+1));remove.setAttribute('aria-label','Delete clip '+(index+1));
    play.onclick=()=>{previewEnd=clip.end;audio.currentTime=clip.start;audio.play().catch(error=>status('Could not play the clip: '+error.message))};
    remove.onclick=()=>saveClips(clips.filter((_,i)=>i!==index));
    return el('li',{},play,field('start','start'),'to',field('end','end'),remove)}));
  clipState()}
function clipState(){const able=!!openId&&audio.readyState>=1&&!saving;$('mark-start').disabled=!able;$('mark-end').disabled=!able||mark===null;$('mark-end').className=mark===null?'':'go';
  $('mark-start').textContent=mark===null?'Clip starts here':'Starts at '+time(mark);
  for(const control of $('clips').querySelectorAll('button,input'))control.disabled=saving||(!!control.dataset.play&&!able)}
audio.onloadedmetadata=clipState;audio.onemptied=clipState;
audio.onerror=()=>{if(openId&&audio.hasAttribute('src'))status('Could not load this song')};
audio.ontimeupdate=()=>{if(previewEnd!==null&&!audio.paused&&audio.currentTime>=previewEnd){audio.pause();previewEnd=null}};
$('mark-start').onclick=()=>{mark=Math.round(audio.currentTime*10)/10;previewEnd=null;clipState();status('Now tap "Clip ends here" at the end of the part. Tap the start again to change it.')};
$('mark-end').onclick=async()=>{const end=Math.round(audio.currentTime*10)/10;if(end-mark<1)return status('The end must be at least a second after the start.');
  if(await saveClips([...(tags[openId]||[]),{start:mark,end}])){mark=null;clipState()}};
// Clip changes made offline wait on this device and are sent later.
function waiting(){const value=ls('wait');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
function settle(id,clips){const list=waiting();if(JSON.stringify(list[id])===JSON.stringify(clips)){delete list[id];ls('wait',list)}}
const setClips=(id,clips)=>{if(clips.length)tags[id]=clips;else delete tags[id]};
async function saveClips(next){if(saving||!openId)return false;const id=openId,clips=[...next].sort((a,b)=>a.start-b.start),tell=text=>{if(openId===id)status(text)};
  saving=true;clipState();tell('Saving');ls('wait',{...waiting(),[id]:clips});let ok=true;
  try{await send('tags/'+id,'PUT',clips);settle(id,clips);setClips(id,clips);tell('Clips saved')}
  catch(error){if(error instanceof TypeError||!navigator.onLine){setClips(id,clips);tell('Saved on this device. It will sync when you are online.')}
    else{ok=false;if(error.message!=='login')settle(id,clips);tell(error.message==='login'?'Log in to finish saving':'Could not save: '+error.message)}}
  saving=false;render();return ok}
async function syncClips(){if(syncing||saving||!navigator.onLine)return;syncing=true;
  try{for(const [id,clips] of Object.entries(waiting())){if(!byId[id]){settle(id,clips);continue}await send('tags/'+id,'PUT',clips);settle(id,clips)}}
  catch(error){if(error.message!=='login')toast('Some clip changes are still waiting to sync')}
  syncing=false}
addEventListener('online',syncClips);

/* ---- upload ---- */
// album is null for single files: they use the album typed in step 2.
let queue=[],busy=false;const TYPES=['mp3','m4a','aac','wav','ogg','opus','flac'];
function openUpload(album){if(album&&!busy)$('up-album').value=album;renderQueue();if(!$('upload').open)$('upload').showModal()}
$('add').onclick=()=>openUpload(route().kind==='album'?route().key:'');$('strip-open').onclick=()=>openUpload();$('up-close').onclick=()=>$('upload').close();
function choose(files,folder){let skipped=0;
  for(const file of files){const type=(file.name.split('.').pop()||'').toLowerCase();if(!TYPES.includes(type)||!file.size){skipped++;continue}
    let album=null,identity=null;
    if(folder){const parts=(file.webkitRelativePath||file.name).split('/').filter(Boolean),inner=parts.slice(1).join('/');
      if(parts.length>1){album=parts[parts.length-2];identity=inner.includes('/')?inner:album+'/'+file.name;if(albumProblem(album)||album!==album.trim()){skipped++;continue}}}
    queue.push({file,album,identity,note:'',error:false})}
  $('up-files').value=$('up-folder').value='';$('up-status').textContent=skipped?`Skipped ${plural(skipped,'file')} that can't be used.`:'';renderQueue()}
$('up-files').onchange=event=>choose([...event.target.files],false);$('up-folder').onchange=event=>choose([...event.target.files],true);
function renderQueue(){const loose=queue.some(item=>item.album===null);
  $('queue').replaceChildren(...queue.map(item=>{const row=el('li',{},el('span',{},item.file.name,el('small',{className:item.error?'err':'',textContent:item.note||(item.album?'Album: '+item.album:'')})));
    if(!busy){const remove=el('button',{textContent:'Remove'});remove.setAttribute('aria-label','Remove '+item.file.name);remove.onclick=()=>{queue=queue.filter(other=>other!==item);renderQueue()};row.append(remove)}
    return row}));
  $('up-album-box').hidden=!loose;
  for(const id of['up-files','up-folder','up-album'])$(id).disabled=busy;
  $('up-go').disabled=busy||!queue.length;$('up-go').textContent=busy?'Uploading':queue.length?(queue.some(item=>item.error)?'Try again: ':'Upload ')+plural(queue.length,'song'):'Upload';
  $('up-clear').hidden=busy||!queue.length}
$('up-clear').onclick=()=>{queue=[];$('up-status').textContent='';renderQueue()};
$('up-go').onclick=async()=>{const typed=$('up-album').value.trim();
  if(queue.some(item=>item.album===null)&&albumProblem(typed)){$('up-status').textContent=typed?albumProblem(typed):'Choose or type an album name first.';$('up-album').focus();return}
  const work=[...queue];let added=0,already=0,failed=0;busy=true;for(const item of work){item.note='Waiting';item.error=false}
  const finish=item=>{queue=queue.filter(other=>other!==item)};
  for(const [index,item] of work.entries()){const album=item.album??typed,name=item.file.name,id=window.HooklineUpload.songId(item.identity??album+'/'+name,item.file.size);
    const say=step=>{item.note=step;const text=`${step} ${index+1} of ${work.length}: ${name}`;$('up-status').textContent=$('strip-text').textContent=text;$('strip').hidden=false;renderQueue()};
    if(byId[id]){already++;finish(item);continue}
    try{say('Converting');const result=await window.HooklineUpload.convertInBrowser(item.file);
      say('Uploading');const signed=await send('upload-url/'+id,'POST',{album});
      const response=await fetch(signed.url,{method:'PUT',mode:'cors',credentials:'omit',headers:{'content-type':'audio/mpeg'},body:result.audio});
      if(!response.ok)throw Error(`Storage refused the file (${response.status}): ${(await response.text()).slice(0,180)}`);
      const song={name:name.replace(/\.[^.]+$/,'')||name,album,storage_path:signed.storage_path,peaks:result.peaks};
      await send('songs/'+id,'PUT',song);byId[id]={id,...song,bytes:result.audio.length};added++;finish(item)}
    catch(error){if(error.message==='login'){for(const rest of work.slice(index))rest.note='';failed=-1;break}
      failed++;item.error=true;item.note=error.message||String(error)}}
  busy=false;$('strip').hidden=true;renderQueue();
  const summary=[added&&plural(added,'song')+' added',already&&already+' already in your library',failed>0&&failed+' failed (see the list above)',failed<0&&'Log in, then tap Upload again'].filter(Boolean).join(', ');
  $('up-status').textContent=summary;if(!$('upload').open)toast(summary);
  load().catch(()=>{})};
addEventListener('beforeunload',event=>{if(busy)event.preventDefault()});

const start=()=>load().catch(error=>{if(error.message!=='login'){loaded=true;render();toast('Could not load your library: '+error.message)}});
render();start();
})();
