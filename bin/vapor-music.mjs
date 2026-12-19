#!/usr/bin/env node
// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {readFile, writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {scoreURL} from '../track/source.mjs';
import {stemDestination, writeStems} from './stems.mjs';
import {agentText, parseInput} from './agent-input.mjs';

const help = `vapor-music: music as a URL

  vapor-music keep -                                          pin one score or .vmusic project and WAV in this Vapor session
  vapor-music project <file-id> --out take.vmusic               export a kept project to a new file
  vapor-music link <file-id>                                  print a web player URL for the selected score
  vapor-music demo [number|style [source|a|b|notes]]            list demos, print a score URL, or get production notes
  vapor-music produce --style trap [--seed 7]                 compose a new instrumental with the library mix
  vapor-music new [--style club] [--with jazz] [--seed 7]     write a new score, print its URL
    [--opening layered|together] [--contrast 0.7]             shape the intro and section dynamics (0 to 1)
    [--contour arch|rise|fall|wave|static|zigzag]             guide the lead melody
  vapor-music excerpt <url|-> --start 5 --end 8 [--part bell]  print a URL for bars 5 through 8
  vapor-music brief <url|-> --section 2 --part bell [--start 5 --end 8] [--lane s] [--also bass,drums.k | --sound] [--with-parts] --instruction "Lift the answer"   print an edit request as JSON
  vapor-music propose <url|-> --context request.json --response take.json   print the proposed score URL
  vapor-music set --help                                      plan and steer a DJ set
  vapor-music dj-context <url|-> [--at seconds]                 JSON context for a score at a playback position
  vapor-music new --context brief.json [--style club]          generate using the current key, tempo and meter
  vapor-music submit <url|-> --context brief.json [--id ID]    print a handoff URL for that listening session
  vapor-music submit <url|-> --session SESSION [--mix a.b]     target the session ID explicitly
  vapor-music check <url>                                     read a score: warnings, form, loudness and balance
  vapor-music inspect <url|-> [--offset N]                    JSON tokens, declarations, diagnostics and completions
  vapor-music render <url> [--out music.wav] [--rate 48000]  render a stereo WAV at 44100, 48000, or 96000 Hz
  vapor-music render <url> --stems <new-directory>           write the mix, float stems, and shared returns
  vapor-music media stems mix.wav --out parts                split a recording into aligned WAVs
  vapor-music media notes line.wav --out take [--bpm 96]      write MIDI, timed notes, and a score
  vapor-music media arrange bass/notes.json drums/notes.json --out band  combine parts on one clock
  vapor-music media doctor                                    check local analysis tools
  vapor-music pack <url|-> --take lead=line.wav [--chop bits=lead]   print a pinned local sample pack
    Add --samples pack.json to check or render with local WAVs.
    Add --voice-bank file.json to render with local syllables.
  vapor-music evolve <url> [--steps 1]                        append scenes, print the longer URL
  vapor-music midi <url> [--out music.mid]                    export a score as MIDI
  vapor-music list instruments|effects|idioms|styles|spaces|words   what the language offers

Use https://vapor.town/music/v19.… or the part from v19 on.
For a score on standard input, write - in place of its URL.
Choose an unused output path. The default names are music.wav and music.mid.
Count bars and sections from 1, including each repeat. The end bar is included.
(Earlier editions: vapor-music midi --seed 21 --bars 16 --out music.mid)`;

