// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Serve the package root and set VAPOR_MUSIC_URL. VAPOR_WEBKIT=1 checks
// rendering without a worker; VAPOR_AUDIO_DIR keeps matched, unnormalized WAVs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require(process.env.VAPOR_PLAYWRIGHT || 'playwright-core');

async function measure([fallback, record]) {
  if (fallback) window.Worker = undefined;
  const [{Score, createBar, instruments}, {createInstrument}] = await Promise.all(
    ['/score.mjs','/sound.mjs'].map(url => import(url)));
  const rate = 32000, start = .09, db = p => 10 * Math.log10(Math.max(1e-20,p));
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);
  function stats([left,right], windows) {
    let ll = 0, rr = 0, lr = 0, peak = 0, total = 0;
    for (const [from,to] of windows) for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) {
      const l = left[i], r = right[i];
      ll += l*l; rr += r*r; lr += l*r; total++;
      peak = Math.max(peak,Math.abs(l),Math.abs(r));
    }
    const mid = (ll + rr + 2*lr) / 4, side = (ll + rr - 2*lr) / 4;
    return {rmsDb:db((ll+rr)/(2*total)), peakDb:db(peak*peak), monoLossDb:db(2*mid/(ll+rr)),
      sideMidDb:db(side/mid), correlation:lr/Math.sqrt(ll*rr)};
  }
  function pitchPower([l,r], from, length, f) {
    const a = Math.round(from * rate), n = Math.round(length * rate);
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) {
      const mid = .5 * (l[a+i]+r[a+i]) * (.5-.5*Math.cos(2*Math.PI*i/n));
      const angle = 2*Math.PI*i*f/rate;
      x += mid*Math.cos(angle); y += mid*Math.sin(angle);
    }
    return (x*x+y*y)/(n*n);
  }
  function difference(a,b) {return a.map((ch,k) => ch.map((s,i) => s-b[k][i]));}
  function band(ch, hz, high) {
    const w=2*Math.PI*hz/rate, c=Math.cos(w), a=1+Math.sin(w)/Math.SQRT2;
    const edge=(high ? 1+c : 1-c)/(2*a), b1=(high ? -2 : 2)*edge;
    const a1=-2*c/a, a2=(2-a)/a;
    return ch.map(input=>{
      let x1=0,x2=0,y1=0,y2=0;
      return input.map(x=>{
        const y=edge*x+b1*x1+edge*x2-a1*y1-a2*y2;
        x2=x1;x1=x;y2=y1;y1=y;return y;
      });
    });
  }
  function pcm(ch,from,to) {
    if (!record) return;
    const first = Math.floor(from*rate), length = Math.floor(to*rate) - first;
    const bytes = new Uint8Array(length*4), view = new DataView(bytes.buffer);
    for (let i=0; i<length; i++) for (let k=0; k<2; k++)
      view.setInt16(4*i+2*k, Math.round(Math.max(-1,Math.min(1,ch[k][first+i]))*32767), true);
    let binary='';
    for (let i=0; i<bytes.length; i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(binary);
  }
  async function render(bars, muted) {
    const times = [start];
    for(const b of bars) times.push(times.at(-1)+b.beats*60/b.qpm);
    const ctx = new OfflineAudioContext(2,Math.ceil((times.at(-1)+.7)*rate),rate);
    const rig = createInstrument(ctx), make = ctx.createBufferSource.bind(ctx);
    let notes, index = 0, barIndex;
    const sources = [], buffers = new Map();
    ctx.createBufferSource = () => {
      const source = make(), connect = source.connect.bind(source), play = source.start.bind(source);
      let note, silent;
      source.connect = (destination,...etc) => {
        if (!note && notes && index < notes.length && source.buffer?.numberOfChannels === 1) {
          note = notes[index++];
          if (muted && (typeof muted === 'function' ? muted(note) : instruments[note.tone].id === muted)) {
            silent=ctx.createGain(); silent.gain.value=0; connect(silent);
          }
        }
        return silent ? silent.connect(destination,...etc) : connect(destination,...etc);
      };
      source.start = (when,...args) => {
        if (note && instruments[note.tone].id === 'contour-bass') {
          if (!buffers.has(source.buffer)) buffers.set(source.buffer,buffers.size);
          sources.push({bar:barIndex,pitch:note.pitch,at:note.at,when,offset:args[0] ?? 0,
            buffer:buffers.get(source.buffer),rate:source.playbackRate.value,loopEnd:source.loopEnd,loopStart:source.loopStart});
        }
        return play(when,...args);
      };
      return source;
    };
    try {
      for(let i=0;i<bars.length;i+=2) {
        await rig.prepare(bars.slice(i,i+2),20000);
        for(let j=i;j<Math.min(i+2,bars.length);j++) {
          notes=bars[j].notes.filter(n=>!n.droneRole);index=0;barIndex=j;
          rig.bar(bars[j],times[j]);
          if(index!==notes.length) throw Error('Unmatched source at measure '+bars[j].number);
          notes=null;
        }
      }
      const diagnostics=rig.diagnostics(), buffer=await ctx.startRendering();
      const retired=rig.diagnostics().polyChoruses;
      return {ch:[buffer.getChannelData(0),buffer.getChannelData(1)],times,sources,diagnostics,retired};
    } finally {rig.close();}
  }

  // Old and new instruments play exactly the same notes at the same gain,
  // through their actual master. The chord's native modulation is left on.
  const pairs = [['rubber-bass','contour-bass',3],['pwm-strings','chorus-poly',10],
    ['fm-keys','fm-bell-keys',7],['drum-kit','circuit-kit',6]];
  const colors = [], audio = {};
  for(const [old,current,voice] of pairs) {
    const plays = voice === 6 ? [[36,0,.2,76],[42,.5,.16,52],[38,1,.23,72],[46,1.5,.26,58],
      [39,2,.2,68],[45,2.5,.26,66],[47,3,.24,60],[51,3.5,.18,59]] :
      voice === 10 ? [[55,0,2.8,64],[62,0,2.8,64],[65,0,2.8,64]] :
      [[voice===3?40:67,0,1.6,62],[voice===3?40:67,2,1.6,86]];
    const sounds=[];
    for(const id of [old,current]) {
      const b=createBar({edition:18,qpm:96,notes:plays.map(([pitch,at,length,velocity]) =>
        ({voice,instrument:id,pitch,at,length,velocity,room:0,drive:0,taps:[]}))});
      const r=await render([b]), properties=stats(r.ch,[[start+.03,start+1.40]]);
      if(voice===3) {
        properties.fundamentalOverFifthDb=db(pitchPower(r.ch,start+.35,.28,hz(40))/pitchPower(r.ch,start+.35,.28,5*hz(40)));
        properties.velocityStepDb=stats(r.ch,[[start+1.25+.04,start+1.25+.24]]).rmsDb-
          stats(r.ch,[[start+.04,start+.24]]).rmsDb;
      }
      if(voice===7) {
        properties.bellDecayDb=db(pitchPower(r.ch,start+.035,.13,hz(67)*3.515)/pitchPower(r.ch,start+.66,.13,hz(67)*3.515));
        properties.velocityStepDb=stats(r.ch,[[start+1.25+.04,start+1.25+.24]]).rmsDb-
          stats(r.ch,[[start+.04,start+.24]]).rmsDb;
      }
      sounds.push({...properties,worker:r.diagnostics.workerZones,fallback:r.diagnostics.fallbackZones,
        chorusAtSubmit:r.diagnostics.polyChoruses,chorusAtRest:r.retired});
      if(record) (audio['compare-'+current]??=[]).push(pcm(r.ch,start,r.times[1]+.26));
    }
    colors.push({old,current,oldSound:sounds[0],newSound:sounds[1]});
  }
  const passages=[];
  for(const [seed,targetBar,ids] of [[4,1,['contour-bass','fm-bell-keys']],[10,1,['contour-bass','chorus-poly','circuit-kit']],
    [10,7,['circuit-kit']]]) {
    const score=Score.fromAddress({seed,edition:18,harmony:3,blend:3,density:3,atmosphere:1});
    const generated=Array.from({length:Math.ceil((targetBar+1)/2)},()=>score.pair()).flat();
    const bars=generated.slice(Math.max(0,targetBar-2),targetBar+1), index=bars.findIndex(b=>b.number===targetBar-1);
    const b=bars[index], full=await render(bars), from=full.times[index], to=full.times[index+1], stems=[];
    for(const id of ids) {
      const notes=b.notes.filter(n=>instruments[n.tone].id===id);
      if(!notes.length) throw Error('Missing '+id+' at seed '+seed+' measure '+targetBar);
      const backing=await render(bars,id), stem=difference(full.ch,backing.ch), windows=[];
      for(const n of notes) {
        const a=from+n.at*60/b.qpm, end=a+Math.min(n.length*60/b.qpm,.24), previous=windows.at(-1);
        if(previous && a<=previous[1]) previous[1]=Math.max(end,previous[1]); else windows.push([a,end]);
      }
      const p=stats(stem,windows),rest=stats(backing.ch,windows);
      const whole=[[from,to]];
      stems.push({id,attacks:notes.length,pitches:[...new Set(notes.map(n=>n.pitch))],...p,relativeDb:p.rmsDb-rest.rmsDb,
        wholeRelativeDb:stats(stem,whole).rmsDb-stats(backing.ch,whole).rmsDb});
    }
    const window=[[from,to]];
    passages.push({seed,bar:targetBar,writing:b.writing,master:stats(full.ch,window),
      lowSideMidDb:stats(band(full.ch,120,false),window).sideMidDb,
      highSideMidDb:stats(band(full.ch,1500,true),window).sideMidDb,stems});
    if(record) audio['seed-'+seed+'-bar-'+targetBar]=[pcm(full.ch,full.times[0],full.times.at(-1)+.3)];
  }
  // Compare the actual cold/tied waveform against one uninterrupted strike.
  // The first strike is below the velocity-layer boundary; the joined beat
  // crosses it. Inspect the native AudioBufferSource offsets as well as PCM.
  const shape=(at,length,velocity,extra={})=>({voice:3,instrument:'contour-bass',pitch:37,at,length,velocity,
    room:0,drive:0,taps:[],...extra});
  const bar=notes=>createBar({edition:18,qpm:120,meter:[2,4],notes});
  const joined=await render([bar([shape(1.5,.5,69)]),bar([shape(0,1.1,84,{bassTie:true})])]);
  const uninterrupted=await render([createBar({edition:18,qpm:120,meter:[4,4],notes:[shape(1.5,1.6,69)]})]);
  const cold=await render([bar([shape(0,1.1,84,{bassTie:true})])]);
  const windows=[[joined.times[1]+.11,joined.times[1]+.42]];
  function agreement(a,b,where) {
    let ab=0,aa=0,bb=0;
    for(const [l,r] of where) for(let i=Math.round(l*rate);i<Math.round(r*rate);i++) {
      ab+=a[i]*b[i];aa+=a[i]**2;bb+=b[i]**2;
    }
    return ab/Math.sqrt(aa*bb);
  }
  const ties={sources:joined.sources,cold:cold.sources[0],correlation:agreement(joined.ch[0],uninterrupted.ch[0],windows),
    incomingDynamicDb:stats(joined.ch,windows).rmsDb-stats(uninterrupted.ch,windows).rmsDb,
    coldAttack:stats(cold.ch,[[start+.012,start+.09]]).rmsDb};
  const score=Score.fromAddress({seed:4,edition:18,harmony:3,blend:3,density:3,atmosphere:1});
  const pair=score.pair(), performed=await render(pair), opened=await render([pair[1]]);
  const arrival=performed.sources.find(s=>s.bar===1 && s.at===0), pickup=performed.sources.filter(s=>s.bar===0).at(-1);
  ties.generated={pitch:arrival.pitch,offset:arrival.offset,previousPitch:pickup.pitch,
    previousBuffer:pickup.buffer,buffer:arrival.buffer,coldOffset:opened.sources[0].offset};
  const slow=createBar({edition:18,qpm:60,meter:[4,4],notes:[shape(0,4,69)]});
  const long=await render([slow,bar([shape(0,1.1,84,{bassTie:true})])]), continuation=long.sources[1];
  const expected=continuation.loopStart + (4*continuation.rate-continuation.loopStart)%
    (continuation.loopEnd-continuation.loopStart);
  ties.longLoopErrorFrames=(continuation.offset-expected)*rate;
  const dance=Score.fromAddress({seed:16,edition:18,harmony:3,blend:3,density:3,atmosphere:1});
  const entrance=Array.from({length:10},()=>dance.pair()).flat().slice(13,19);
  const bandMix=await render(entrance), noKick=await render(entrance,n=>n.voice===6 && n.pitch===36);
  const kicks=difference(bandMix.ch,noKick.ch);
  const drumHandover=entrance.slice(2).map((bar,index)=>{
    const time=bandMix.times[index+2], note=bar.notes.find(n=>n.voice===6 && n.pitch===36 && n.at===0);
    return {measure:bar.number+1,velocity:note.velocity,rmsDb:stats(kicks,[[time+.01,time+.13]]).rmsDb};
  });
  return {colors,passages,ties,drumHandover,audio};
}

