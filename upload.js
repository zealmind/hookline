(()=>{
  function songId(name,size){let a=0xDEADBEEF,b=0x41C6CE57;const text=name+'|'+size;
    for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761)>>>0;b=Math.imul(b^c,1597334677)>>>0}
    return's'+a.toString(36)+b.toString(36)}
  async function blobURL(url,type){const response=await fetch(url);if(!response.ok)throw Error('Could not download the audio converter');return URL.createObjectURL(new Blob([await response.arrayBuffer()],{type}))}
  let ffmpegPromise=null;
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
    })().catch(error=>{ffmpegPromise=null;throw error});return ffmpegPromise}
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
      const peaks=values.map(value=>Math.min(255,Math.floor(value*255/(top||1))).toString(16).padStart(2,'0')).join('');
      return{audio:new Uint8Array(audio),peaks}
    }finally{
      const entries=await engine.listDir('/');
      for(const name of [input,output,wave])if(entries.some(entry=>entry.name===name&&!entry.isDir))await engine.deleteFile(name)
    }}
  window.HooklineUpload={convertInBrowser,songId};
})();