const site = 'https://vapor.town/music/';
async function saveExport(out, bytes) {
  try {
    await writeFile(out, bytes, {flag:'wx', mode:0o600});
  } catch (error) {
    if (error.code === 'EEXIST') throw new RangeError('That file already exists. Choose an unused path with --out.');
    throw new Error('Could not write the export' + (error.code ? ' (' + error.code + ')' : '') + '.');
  }
}
async function sourceArg(input) {
  if (!input) throw new RangeError('Give a score or - for standard input');
  if (input !== '-') return input;
  let source = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) source += chunk;
  return source;
}
const contextFile = async path => parseInput(await agentText(path, 'context'), 'context');
const voiceFile = async path => parseInput(await readFile(path, 'utf8'), 'voice bank');
async function run(command, rest) {
  const {values, positionals, tokens} = parseArgs({args: rest, tokens: true, allowPositionals: true, options: {
    style: {type: 'string'}, with: {type: 'string'}, seed: {type: 'string'}, out: {type: 'string'}, steps: {type: 'string', default: '1'},
    opening: {type: 'string'}, contrast: {type: 'string'}, contour: {type: 'string'},
    at: {type:'string'}, context: {type:'string'}, session: {type:'string'}, id: {type:'string'}, mix: {type:'string'},
    samples: {type: 'string'}, take: {type: 'string', multiple: true}, chop: {type: 'string', multiple: true},
    'voice-bank': {type: 'string'}, rate: {type: 'string'}, stems: {type: 'string'},
    start: {type: 'string'}, end: {type: 'string'}, section: {type: 'string'}, part: {type: 'string'},
    'with-parts': {type:'boolean'}, sound: {type:'boolean'}, also: {type:'string'}, lane: {type: 'string'}, instruction: {type: 'string'}, response: {type: 'string'},
    offset: {type: 'string'}, bars: {type: 'string', default: '16'}, help: {type: 'boolean', short: 'h'}}});
  const score = positionals[0];
  // A number an option must be, or the run stops: a mistyped option is never quietly replaced by a default.
  const whole = (name, fallback, low, high) => {
    if (values[name] === undefined) return fallback;
    const value = Number(values[name]);
    if (!Number.isSafeInteger(value) || value < low || value > high) throw new RangeError(`--${name} must be a whole number from ${low} to ${high}`);
    return value;
  };
  if (!command || command === 'help' || command === '--help' || command === '-h' || values.help) console.log(help);
  else if (command !== 'new' && [values.opening, values.contrast, values.contour].some(v => v !== undefined))
    throw new RangeError('Use --opening, --contrast, and --contour with new');
  else if (['propose','submit'].includes(command) && [score,values.context,values.response].filter(v => v === '-').length > 1)
    throw new RangeError('Use standard input for only one of the score, context, or response.');
  else if (values.samples !== undefined && command !== 'check' && command !== 'render')
    throw new RangeError('Use --samples with check or render');
  else if (command !== 'pack' && (values.take || values.chop))
    throw new RangeError('Use --take and --chop with pack');
  else if (['keep', 'project', 'link'].includes(command)) {
    const {keep, projectFile, selectedScore} = await import('./session-takes.mjs');
    if (positionals.length !== 1 || tokens.some(t => t.kind === 'option' && !(command === 'project' && t.name === 'out')))
      throw new RangeError('Provide one take and use --out only with project.');
    if (command === 'keep') {
      if (score !== '-') throw new RangeError('Pipe one score or project into vapor-music keep -');
      const parts = [];
      let size = 0;
      for await (const chunk of process.stdin) {
        size += chunk.length;
        if (size > 131072) throw new RangeError('Choose one project up to 128 KiB.');
        parts.push(chunk);
      }
      const text = new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(parts));
      console.log(JSON.stringify(await keep(text)));
    } else if (command === 'project') {
      if (!values.out?.endsWith('.vmusic')) throw new RangeError('Choose a new .vmusic file with --out');
      await writeFile(values.out, projectFile(score), {flag:'wx', mode:0o600});
      console.log('Wrote ' + values.out);
    } else console.log(scoreURL(selectedScore(score)));
  }
  else if (command === 'pack') {
    if (positionals.length !== 1 || tokens.some(t => t.kind === 'option' && !['take', 'chop'].includes(t.name)))
      throw new RangeError('Give pack one score, --take for each recording, and --chop for each slice part');
    const {makePack} = await import('./pack.mjs');
    const {documentPath} = await import('../track/source.mjs');
    const pack = await makePack(documentPath(await sourceArg(score)).score, values);
    console.log(JSON.stringify(pack, null, 2));
  } else if (command !== 'render' && (values.rate !== undefined || values.stems !== undefined))
    throw new RangeError('Use --rate and --stems with render');
  else if (['excerpt', 'brief', 'propose'].includes(command)) {
    const required = {excerpt: ['start', 'end'], brief: ['section', 'part', 'instruction'], propose: ['context', 'response']}[command];
    const allowed = command === 'excerpt' ? [...required, 'part'] :
      command === 'brief' ? [...required, 'start', 'end', 'lane', 'with-parts', 'also', 'sound'] : required;
    const options = tokens.filter(t => t.kind === 'option').map(t => t.name);
    if (positionals.length !== 1 || options.some(name => !allowed.includes(name) || (typeof values[name] === 'string' && !values[name].trim()))
        || options.length !== new Set(options).size || required.some(name => !options.includes(name)))
      throw new RangeError('Give ' + command + ' one score and ' + required.map(name => '--' + name).join(' '));
    const {documentPath} = await import('../track/source.mjs');
    const input = documentPath(await sourceArg(score)).score;
    const count = name => {
      if (!/^[1-9][0-9]*$/.test(values[name]) || !Number.isSafeInteger(Number(values[name])))
        throw new RangeError('--' + name + ' must be a whole number starting at 1');
      return Number(values[name]);
    };
    if (command === 'excerpt') {
      const {excerpt} = await import('../studio/core.mjs');
      console.log(scoreURL(excerpt(input, {start: count('start') - 1, end: count('end'), part: values.part})));
    } else if (command === 'brief') {
      const {createBrief, requestIssue} = await import('../studio/project.mjs');
      const scope = {section: count('section') - 1, part: values.part};
      if (values.start !== undefined || values.end !== undefined) {
        scope.start = count('start') - 1;
        scope.end = count('end');
      }
      if (values.lane) scope.lane = values.lane;
      const voices = values.also?.split(',').map(name => {
        const [part,lane,extra] = name.split('.');
        if (!part || lane === '' || extra !== undefined)
          throw new RangeError('Use --also with parts or drum lanes such as bass,drums.k');
        return {part, ...(lane && {lane})};
      });
      const request = await createBrief(input, scope, values.instruction, {withParts:values['with-parts'],voices,sound:values.sound});
      const text = JSON.stringify(request,null,2);
      const issue = requestIssue(request,text + '\n');
      if (issue) throw new RangeError(issue + (values.sound ? '' : ' Use --start and --end for a shorter range.'));
      console.log(text);
    } else {
      const {propose} = await import('../studio/project.mjs');
      const result = await propose(input, await contextFile(values.context), await agentText(values.response, 'response', 8));
      console.log(scoreURL(result.score));
    }
  } else if (['start', 'end', 'section', 'part', 'lane', 'instruction', 'response', 'with-parts', 'also', 'sound'].some(name => values[name] !== undefined))
    throw new RangeError('Use selection and proposal options with excerpt, brief, or propose');
  else if (command === 'demo') {
    const {listeningSet, highlightFor} = await import('../examples/listening.mjs');
    const [id, take = 'a'] = positionals;
    if (tokens.some(t => t.kind === 'option') || positionals.length > 2 || !['source', 'a', 'b', 'notes'].includes(take))
      throw new RangeError('Use demo [number|style [source|a|b|notes]]');
    const entry = ({title, style, family, cue, changes, published, source, part, section, request}, i) => ({
      number: i + 1, title, style, family, cue, changes, url: site + 's/' + published, source,
      proposal: {part, section: section + 1, request},
    });
    if (id === undefined) {
      console.log(JSON.stringify(listeningSet.map(entry), null, 2));
    } else {
      const i = /^0*[1-9][0-9]*$/.test(id) ? Number(id) - 1 : listeningSet.findIndex(s => s.source.style === id);
      const song = listeningSet[i];
      if (!song) throw new RangeError('Choose a style ID or a demo from 1 to ' + listeningSet.length);
      // The source is generated afresh. A is always the published score.
      if (take === 'notes') {
        const {performanceFor} = await import('../studio/core.mjs');
        const performance = performanceFor(song.a);
        const s = performance.sections[song.section];
        const {studies} = await import('../examples/studies.mjs');
        const passage = {name: s.name, seconds: s.start, start: s.startBar + 1, end: s.startBar + s.bars};
        const study = studies[song.source.style];
        console.log(JSON.stringify({...entry(song, i), highlight: highlightFor(song, performance),
          passage, production: song.production, study}, null, 2));
      } else if (take === 'source') {
        const {generate} = await import('../compose/index.mjs');
        console.log(scoreURL(generate({...song.source, instrumental: true})));
      } else if (take === 'b') {
        const {replaceClip} = await import('../studio/core.mjs');
        console.log(scoreURL(replaceClip(song.a, song)));
      } else console.log(scoreURL(song.a));
    }
  }
  else if (command === 'produce') {
    const {produce} = await import('../compose/production.mjs');
    const flags = tokens.filter(t => t.kind === 'option').map(t => t.name);
    if (!values.style || positionals.length || flags.some(f => !['style', 'seed'].includes(f))
        || flags.length !== new Set(flags).size || (values.seed !== undefined && !/^\d+$/.test(values.seed)))
      throw new RangeError('Use produce --style trap [--seed 7]');
    const seed = whole('seed', Math.floor(Math.random() * 1e9), 0, 4294967295);
    console.log(scoreURL(produce({style: values.style, seed})));
  }
  else if (command === 'new') {
    const {generate, surprise, styleNames} = await import('../compose/index.mjs');
    const {openings, contours} = await import('../compose/plan-schema.mjs');
    const seed = whole('seed', Math.floor(Math.random() * 1e9), 0, 4294967295);
    for (const name of ['style', 'with']) if (values[name] !== undefined && !styleNames.includes(values[name]))
      throw new RangeError(`--${name} must be one of: ${styleNames.join(' ')}`);
    if (values.with && !values.style) throw new RangeError('--with crosses a second style into --style; give both');
    const {opening, contour, contrast} = values;
    if (opening !== undefined && !openings.includes(opening)) throw new RangeError('Choose --opening layered or together');
    if (contour !== undefined && !contours.includes(contour)) throw new RangeError('Choose --contour from ' + contours.join(', '));
    if (contrast !== undefined && !/^(?:0|0?\.\d+|1(?:\.0+)?)$/.test(contrast))
      throw new RangeError('Use a number from 0 to 1 for --contrast');
    const expression = {opening, contour, contrast: contrast === undefined ? undefined : Number(contrast)};
    const options = {style: values.style, with: values.with, seed, ...expression};
    if (values.context) {
      const {generateForContext} = await import('../track/dj.mjs');
      console.log(scoreURL(generateForContext(await contextFile(values.context), options)));
    } else console.log(scoreURL(generate(values.style ? options : {...surprise(seed), ...expression})));
  } else if (command === 'inspect') {
    const source = await sourceArg(score);
    const {analyzeScore, completeScore} = await import('../track/language.mjs');
    const offset = whole('offset', undefined, 0, source.length);
    const analysis = analyzeScore(source);
    if (offset !== undefined) analysis.completion = completeScore(source, offset);
    console.log(JSON.stringify(analysis));
  } else if (command === 'dj-context') {
    const {djContext} = await import('../track/dj.mjs');
    const {documentPath} = await import('../track/source.mjs');
    const {check} = await import('../check.mjs');
    const compact = documentPath(await sourceArg(score)).score;
    const at = values.at === undefined ? 0 : Number(values.at);
    console.log(JSON.stringify(djContext(compact, check(compact).performance, at)));
  } else if (command === 'submit') {
    const {submissionURL} = await import('../track/dj.mjs');
    if (values.session !== undefined && values.context !== undefined) throw new RangeError('Choose either --context or --session');
    const brief = values.context === undefined ? null : await contextFile(values.context);
    if (brief && brief.version !== 1) throw new RangeError('Unknown DJ context version');
    const sessionId = values.session ?? brief?.sessionId;
    if (!sessionId) throw new RangeError('Use --context with a copied player brief, or --session with its session ID');
    console.log(submissionURL(await sourceArg(score), {sessionId, requestId: values.id, mix: values.mix}));
  } else if (command === 'list') {
    const what = positionals[0];
    if (what === 'instruments') { const {instruments} = await import('../track/catalog.mjs'); for (const i of instruments) console.log(i.family.padEnd(8), i.id.padEnd(12), i.name); }
    else if (what === 'effects') { const {insertOrder} = await import('../audio/fx.mjs'); for (const e of insertOrder) console.log(e.name.padEnd(7), e.args.padEnd(16), e.about); }
    else if (what === 'spaces') { const {spaces} = await import('../audio/fx.mjs'); for (const [name, s] of Object.entries(spaces)) console.log(name.padEnd(10), s.about); }
    else if (what === 'idioms') { const {kitIdioms, clipIdioms} = await import('../track/idioms.mjs'); console.log('drums:  ' + Object.keys(kitIdioms).join(' ')); console.log('parts:  ' + Object.keys(clipIdioms).join(' ')); }
    else if (what === 'styles') { const {styles} = await import('../compose/styles.mjs'); for (const [id, s] of Object.entries(styles)) console.log(id.padEnd(10), s.about); }
    else if (what === 'words') {
      const {emmaWords, createVoiceBank} = await import('../voice/bank.mjs');
      const bank = values['voice-bank'] ? createVoiceBank(await voiceFile(values['voice-bank'])) : null;
      console.log((bank?.words ?? emmaWords).join(' '));
    } else throw new RangeError('List instruments, effects, idioms, styles, spaces, or words');
  } else if (command === 'midi' && !score) {
    const {createScore, midiFile} = await import('../score.mjs');
    const seed = whole('seed', 21, 0, 4294967295), count = whole('bars', 16, 1, 4096);
    const composer = createScore({seed}), bars = [];
    while (bars.length < count) bars.push(...composer.nextPair());
    bars.length = count;
    const bytes = midiFile(bars), out = values.out ?? 'music.mid';
    await saveExport(out, bytes);
    console.log('Wrote ' + count + ' bars (' + bytes.length + ' bytes) to ' + out);
  } else {
    if (!score) throw new RangeError('Give a score URL');
    const {trackMidi} = await import('../track/index.mjs');
    const {check} = await import('../check.mjs');
    const {createVoiceBank} = await import('../voice/bank.mjs');
    const voiceBank = values['voice-bank'] ? createVoiceBank(await voiceFile(values['voice-bank'])) : undefined;
    const {documentPath} = await import('../track/source.mjs');
    const input = score === '-' ? documentPath(await sourceArg(score)).score : score;
    const samples = values.samples === undefined ? undefined :
      await (await import('../samples/index.mjs')).readSamplePack(values.samples);
    const {track, performance, warnings} = check(input, {voiceBank, samples});
    if (command === 'check' || command === 'render') {
      if (values.rate !== undefined && !['44100', '48000', '96000'].includes(values.rate))
        throw new RangeError('Choose --rate 44100, 48000, or 96000');
      const {renderAll, renderStems, report, encodeWav} = await import('../audio/index.mjs');
      const destination = values.stems === undefined ? null : await stemDestination(values.stems, values.out);
      const render = destination ? renderStems : renderAll;
      const mix = render(performance, {rate: Number(values.rate ?? 44100), voiceBank, samples}), r = report(mix.left, mix.right, mix.rate);
      for (const warning of warnings) console.log('warning: ' + warning);
      console.log(`${track.title || 'Untitled'}: ${performance.seconds.toFixed(1)} s, ${performance.events.length} notes, ${track.tempo} bpm`);
      console.log('form:  ' + performance.sections.map(s => `${s.name}(${s.bars})`).join(' '));
      console.log('parts: ' + performance.parts.filter(p => !p.hidden).map(p => `${p.id}=${p.inst}`).join(' '));
      console.log(`mix:   ${r.lufs} LUFS, peak ${r.peakDb} dB, width ${r.width} dB; ` + Object.entries(r.bands).map(([k, v]) => `${k} ${v}`).join(', '));
      if (destination) {
        await writeStems(mix, destination);
        const count = mix.stems.size;
        console.log(`Wrote ${destination.out} and ${count} ${count === 1 ? 'part' : 'parts'} plus shared returns in ${destination.directory}`);
      } else if (command === 'render') {
        const out = values.out ?? 'music.wav';
        await saveExport(out, encodeWav(mix.left, mix.right, mix.rate));
        console.log('Wrote ' + out);
      }
      if (warnings.length) process.exitCode = 2;
    } else if (command === 'evolve') {
      const {evolve} = await import('../compose/index.mjs');
      let text = input;
      for (let i = 0, steps = whole('steps', 1, 1, 200); i < steps; i++) { const step = evolve(text); text = step.text; console.error(step.scene + ': ' + step.about); }
      console.log(scoreURL(text));
    } else if (command === 'midi') {
      const out = values.out ?? 'music.mid', bytes = trackMidi(performance);
      await saveExport(out, bytes);
      console.log('Wrote ' + out + ' (' + bytes.length + ' bytes)');
    } else throw new RangeError('Unknown command: ' + command);
  }
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'media') {
    const {runMedia} = await import('./media.mjs');
    await runMedia(rest);
  } else if (command === 'set') {
    const {runSet} = await import('./set.mjs');
    await runSet(rest);
  } else await run(command, rest);
} catch (error) {
  console.error(error.message);
  if (command === 'media' || command === 'set') console.error('Run `vapor-music ' + command + ' --help` for usage.');
  else console.error('Run `vapor-music help` for usage.');
  process.exitCode ??= 1;
}
