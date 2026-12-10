// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Serve the package root, then run this with VAPOR_MUSIC_URL and an installed
// Playwright browser. Set VAPOR_WEBKIT=1 to exercise the workerless renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require(process.env.VAPOR_PLAYWRIGHT || 'playwright-core');

(async () => {
  const fallback = process.env.VAPOR_WEBKIT === '1';
  const browser = fallback ? await webkit.launch() : await chromium.launch({
    executablePath: process.env.VAPOR_CHROMIUM || chromium.executablePath(), args:['--mute-audio']});
  try {
    const page = await browser.newPage();
    await page.route('**/expressive-audition', r => r.fulfill({contentType:'text/html',body:'<title>Audition</title>'}));
    await page.goto(new URL('expressive-audition',process.env.VAPOR_MUSIC_URL).href);
    const results = await page.evaluate(async ({fallback,record}) => {
      if (fallback) window.Worker = undefined;
      const [{Score,midiFile,createBar},{createInstrument},{timbres}] = await Promise.all(
        ['/score.mjs','/sound.mjs','/runtime/musicbox/forms.mjs'].map(m => import(m)));
      const rate = 32000, db = power => 10 * Math.log10(Math.max(power,1e-20));
      const hz = midi => 440 * 2 ** ((midi-69) / 12);
      function spectralPower(ch, at, seconds, frequency) {
        const start = Math.floor(at * rate), length = Math.floor(seconds * rate);
        let re = 0, im = 0;
        for (let k = 0; k < length; k++) {
          const mid = (ch[0][start+k]+ch[1][start+k])*.5;
          const taper = .5 - .5 * Math.cos(2*Math.PI*k/(length-1));
          const angle = 2*Math.PI*frequency*k/rate;
          re += mid*taper*Math.cos(angle); im += mid*taper*Math.sin(angle);
        }
        return (re*re+im*im)/(length*length);
      }
      function power(ch,windows) {
        let total=0, mid=0, peak=0, frames=0;
        for (const [from,to] of windows) for(let i=Math.floor(from*rate);i<Math.floor(to*rate);i++){
          const l=ch[0][i],r=ch[1][i];
          peak=Math.max(peak,Math.abs(l),Math.abs(r));
          total+=(l*l+r*r)/2; mid+=((l+r)/2)**2;frames++;
        }
        return {rms:total/frames,mid:mid/frames,peak};
      }
      function excerpt(ch, from, to) {
        const start=Math.floor(from*rate), length=Math.floor(to*rate)-start;
        const wave=new Uint8Array(44+4*length), view=new DataView(wave.buffer);
        for (const [offset,label] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
          wave.set(new TextEncoder().encode(label),offset);
        for(const [offset,v] of [[4,wave.length-8],[16,16],[24,rate],[28,rate*4],[40,length*4]]) view.setUint32(offset,v,true);
        for(const [offset,v] of [[20,1],[22,2],[32,4],[34,16]]) view.setUint16(offset,v,true);
        for(let i=0;i<length;i++) for(let k=0;k<2;k++)
          view.setInt16(44+4*i+2*k,Math.round(Math.max(-1, Math.min(1,ch[k][start+i]))*32767),true);
        let binary='';for(let i=0;i<wave.length;i+=8192) binary+=String.fromCharCode(...wave.subarray(i,i+8192));
        return btoa(binary);
      }
      async function render(bars,starts,muted) {
        const ctx=new OfflineAudioContext(2,Math.ceil((starts.at(-1)+.8)*rate),rate);
        const rig=createInstrument(ctx), create=ctx.createBufferSource.bind(ctx);
        let notes, index;
        // Mute after the source, keeping the same scheduled notes, detectors,
        // room, native beds, compressor and limiter as in the complete take.
        ctx.createBufferSource = () => {
          const src=create(),connect=src.connect.bind(src);
          let identified=false, gate;
          src.connect = (destination,...args) => {
            if (!identified && notes && index<notes.length && src.buffer?.numberOfChannels===1) {
              identified=true;
              if (timbres[notes[index++].tone]?.id===muted) {
                gate=ctx.createGain();gate.gain.value=0;connect(gate);
              }
            }
            return gate ? gate.connect(destination,...args) : connect(destination,...args);
          };
          return src;
        };
        try {
          for(let i=0;i<bars.length;i+=2) {
            await rig.prepare(bars.slice(i,i+2),20000);
            for(let j=i;j<Math.min(i+2,bars.length);j++) {
              notes=bars[j].notes.filter(n=>!n.droneRole);index=0;
              rig.bar(bars[j],starts[j]);
              if (index!==notes.length) throw Error('Note/source mismatch at '+bars[j].number);
              notes=null;
            }
          }
          const diagnostics=rig.diagnostics(), b=await ctx.startRendering();
          return {ch:[b.getChannelData(0),b.getChannelData(1)],diagnostics};
        } finally {rig.close();}
      }
      // Read the performed pitch from the actual dry waveform at two times.
      // Scanning the full interval also detects an engine that ignores detune.
      function dominantCents(ch,from,length,pitch,interval) {
        let bestPower=0,best=0;
        for(let cents=Math.min(interval,0)-80;cents<=Math.max(interval,0)+80;cents+=3) {
          const power=spectralPower(ch,from,length,hz(pitch+cents/100));
          if(power>bestPower){bestPower=power;best=cents;}
        }
        return best;
      }
      async function heardGlides(bar) {
        const notes=bar.notes.filter(n=>timbres[n.tone].id==='glide-synth' && n.bend);
        const measured=[];
        for(const n of notes) {
          const clean={...n,at:0,drive:0,room:0,taps:[],grain:undefined};
          const dry=createBar({edition:16,qpm:bar.qpm,meter:bar.meter,notes:[clean]});
          const starts=[.09,.09+dry.beats*60/bar.qpm];
          const {ch}=await render([dry],starts);
          const cents=n.bend[0][1],settled=n.bend.at(-1)[0]*n.length*60/bar.qpm;
          measured.push({pitch:n.pitch,cents,
            first:dominantCents(ch,starts[0]+.009,.027,n.pitch,cents),
            settled:dominantCents(ch,starts[0]+settled+.014,.082,n.pitch,cents)});
        }
        return measured;
      }
      async function longKeys() {
        const chord=[48,52,55,60].map((pitch,i)=>({voice:4,instrument:'electric-strum',
          at:0,length:128,pitch,velocity:60,course:i,fret:1,technique:'strum',strumDirection:'down'}));
        const ribbon={voice:1,instrument:'glide-synth',at:0,length:128,pitch:67,velocity:65,
          technique:'portamento',bend:[[0,-500],[.05,0]],room:0,drive:0,taps:[]};
        const slow=createBar({edition:16,qpm:4,meter:[32,1],notes:[...chord,ribbon]});
        const prep=createInstrument(new OfflineAudioContext(2,128,rate));
        let memory;
        try {await prep.prepare([slow],20000);memory=prep.diagnostics().cacheMiB;}
        finally {prep.close();}
        const held=createBar({edition:16,qpm:60,meter:[4,2],notes:[{...ribbon,length:6.5}]});
        const {ch}=await render([held],[.09,8.09]);
        const body=t=>db(power(ch,[[t,t+.25]]).rms);
        return {memory,early:body(1.15),late:body(5.9),release:body(7.25),
          pitch:dominantCents(ch,5.9,.12,67,-500)};
      }
      const result=[];
      for(const [seed,atmosphere,measure,ids] of [
        [4,1,2,['electric-strum']], [1,3,3,['acoustic-strum']], [3,3,25,['acoustic-strum','glide-synth','celestial-harp']],
        [3,1,22,['glide-synth']]
      ]) {
        const score=Score.fromAddress({seed,edition:16,harmony:3,blend:3,density:3,atmosphere});
        const all=Array.from({length:Math.ceil((measure+1)/2)},()=>score.pair()).flat();
        const bars=all.slice(measure-2,measure+1), b=bars[1], starts=[.09];
        for(const bar of bars)starts.push(starts.at(-1)+bar.beats*60/bar.qpm);
        const full=await render(bars,starts), win=[[starts[1],starts[2]]];
        const master=power(full.ch,win), stems=[];
        for(let id of ids) {
          if (id==='acoustic-strum' && !b.notes.some(n=>timbres[n.tone].id===id) &&
              b.notes.some(n=>timbres[n.tone].id==='electric-strum')) id='electric-strum';
          const notes=b.notes.filter(n=>timbres[n.tone].id===id);
          if (!notes.length) throw Error('Missing '+id+' at seed '+seed+' measure '+measure);
          const backing=await render(bars,starts,id);
          const stem=full.ch.map((ch,k)=>ch.map((sample,i)=>sample-backing.ch[k][i]));
          const windows=[], tones=[];
          for (const n of notes) {
            const sec=60/b.qpm, at=starts[1]+n.at*sec, end=at+Math.min(n.length*sec,.32);
            const last=windows.at(-1);
            if(last && at<=last[1]) last[1]=Math.max(last[1],end);else windows.push([at,end]);
            const settled=(n.bend?.at(-1)[0]??0)*n.length*sec;
            const steadyTime=at+Math.max(.035,settled+.012), len=Math.min(.085,at+n.length*sec-steadyTime);
            if(len>.035) tones.push(db(spectralPower(stem,steadyTime,len,hz(n.pitch))/
              Math.max(1e-20,spectralPower(backing.ch,steadyTime,len,hz(n.pitch)))));
          }
          const rms=power(stem,windows), others=power(backing.ch,windows);
          stems.push({id,notes:notes.map(n=>({pitch:n.pitch,direction:n.strumDirection,bend:n.bend?.[0]?.[1]})),
            rmsDb:db(rms.rms),relativeDb:db(rms.rms/others.rms),monoDb:db(rms.mid/rms.rms),
            fundamentalDb:tones.sort((a,b)=>a-b)[Math.floor(tones.length/2)]});
        }
        result.push({seed,atmosphere,measure,writing:b.writing,midiBytes:midiFile(bars).length,
          rmsDb:db(master.rms),peakDb:db(master.peak**2),stems,
          worker:full.diagnostics.workerZones,fallback:full.diagnostics.fallbackZones,
          glide:seed===3 && atmosphere===1 ? await heardGlides(b) : undefined,
          longKeys:seed===4 ? await longKeys() : undefined,
          file:record ? excerpt(full.ch,starts[0],starts.at(-1)+.42) : undefined});
      }
      return result;
    },{fallback,record:!!process.env.VAPOR_AUDIO_DIR&&!fallback});
    const dir=process.env.VAPOR_AUDIO_DIR;
    if(dir)fs.mkdirSync(dir,{recursive:true});
    for(const r of results){
      if(r.file){fs.writeFileSync(path.join(dir,'seed-'+r.seed+'-atm-'+r.atmosphere+'-bar-'+r.measure+'.wav'),Buffer.from(r.file,'base64'));delete r.file;}
    }
    if(dir)fs.writeFileSync(path.join(dir,(fallback?'webkit':'chromium')+'.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify(results,null,2));
    for(const r of results){
      assert.ok(fallback ? r.fallback>0 && r.worker===0 : r.worker>0);
      assert.ok(r.peakDb<0 && r.rmsDb>-48);
      if(r.longKeys){
        const {memory,early,late,release,pitch}=r.longKeys;
        assert.ok(memory<5.3,'bounded cache for a 32-minute four-string chord and synth');
        assert.ok(early>-45 && Math.abs(late-early)<2 && release<late-45,'sustain through its real key-off');
        assert.ok(Math.abs(pitch)<15,'long sustain loop stays in tune');
      }
      if (r.glide) for (const g of r.glide) {
        assert.ok(g.first/g.cents > .35 && g.first/g.cents < 1.15,'heard the departing pitch');
        assert.ok(Math.abs(g.settled)<=20,'heard the settled destination');
      }
      for (const s of r.stems){
        assert.ok(s.rmsDb>-54 && s.rmsDb<-14,'audible mastered '+s.id);
        assert.ok(s.relativeDb>-24 && s.relativeDb<3,'integrated '+s.id);
        assert.ok(s.fundamentalDb>-6 && s.monoDb>-5,'pitched centre '+s.id);
      }
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
