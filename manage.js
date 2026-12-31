(()=>{
const $=id=>document.getElementById(id),API='https://suogphqcwgtzpcvukvak.supabase.co/functions/v1/hookline';
const ls=(key,value)=>{try{if(value===undefined)return JSON.parse(localStorage.getItem('wm.'+key));localStorage.setItem('wm.'+key,JSON.stringify(value))}catch{return null}};
let songs=[],byId={},albums=[],playlists=[],playlistSongs=[],tags={},queue=[],uploading=false;
let tagSong=null,tagStart=null,tagPreviewEnd=null,tagSaving=false,tagSyncBusy=false;
const tagAudio=$('tag-audio');
tagAudio.crossOrigin='anonymous';
async function api(path,opt={}){const headers=new Headers(opt.headers||{}),token=ls('session');
  if(opt.body)headers.set('content-type','application/json');
  if(path!=='login'&&token)headers.set('authorization','Bearer '+token);
  const response=await fetch(API+'/api/'+path,{...opt,headers,credentials:'omit'}),value=await response.json().catch(()=>({}));
  if(response.status===401&&path!=='login'){localStorage.removeItem('wm.session');askLogin();throw Error('login')}
  if(!response.ok)throw Error(value.error||'Something went wrong');
  if(path==='login'&&typeof value.token==='string')ls('session',value.token);
  return value}
function askLogin(){if(!$('login').open)$('login').showModal()}
$('login').oncancel=event=>event.preventDefault();
$('login-form').onsubmit=async event=>{event.preventDefault();$('login-error').textContent='';
  try{await api('login',{method:'POST',body:JSON.stringify({password:$('password').value})});$('password').value='';$('login').close();await loadLibrary();
    if(tagSong&&!tagAudio.hasAttribute('src'))loadTagAudio(tagSong)}
  catch(error){$('login-error').textContent=error.message}};
$('logout').onclick=async()=>{await api('logout',{method:'POST'}).catch(()=>{});localStorage.removeItem('wm.session');location.href='index.html'};
function message(text){$('message').textContent=text}
function validAlbum(name){return !!name&&name===name.trim()&&name.length<=200&&!/[\/\\\u0000-\u001f]/.test(name)}
function formatTime(seconds){seconds=Math.round((seconds||0)*10)/10;const minutes=Math.floor(seconds/60);return minutes+':'+(seconds-minutes*60).toFixed(1).padStart(4,'0')}
function parseTime(value){const parts=String(value).trim().split(':').map(Number);return parts.length<4&&parts.length>0&&parts.every(value=>Number.isFinite(value)&&value>=0)?parts.reduce((total,value)=>total*60+value,0):NaN}
function songDuration(song){return song.bytes/480*.024}
function option(select,value,label){const item=document.createElement('option');item.value=value;item.textContent=label;select.append(item)}
function renderAlbums(){const counts=new Map();for(const song of songs)if(song.album)counts.set(song.album,(counts.get(song.album)||0)+1);
  const datalist=$('album-options'),filter=$('song-filter');datalist.replaceChildren();const selected=filter.value;filter.replaceChildren();option(filter,'','All albums');
  for(const {name} of albums){const item=document.createElement('option');item.value=name;datalist.append(item);option(filter,name,name)}
  if([...filter.options].some(item=>item.value===selected))filter.value=selected;
  const list=$('album-list');list.replaceChildren();
  for(const {name} of albums){const count=counts.get(name)||0,li=document.createElement('li'),row=document.createElement('div'),title=document.createElement('strong');
    row.className='album-row';title.textContent=`${name} · ${count} song${count===1?'':'s'}`;
    const rename=document.createElement('button');rename.className='alt';rename.textContent='Rename';rename.onclick=async()=>{const next=prompt('New album folder name',name);if(next===null)return;
      const cleaned=next.trim();if(!validAlbum(cleaned))return message('Use an album name of 1–200 characters without slashes.');
      try{await api('albums',{method:'PATCH',body:JSON.stringify({from:name,to:cleaned})});await loadLibrary();message('Album renamed')}
      catch(error){message('Could not rename album: '+error.message)}};
    const remove=document.createElement('button');remove.className='alt';remove.textContent='Delete empty album';remove.disabled=count>0;remove.title=count?'Remove its songs first':'';
    remove.onclick=async()=>{if(!confirm(`Delete empty album "${name}"?`))return;
      try{await api('albums?name='+encodeURIComponent(name),{method:'DELETE'});await loadLibrary();message('Empty album deleted')}
      catch(error){message('Could not delete album: '+error.message)}};
    row.append(title,rename,remove);li.append(row);list.append(li)}
  if(!albums.length){const li=document.createElement('li');li.className='muted';li.textContent='No albums yet.';list.append(li)}}
function albumSelect(current){const select=document.createElement('select');select.setAttribute('aria-label','Move song to album');
  option(select,'','Unsorted');for(const album of albums)option(select,album.name,album.name);select.value=current||'';return select}
function renderSongs(){const query=$('song-search').value.trim().toLowerCase(),filter=$('song-filter').value,list=$('song-list');list.replaceChildren();
  const visible=songs.filter(song=>(!filter||song.album===filter)&&(!query||song.name.toLowerCase().includes(query)));
  for(const song of visible){const li=document.createElement('li'),title=document.createElement('div'),name=document.createElement('strong'),album=albumSelect(song.album);
    title.className='song-title';name.textContent=song.name;title.append(name);
    const clipCount=(tags[song.id]||[]).length,tagButton=document.createElement('button');
    tagButton.className='alt';tagButton.textContent=clipCount?`Edit clips (${clipCount})`:'Add clip tags';tagButton.onclick=()=>openTagEditor(song);
    album.onchange=async()=>{const next=album.value;if(next===song.album)return;
      try{await api('songs/'+song.id,{method:'PATCH',body:JSON.stringify({album:next})});await loadLibrary();message(next?'Song moved into '+next:'Song moved to Unsorted')}
      catch(error){album.value=song.album||'';message('Could not move song: '+error.message)}};
    const picker=document.createElement('select');picker.setAttribute('aria-label','Add song to playlist');
    if(playlists.length){for(const playlist of playlists)option(picker,playlist.id,playlist.name)}
    else option(picker,'','Create a playlist first');
    const add=document.createElement('button');add.className='alt';add.textContent='Add to playlist';add.disabled=!playlists.length;
    add.onclick=async()=>{if(!picker.value)return;
      try{await api('playlists/'+picker.value+'/songs',{method:'POST',body:JSON.stringify({song_id:song.id})});await loadLibrary();message('Added to playlist')}
      catch(error){message('Could not add song: '+error.message)}};
    const remove=document.createElement('button');remove.className='alt';remove.textContent='Delete song';remove.onclick=async()=>{
      if(!confirm(`Permanently delete "${song.name}" from the library and all playlists? Existing imported source files remain untouched.`))return;
      try{await api('songs/'+song.id,{method:'DELETE'});forgetPendingTags(song.id);await loadLibrary();message('Song permanently deleted')}
      catch(error){message('Could not delete song: '+error.message);await loadLibrary()}};
    const playlistAdd=document.createElement('div');playlistAdd.className='row';playlistAdd.append(picker,add);
    const songActions=document.createElement('div');songActions.className='row';songActions.append(tagButton,remove);
    li.append(title,album,playlistAdd,songActions);list.append(li)}
  if(!visible.length){const li=document.createElement('li');li.className='muted';li.textContent='No songs match this filter.';list.append(li)}}
function renderTagClips(){if(!tagSong)return;const list=$('tag-clips');list.replaceChildren();
  const clips=tags[tagSong.id]||[];
  clips.forEach((clip,index)=>{const row=document.createElement('li'),play=document.createElement('button'),start=document.createElement('input'),separator=document.createElement('span'),end=document.createElement('input'),length=document.createElement('span'),remove=document.createElement('button');
    row.dataset.index=index;play.type='button';play.className='alt';play.dataset.action='play';play.textContent='Play clip';
    start.type=end.type='text';start.inputMode=end.inputMode='decimal';start.value=formatTime(clip.start);end.value=formatTime(clip.end);
    start.dataset.time='start';end.dataset.time='end';start.setAttribute('aria-label',`Clip ${index+1} start time`);end.setAttribute('aria-label',`Clip ${index+1} end time`);
    separator.textContent='to';length.textContent=formatTime(clip.end-clip.start);
    remove.type='button';remove.className='alt';remove.dataset.action='delete';remove.textContent='Delete clip';
    row.append(play,start,separator,end,length,remove);list.append(row)});
  if(!clips.length){const empty=document.createElement('li');empty.className='muted';empty.textContent='No clips tagged yet.';list.append(empty)}
  updateTagControls()}
function updateTagControls(){const canMark=!!tagSong&&tagAudio.readyState>=1&&!tagSaving;
  $('tag-start').disabled=!canMark;$('tag-end').disabled=!canMark||tagStart===null;
  $('tag-start').textContent=tagStart===null?'Mark start':'Start at '+formatTime(tagStart);
  $('tag-clips').querySelectorAll('button,input').forEach(control=>control.disabled=tagSaving||(control.dataset.action==='play'&&!canMark))}
function pendingTagWrites(){const value=ls('wait');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
function storePendingTags(id,clips){const pending=pendingTagWrites();pending[id]=clips;ls('wait',pending)}
function clearPendingTags(id,clips){const pending=pendingTagWrites();if(JSON.stringify(pending[id])===JSON.stringify(clips)){delete pending[id];ls('wait',pending)}}
function forgetPendingTags(id){const pending=pendingTagWrites();delete pending[id];ls('wait',pending)}
async function flushPendingTagWrites(){if(tagSyncBusy||!navigator.onLine)return;tagSyncBusy=true;
  try{for(const [id,clips] of Object.entries(pendingTagWrites())){
      await api('tags/'+id,{method:'PUT',body:JSON.stringify(clips)});clearPendingTags(id,clips);
      if(clips.length)tags[id]=clips;else delete tags[id];
      if(tagSong?.id===id)$('tag-status').textContent='Clip tags synced'
    }}
  catch(error){message('Could not sync pending clip tags: '+error.message)}
  finally{tagSyncBusy=false;renderSongs();if(tagSong)renderTagClips()}}
async function saveClipTags(next){if(!tagSong||tagSaving)return false;
  const song=tagSong,clips=[...next].sort((a,b)=>a.start-b.start);tagSaving=true;$('tag-status').textContent='Saving clip tags…';updateTagControls();
  storePendingTags(song.id,clips);
  try{await api('tags/'+song.id,{method:'PUT',body:JSON.stringify(clips)});clearPendingTags(song.id,clips);
    if(clips.length)tags[song.id]=clips;else delete tags[song.id];
    renderSongs();renderTagClips();$('tag-status').textContent='Clip tags saved';return true}
  catch(error){if(error.name==='TypeError'||!navigator.onLine){
      if(clips.length)tags[song.id]=clips;else delete tags[song.id];
      renderSongs();renderTagClips();$('tag-status').textContent='Saved on this device; will sync when online';return true}
    $('tag-status').textContent='Could not save clip tags: '+error.message;return false}
  finally{tagSaving=false;updateTagControls()}}
function openTagEditor(song){tagSong=song;tagStart=null;tagPreviewEnd=null;tagAudio.pause();tagAudio.removeAttribute('src');tagAudio.load();
  $('tag-title').textContent=song.name;$('tag-album').textContent=song.album||'Unsorted';$('tag-time').textContent='0:00.0';$('tag-status').textContent='Loading song…';
  renderTagClips();$('tag-editor').showModal();
  loadTagAudio(song)}
async function loadTagAudio(song){const path='/audio/song/'+song.id+'.mp3';
  try{const value=await api('media-ticket?path='+encodeURIComponent(path));if(tagSong!==song)return;tagAudio.src=value.url;tagAudio.load();$('tag-status').textContent='';updateTagControls()}
  catch(error){if(tagSong===song)$('tag-status').textContent='Could not open song: '+error.message}}
function closeTagEditor(){tagAudio.pause();tagAudio.removeAttribute('src');tagAudio.load();$('tag-editor').close();tagSong=null;tagStart=null;tagPreviewEnd=null}
tagAudio.onloadedmetadata=updateTagControls;
tagAudio.onerror=()=>{if(tagSong)$('tag-status').textContent='Could not load the song for tagging'};
tagAudio.ontimeupdate=()=>{ $('tag-time').textContent=formatTime(tagAudio.currentTime);
  if(tagPreviewEnd!==null&&!tagAudio.paused&&tagAudio.currentTime>=tagPreviewEnd){tagAudio.pause();tagAudio.currentTime=tagPreviewEnd;tagPreviewEnd=null}};
$('tag-start').onclick=()=>{if(!tagSong)return;tagStart=tagAudio.currentTime;updateTagControls();$('tag-status').textContent='Start marked at '+formatTime(tagStart)};
$('tag-end').onclick=async()=>{if(!tagSong||tagStart===null)return;const end=Math.round(tagAudio.currentTime*10)/10,start=Math.round(tagStart*10)/10;
  if(end-start<1)return $('tag-status').textContent='The end must be at least one second after the start';
  if(await saveClipTags([...(tags[tagSong.id]||[]),{start,end}])){tagStart=null;updateTagControls()}};
$('tag-clips').onclick=async event=>{const button=event.target.closest('button'),row=button?.closest('li');if(!button||!row||!tagSong)return;
  const clips=tags[tagSong.id]||[],index=Number(row.dataset.index),clip=clips[index];if(!clip)return;
  if(button.dataset.action==='play'){tagPreviewEnd=clip.end;tagAudio.currentTime=clip.start;tagAudio.play().catch(error=>{$('tag-status').textContent='Could not play clip: '+error.message})}
  else if(button.dataset.action==='delete')await saveClipTags(clips.filter((_,position)=>position!==index))};
$('tag-clips').onchange=async event=>{const input=event.target.closest('input'),row=input?.closest('li');if(!input||!row||!tagSong)return;
  const clips=(tags[tagSong.id]||[]).map(clip=>({...clip})),index=Number(row.dataset.index),value=parseTime(input.value);
  if(!clips[index]||!Number.isFinite(value)){renderTagClips();$('tag-status').textContent='Enter a valid time such as 1:05.2';return}
  clips[index][input.dataset.time]=Math.round(value*10)/10;
  if(clips[index].start<0||clips[index].end>songDuration(tagSong)||clips[index].end-clips[index].start<1){renderTagClips();$('tag-status').textContent='Clip times must be within the song and at least one second apart';return}
  await saveClipTags(clips)};
$('tag-close').onclick=closeTagEditor;
$('tag-editor').onclose=()=>{tagAudio.pause();tagAudio.removeAttribute('src');tagAudio.load();tagSong=null;tagStart=null;tagPreviewEnd=null};
function renderPlaylists(){const list=$('playlist-list');list.replaceChildren();
  for(const playlist of playlists){const li=document.createElement('li'),details=document.createElement('details'),summary=document.createElement('summary'),actions=document.createElement('div');
    details.className='playlist';summary.textContent=`${playlist.name} · ${playlistSongs.filter(item=>item.playlist_id===playlist.id).length} songs`;
    actions.className='row';
    const rename=document.createElement('button');rename.className='alt';rename.textContent='Rename';rename.onclick=async()=>{const name=prompt('New playlist name',playlist.name);if(name===null)return;
      const next=name.trim();if(!next||next.length>200)return message('Playlist names must be 1–200 characters.');
      try{await api('playlists/'+playlist.id,{method:'PATCH',body:JSON.stringify({name:next})});await loadLibrary();message('Playlist renamed')}
      catch(error){message('Could not rename playlist: '+error.message)}};
    const remove=document.createElement('button');remove.className='alt';remove.textContent='Delete playlist';remove.onclick=async()=>{if(!confirm(`Delete playlist "${playlist.name}"? Its songs will remain in their albums.`))return;
      try{await api('playlists/'+playlist.id,{method:'DELETE'});await loadLibrary();message('Playlist deleted; songs kept')}
      catch(error){message('Could not delete playlist: '+error.message)}};
    actions.append(rename,remove);
    const tracks=document.createElement('ul');
    for(const membership of playlistSongs.filter(item=>item.playlist_id===playlist.id)){const song=byId[membership.song_id];if(!song)continue;
      const row=document.createElement('li'),label=document.createElement('span'),unlink=document.createElement('button');
      label.textContent=song.name+(song.album?' · '+song.album:'');unlink.className='alt';unlink.textContent='Remove from playlist';
      unlink.onclick=async()=>{try{await api('playlists/'+playlist.id+'/songs/'+song.id,{method:'DELETE'});await loadLibrary();message('Removed from playlist; song kept')}
        catch(error){message('Could not remove playlist reference: '+error.message)}};
      row.append(label,unlink);tracks.append(row)}
    details.append(summary,actions,tracks);li.append(details);list.append(li)}
  if(!playlists.length){const li=document.createElement('li');li.className='muted';li.textContent='No playlists yet.';list.append(li)}}
async function loadLibrary(){const value=await api('library');songs=Object.entries(value.songs||{}).map(([id,song])=>({id,...song})).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    byId=Object.fromEntries(songs.map(song=>[song.id,song]));albums=value.albums||[];playlists=value.playlists||[];playlistSongs=value.playlistSongs||[];tags=value.tags||{};
    for(const [id,clips] of Object.entries(pendingTagWrites()))if(Array.isArray(clips))tags[id]=clips;
    renderAlbums();renderSongs();renderPlaylists();flushPendingTagWrites()}
$('album-form').onsubmit=async event=>{event.preventDefault();const name=$('new-album').value.trim();if(!validAlbum(name))return message('Use an album name of 1–200 characters without slashes.');
  try{await api('albums',{method:'POST',body:JSON.stringify({name})});$('new-album').value='';await loadLibrary();message('Album folder created')}
  catch(error){message('Could not create album: '+error.message)}};
$('playlist-form').onsubmit=async event=>{event.preventDefault();const name=$('new-playlist').value.trim();if(!name||name.length>200)return message('Playlist names must be 1–200 characters.');
  try{await api('playlists',{method:'POST',body:JSON.stringify({name})});$('new-playlist').value='';await loadLibrary();message('Playlist created')}
  catch(error){message('Could not create playlist: '+error.message)}};
$('song-search').oninput=renderSongs;$('song-filter').onchange=renderSongs;

let queueBusy=false;
function updateQueue(){const names=[...new Set(queue.map(item=>item.album))];
  if(!uploading)$('upload-status').textContent=queue.length?`${queue.length} queued for ${names.slice(0,4).join(', ')}${names.length>4?'…':''}`:'';
  $('upload-start').disabled=uploading||!queue.length;$('upload-clear').hidden=uploading||!queue.length;
  $('upload-files').disabled=uploading;$('upload-folders').disabled=uploading;$('upload-album').disabled=uploading}
function enqueue(files,folderMode){if(uploading)return;const items=[],bad=[],target=$('upload-album').value.trim();
  for(const file of files){const ext=(file.name.match(/\.[a-z0-9]{1,8}$/i)||[''])[0].toLowerCase();
    if(!['.mp3','.m4a','.aac','.wav','.ogg','.opus','.flac'].includes(ext)||!file.size){bad.push(file.name);continue}
    let album=target,identity;
    if(folderMode){const parts=(file.webkitRelativePath||file.name).split('/').filter(Boolean),relative=parts.length>1?parts.slice(1).join('/'):parts[0];
      if(parts.length>1)album=parts[parts.length-2];identity=relative.includes('/')?relative:album+'/'+file.name}
    else identity=album+'/'+file.name;
    if(!validAlbum(album)){bad.push(file.name+' (invalid album folder name)');continue}
    items.push({file,album,identity})}
  if(!folderMode&&!target&&files.length){$('upload-status').textContent='Enter an album folder name first.';$('upload-files').value='';return}
  queue.push(...items);$('upload-files').value='';$('upload-folders').value='';updateQueue();
  if(bad.length)$('upload-status').textContent=`Skipped ${bad.length} unsupported or invalid file(s): ${bad.slice(0,3).join(', ')}`}
async function uploadQueued(){if(queueBusy||!queue.length)return;queueBusy=true;uploading=true;const pending=queue;queue=[];updateQueue();
  let uploaded=0,skipped=0;const failed=[],remaining=[],processed=new Set();
  for(let index=0;index<pending.length;index++){const item=pending[index],id=window.HooklineUpload.songId(item.identity,item.file.size);
    if(byId[id]||processed.has(id)){skipped++;continue}
    $('upload-status').textContent=`Converting ${index+1}/${pending.length}: ${item.file.name}`;
    try{const result=await window.HooklineUpload.convertInBrowser(item.file);
      $('upload-status').textContent=`Uploading ${index+1}/${pending.length}: ${item.file.name}`;
      const signed=await api('upload-url/'+id,{method:'POST',body:JSON.stringify({album:item.album})});
      const response=await fetch(signed.url,{method:'PUT',mode:'cors',credentials:'omit',headers:{'content-type':'audio/mpeg'},body:result.audio});
      if(!response.ok)throw Error(`Storage upload failed (${response.status}): ${(await response.text()).slice(0,180)}`);
      await api('songs/'+id,{method:'PUT',body:JSON.stringify({name:item.file.name.replace(/\.[^.]+$/,'')||item.file.name,album:item.album,storage_path:signed.storage_path,peaks:result.peaks})});
      uploaded++;processed.add(id)
    }catch(error){failed.push(`${item.file.name}: ${error.message}`);remaining.push(item);
      if(error.message==='login'){remaining.push(...pending.slice(index+1));break}}
  }
  queue=remaining;uploading=false;queueBusy=false;let refreshError='';
  try{await loadLibrary()}catch(error){if(error.message!=='login')refreshError=error.message}
  updateQueue();
  $('upload-status').textContent=refreshError?`${uploaded} uploaded, ${skipped} already present; could not refresh library: ${refreshError}`:
    failed.length?`${uploaded} uploaded, ${skipped} already present, ${failed.length} failed; ${remaining.length} remain queued. ${failed[0]}`:`${uploaded} uploaded, ${skipped} already present.`}
$('upload-files').onchange=event=>enqueue([...event.target.files],false);
$('upload-folders').onchange=event=>enqueue([...event.target.files],true);
$('upload-start').onclick=uploadQueued;$('upload-clear').onclick=()=>{queue=[];updateQueue()};
addEventListener('online',flushPendingTagWrites);
loadLibrary().catch(error=>{if(error.message!=='login')message('Could not load library: '+error.message)});
})();