function writeWave(file, clips) {
  const buffers=clips.map(clip=>Buffer.from(clip,'base64'));
  const pcm=Buffer.concat(buffers.flatMap((b,i)=>i?[Buffer.alloc(32000),b]:[b]));
  const h=Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(pcm.length+36,4); h.write('WAVEfmt ',8);
  h.writeUInt32LE(16,16); h.writeUInt16LE(1,20); h.writeUInt16LE(2,22); h.writeUInt32LE(32000,24);
  h.writeUInt32LE(128000,28); h.writeUInt16LE(4,32); h.writeUInt16LE(16,34); h.write('data',36); h.writeUInt32LE(pcm.length,40);
  fs.writeFileSync(file,Buffer.concat([h,pcm]));
}
(async()=>{
  const fallback=process.env.VAPOR_WEBKIT==='1', dir=process.env.VAPOR_AUDIO_DIR;
  const browser=fallback ? await webkit.launch() : await chromium.launch({
    executablePath:process.env.VAPOR_CHROMIUM||chromium.executablePath(),args:['--mute-audio']});
  try {
    const page=await browser.newPage();
    await page.route('**/retro-audition',r=>r.fulfill({contentType:'text/html',body:'<title>Retro stereo test</title>'}));
    await page.goto(new URL('retro-audition',process.env.VAPOR_MUSIC_URL).href);
    const run=await page.evaluate(measure,[fallback,!!dir&&!fallback]);
    if(dir) {
      fs.mkdirSync(dir,{recursive:true});
      for(const [id,clips] of Object.entries(run.audio)) writeWave(path.join(dir,id+'.wav'),clips);
    }
    delete run.audio;
    const metrics=JSON.stringify(run,null,2);
    if(dir) fs.writeFileSync(path.join(dir,(fallback?'webkit':'chromium')+'.json'),metrics+'\n');
    console.log(metrics);
    for(const {current,newSound:s} of run.colors) {
      assert.ok(fallback ? s.fallback>0 && s.worker===0 : s.worker>0);
      assert.ok(s.peakDb<0 && s.rmsDb>-50,current+' audible without clipping');
      if(current==='contour-bass') assert.ok(s.fundamentalOverFifthDb>16 && s.monoLossDb>-.03 && s.velocityStepDb>1);
      if(current==='chorus-poly') assert.ok(s.correlation<.995 && s.monoLossDb>-.85 && s.chorusAtSubmit===1 && s.chorusAtRest===0);
      if(current==='fm-bell-keys') assert.ok(s.bellDecayDb>12 && s.velocityStepDb>1);
    }
    for(const p of run.passages) for (const s of p.stems) {
      assert.ok(s.rmsDb>-60 && s.relativeDb<5 && s.relativeDb>-30,'normal mastered '+s.id);
      assert.ok(s.monoLossDb>-3,'stereo fold '+s.id);
    }
    const {sources,cold,correlation,incomingDynamicDb,coldAttack}=run.ties;
    assert.ok(sources[1].offset>.24 && sources[1].buffer===sources[0].buffer);
    assert.ok(cold.offset===0 && coldAttack>-50 && correlation>.985 && incomingDynamicDb>.5);
    const {generated,longLoopErrorFrames}=run.ties;
    assert.ok(generated.pitch===generated.previousPitch && generated.previousBuffer===generated.buffer);
    assert.ok(generated.offset>.2 && generated.coldOffset===0 && Math.abs(longLoopErrorFrames)<1);
    for(const p of run.passages) assert.ok(p.lowSideMidDb < -13 && p.highSideMidDb>p.lowSideMidDb+4,'centered low octave');
    const [pickup,first,second,full]=run.drumHandover;
    assert.ok(first.rmsDb-pickup.rmsDb<6.2 && Math.abs(full.rmsDb-second.rmsDb)<2.5 &&
      first.velocity<second.velocity && second.velocity<full.velocity,
      'the entering kick softens the original 7.9 dB jump and recovers the full strength on the third downbeat');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
