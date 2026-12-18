// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {startTerminal} = require('../pty.cjs');
const {
  link,
  lstat,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  unlink,
  writeFile,
} = require('node:fs/promises');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createAgentBridge} = require('../agent.cjs');
const {projectLimit, takeLimit, readText, saveText, saveName, scoreExtension, scoreExtensions} = require('../files.cjs');

async function fixture(t, options = {}, script = 'printf "%s\\n" "$@" > argv') {
  const temp = await mkdtemp(join(tmpdir(), "music '($var) "));
  const vapor = join(temp, 'mock vapor');
  await writeFile(vapor, '#!/bin/sh\nset -eu\n' + script + '\n', {mode: 0o700});
  const state = {temp};
  const bridge = createAgentBridge({
    temp,
    confirm: () => true,
    find: (name) => (name === 'vapor' ? vapor : undefined),
    start: (file, args, work, helper) => {
      state.work = work;
      return startTerminal(file, args, work, helper);
    },
    ...options,
  });
  t.after(async () => {
    await bridge.close();
    await rm(temp, {recursive: true, force: true});
  });
  return Object.assign(state, bridge);
}

const flags = ['--no-auto-approve', '--no-auto-continue', '--no-auto-followup', '--approvals', 'off'];

async function output(bridge, id, until) {
  let data = '';
  for (let i = 0; i < 1000; i++) {
    const frame = await bridge.readOutput(id);
    data += frame.data;
    if (until ? until.test(data) : frame.exited) return {data, code: frame.code};
    assert.ok(!frame.exited, 'Exited before expected output');
  }
  assert.fail('Exceeded the terminal frame limit');
}

const request = JSON.stringify({instruction: 'Quiet bass', example: {version: 1}});

test('the file picker accepts scores exported by media notes and arrange', () => {
  assert.deepEqual(scoreExtensions, ['v19', 'vmusic', 'txt']);
});

test('the save dialog starts at the name the editor gives a download, or at the fixed one', async () => {
  const {fileName} = await import('../../studio/labels.mjs');
  assert.equal(saveName('Blue Atlas B.v19', 'v19'), 'Blue Atlas B.v19');
  assert.equal(saveName('Blue Atlas.vmusic', 'vmusic'), 'Blue Atlas.vmusic');
  // Every name the editor can make passes unchanged.
  for (const title of ['Blue Atlas', '', '../..\\etc/passwd', 'a\u0000b:c*d', '...hidden', 'CON', 'é'.repeat(400), 'Nocturne № 2 夜'])
    for (const ext of ['v19', 'vmusic']) {
      const name = fileName(title, 'B', ext);
      assert.equal(saveName(name, ext), name, name);
    }
  // Anything else falls back, so the editor cannot aim the dialog at a
  // folder, another kind of file, or a device name.
  for (const name of [undefined, null, 7, {}, '', '.v19', 'song', 'song.wav', 'song.vmusic', '../song.v19', '/tmp/song.v19',
    'a\\b.v19', 'C:song.v19', 'a\u0000.v19', 'a\nb.v19', 'a\u007f.v19', 'a?.v19', 'a*.v19', 'a|b.v19', 'a<b>.v19', 'a"b.v19', ' song.v19', '.hidden.v19',
    'song .v19', 'song..v19', 'CON.v19', 'nul.v19', 'com1.v19', 'LPT9.txt.v19', 'x'.repeat(200) + '.v19', 'é'.repeat(100) + '.v19'])
    assert.equal(saveName(name, 'v19'), 'Vapor Music.v19', String(name));
  assert.equal(saveName('song.v19', 'vmusic'), 'Vapor Music.vmusic');
});

test('the save dialog refuses hidden characters and every device name', async () => {
  const {fileName} = await import('../../studio/labels.mjs');
  const hidden = ['\u0080', '\u0085', '\u009f', '\u200b', '\u200d', '\u200e', '\u200f', '\u202a', '\u202e', '\u2066', '\u2069',
    '\u2060', '\ufeff', '\u061c', '\u00ad', '\ud800', '\udfff', '\u2028', '\u2029'];
  for (const mark of hidden)
    for (const name of ['a' + mark + 'b.v19', mark + 'a.v19', 'a' + mark + '.v19'])
      assert.equal(saveName(name, 'v19'), 'Vapor Music.v19', 'U+' + mark.charCodeAt(0).toString(16));
  for (const device of ['COM0', 'lpt0', 'CONIN$', 'conout$', 'Com0.txt', 'CONOUT$.a', 'COM¹', 'CLOCK$'])
    assert.equal(saveName(device + '.v19', 'v19'), 'Vapor Music.v19', device);
  assert.equal(saveName('Nocturne № 2 夜 😀.v19', 'v19'), 'Nocturne № 2 夜 😀.v19');
  // The editor drops the same characters, so its names pass unchanged.
  assert.equal(fileName('a\u202eb\u200bc\u0085d\ud800e', '', 'v19'), 'abc de.v19');
  for (const device of ['COM0', 'lpt0', 'CONIN$', 'conout$', 'conin$.txt', 'CLOCK$'])
    assert.equal(fileName(device, '', 'v19'), 'Music.v19', device);
  // A fixed sequence of titles drawn from the characters that cause trouble.
  const pool = [...hidden, '\u0000', '\u001f', '\u007f', '/', '\\', ':', '*', '?', '"', '<', '>', '|', '.', ' ', '$', 'é', '夜', '😀',
    'a', 'B', '0', '1', '¹', 'con', 'COM', 'lpt', 'nul', 'CONIN', 'aux', 'prn'];
  let seed = 7;
  const next = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 4000; i++) {
    const title = Array.from({length: next(i % 40 ? 9 : 90)}, () => pool[next(pool.length)]).join('');
    for (const [take, ext] of [['', 'v19'], ['B1', 'vmusic']]) {
      const name = fileName(title, take, ext);
      assert.equal(saveName(name, ext), name, JSON.stringify(title));
    }
  }
});

test('open and save the chosen file with bounds and atomic replacement', async (t) => {
  const {temp} = await fixture(t);
  const path = join(temp, 'song.vmusic');
  assert.equal(scoreExtension('v19.A'), 'v19');
  assert.equal(scoreExtension(' { "score": "v19.A" }'), 'vmusic');
  await saveText(path, 'A'.repeat(projectLimit));
  assert.equal((await readText(path, projectLimit)).length, projectLimit);
  await assert.rejects(saveText(path, 'é'.repeat(projectLimit)));
  assert.equal((await readText(path, projectLimit)).length, projectLimit);
  await saveText(path, 'v19.B');
  assert.equal(await readText(path, projectLimit), 'v19.B');
  assert.equal((await lstat(path)).mode & 0o077, 0);
  await writeFile(path, Buffer.from([0xff]));
  await assert.rejects(readText(path, projectLimit));
  await assert.rejects(readText(temp, projectLimit));
});

test('a score request travels as data through the terminal and back to the studio', async (t) => {
  const {createBrief, propose} = await import('../../studio/project.mjs');
  const {clipFor} = await import('../../studio/core.mjs');
  const {demos} = await import('../../studio/demos.mjs');
  const {a, b, part, section} = demos[0];
  const target = {section, part};
  const brief = await createBrief(a, target, 'Change rhythm $(echo injected) "quotes"\nnext');
  const bridge = await fixture(t);
  const {id, ok} = await bridge.launch('codex', JSON.stringify(brief));
  assert.equal(ok, true);
  assert.equal((await output(bridge, id)).code, 0);
  const path = (name) => join(bridge.work, name);
  assert.equal((await lstat(bridge.work)).mode & 0o077, 0);
  assert.deepEqual(JSON.parse(await readFile(path('request.json'))), brief);
  assert.match(await readFile(path('AGENTS.md'), 'utf8'), /take\.json/);
  const argv = (await readFile(path('argv'), 'utf8')).trimEnd().split('\n');
  assert.deepEqual(argv.slice(0, -1), ['codex', ...flags]);
  assert.doesNotMatch(argv.at(-1), /injected/);
  await unlink(path('argv'));
  assert.equal(await bridge.readTake(id), null);
  assert.equal((await bridge.launch('codex', request)).ok, false);
  await writeFile(
    path('take.json'),
    JSON.stringify({...brief.example, clip: clipFor(b, target), model: 'demo'}),
  );
  assert.equal(await bridge.readTake('../take.json'), null);
  const result = await propose(a, brief, await bridge.readTake(id));
  assert.equal(result.credit.model, 'demo');
  assert.equal(clipFor(result.score, target), clipFor(b, target));
  await bridge.cancel(id);
  assert.equal(await bridge.readTake(id), null);
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
});

test('the other providers get fixed interactive arguments and manual approvals', async (t) => {
  const bridge = await fixture(t);
  for (const provider of ['agy', 'claude']) {
    const {ok, id} = await bridge.launch(provider, request);
    assert.equal(ok, true);
    assert.equal((await output(bridge, id)).code, 0);
    const argv = await readFile(join(bridge.work, 'argv'), 'utf8');
    assert.deepEqual(argv.split('\n').slice(0, flags.length + 1), [provider, ...flags]);
    assert.ok(
      argv.includes(provider === 'agy' ? '--prompt-interactive=Read' : '--permission-mode\ndefault\nRead'),
    );
    await bridge.cancel(id);
  }
});

test('reject invalid requests, cancellations, missing Vapor, and failed terminal starts', async (t) => {
  let starts = 0;
  const bridge = await fixture(t, {confirm: () => false, start: () => starts++});
  for (const [provider, brief] of [
    ['__proto__', request],
    ['codex; echo', request],
    ['codex', '{}'],
    ['codex', 'x'.repeat(projectLimit + 1)],
    ['claude', request],
  ])
    assert.equal((await bridge.launch(provider, brief)).ok, false);
  assert.equal(starts, 0);
  const missing = await fixture(t, {find: () => undefined});
  assert.deepEqual(missing.availability(), {vapor: false});
  assert.equal((await missing.launch('codex', request)).ok, false);
  const noHelper = await fixture(t, {helper: join(bridge.temp, 'missing')});
  assert.equal((await noHelper.launch('codex', request)).ok, false);
  assert.deepEqual(await readdir(noHelper.temp), ['mock vapor']);
  const failed = await fixture(t, {
    start: () => {
      throw new Error('aborted');
    },
  });
  assert.equal((await failed.launch('codex', request)).ok, false);
  assert.deepEqual(await readdir(failed.temp), ['mock vapor']);
});

test('reject unsafe takes and leave unrelated files alone when the window closes', async (t) => {
  const bridge = await fixture(t);
  const {id} = await bridge.launch('codex', request);
  const path = join(bridge.work, 'take.json');
  const outside = join(bridge.temp, 'other');
  await writeFile(outside, 'unrelated');
  await symlink(outside, path);
  await assert.rejects(bridge.readTake(id));
  await unlink(path);
  await link(outside, path);
  await assert.rejects(bridge.readTake(id));
  await unlink(path);
  await writeFile(path, Buffer.from([0xff]));
  await assert.rejects(bridge.readTake(id));
  await writeFile(path, 'é'.repeat(takeLimit));
  await assert.rejects(bridge.readTake(id));
  await writeFile(path, 'x'.repeat(takeLimit));
  assert.equal((await bridge.readTake(id)).length, takeLimit);
  await symlink(outside, join(bridge.work, 'extra'));
  await bridge.close();
  assert.equal(await bridge.readTake(id), null);
  assert.equal(await readFile(outside, 'utf8'), 'unrelated');
  assert.equal((await lstat(join(bridge.work, 'extra'))).isSymbolicLink(), true);
  assert.equal((await bridge.launch('codex', request)).ok, false);
});

test('a replaced job folder cannot redirect file reads or cleanup', async (t) => {
  const bridge = await fixture(t);
  const {id} = await bridge.launch('codex', request);
  await rename(bridge.work, bridge.work + '-moved');
  await symlink(bridge.temp, bridge.work);
  const other = join(bridge.temp, 'take.json');
  await writeFile(other, 'unrelated');
  await assert.rejects(bridge.readTake(id));
  await bridge.cancel(id);
  assert.equal(await readFile(other, 'utf8'), 'unrelated');
});

test('quitting while a terminal starts retires the request', async (t) => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bridge = await fixture(t, {
    start() {
      started.resolve();
      return release.promise;
    },
  });
  const pending = bridge.launch('codex', request);
  await started.promise;
  const closing = bridge.close();
  release.resolve();
  await closing;
  assert.equal((await pending).ok, false);
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
});

test(
  'a session can resize, answer a prompt, and revise a take without restarting',
  {timeout: 10000},
  async (t) => {
    const bridge = await fixture(
      t,
      {},
      `
    test -t 0 && test -t 1 && test -t 2 || exit 9
    stty -echo
    printf 'Permission?'
    IFS= read -r answer
    printf 'Received <%s>\\n' "$answer"
    stty size
    printf 'first' > take.tmp
    mv take.tmp take.json
    echo 'Ready'
    IFS= read -r answer
    printf '%s' "$answer" > take.tmp
    mv take.tmp take.json
    printf 'Revised'
    exit 7
  `,
    );
    assert.deepEqual(bridge.availability(), {vapor: true});
    const {id} = await bridge.launch('codex', request);
    assert.equal((await output(bridge, id, /Permission\?/)).data, 'Permission?');
    assert.equal(bridge.input('other', 'y'), false);
    assert.equal(bridge.input(id, {}), false);
    assert.equal(bridge.input(id, 'é'.repeat(65536)), false);
    assert.equal(bridge.resize(id, 0, 40), false);
    assert.equal(bridge.resize(id, 90, Infinity), false);
    assert.equal(bridge.resize('other', 120, 37), false);
    assert.equal(bridge.resize(id, 120, 37), true);
    assert.equal(bridge.input(id, 'yes 🎛\r'), true);
    assert.match((await output(bridge, id, /Ready\r?\n/)).data, /Received <yes 🎛>\r?\n37 120/);
    assert.equal(await bridge.readTake(id), 'first');
    assert.equal(bridge.input(id, 'second\r'), true);
    assert.deepEqual(await output(bridge, id), {data: 'Revised', code: 7});
    assert.equal(await bridge.readTake(id), 'second');
    assert.equal(bridge.input(id, 'y'), false);
    await bridge.cancel(id);
    assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
  },
);

test('terminal output drains in order with backpressure before exit', {timeout: 10000}, async (t) => {
  const bridge = await fixture(
    t,
    {},
    `
    dd if=/dev/zero bs=32768 count=16 2>/dev/null | tr '\\000' z
    printf 'fin'
  `,
  );
  const {id} = await bridge.launch('claude', request);
  assert.deepEqual(await output(bridge, id), {data: 'z'.repeat(524288) + 'fin', code: 0});
});

test(
  'cancel and reload close the PTY and invalidate pending reads and stale input',
  {timeout: 10000},
  async (t) => {
    const bridge = await fixture(
      t,
      {},
      `
    echo "pid=$$"
    read -r input
  `,
    );
    for (const action of ['reset', 'cancel']) {
      const {id} = await bridge.launch('agy', request);
      const {data} = await output(bridge, id, /pid=\d+\r?\n/);
      const pid = Number(data.split('=')[1].trim());
      process.kill(pid, 0);
      const read = bridge.readOutput(id);
      await bridge[action](id);
      assert.throws(() => process.kill(pid, 0), {code: 'ESRCH'});
      assert.equal((await read).exited, true);
      assert.equal((await bridge.readOutput(id)).exited, true);
      assert.equal(bridge.input(id, 'yes'), false);
      assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
    }
  },
);

test('reload while confirmation is open retires the old launch', async (t) => {
  const prompt = Promise.withResolvers();
  const bridge = await fixture(t, {confirm: () => prompt.promise});
  const launch = bridge.launch('codex', request);
  const reload = bridge.reset();
  prompt.resolve(true);
  assert.equal((await launch).ok, false);
  await reload;
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
  const {ok, id} = await bridge.launch('claude', request);
  assert.equal(ok, true);
  await bridge.cancel(id);
});

test(
  'Ctrl-C reaches the foreground program and stays distinct from closing a session',
  {timeout: 10000},
  async (t) => {
    const bridge = await fixture(
      t,
      {},
      `
    trap "exit 23" INT
    echo Ready
    read -r answer
  `,
    );
    const {id} = await bridge.launch('codex', request);
    await output(bridge, id, /Ready\r?\n/);
    assert.equal(bridge.input(id, '\x03'), true);
    assert.equal((await output(bridge, id)).code, 23);
  },
);

test('cancel reaps a session even if the editor stops reading output', {timeout: 10000}, async (t) => {
  const bridge = await fixture(
    t,
    {},
    `
    echo "pid=$$"
    exec yes X
  `,
  );
  const {id} = await bridge.launch('codex', request);
  const {data} = await output(bridge, id, /pid=\d+\r?\nX/);
  const pid = Number(data.match(/pid=(\d+)/)[1]);
  await bridge.cancel(id);
  assert.throws(() => process.kill(pid, 0), {code: 'ESRCH'});
  assert.deepEqual(await readdir(bridge.temp), ['mock vapor']);
});

test('a DJ can follow the live queue without reading a private project or replacing another session', async t => {
  const {makeBrief,librarySlot}=await import('../../compose/set.mjs');
  const deck=librarySlot('club');
  const brief=makeBrief({...deck,setId:'night-1'},'More funk, then cool it down.',[librarySlot('dub','manual')],
    {arc:'lift',skipped:['trap']});
  const bridge=await fixture(t);
  const session=await bridge.launch('codex',JSON.stringify(brief));
  assert.equal(session.ok,true);
  await output(bridge,session.id);
  const path=file=>join(bridge.work,file);
  const instructions=await readFile(path('AGENTS.md'),'utf8');
  assert.match(instructions,/deck\.json/);
  assert.match(instructions,/32 KiB/);
  const {setLimit}=await import('../../compose/set.mjs');
  assert.equal(setLimit,require('../files.cjs').setLimit);
  assert.equal(setLimit,32*1024);
  assert.equal(takeLimit,8*1024);
  await writeFile(path('take.json'),'x'.repeat(setLimit));
  assert.equal((await bridge.readTake(session.id)).length,setLimit);
  await writeFile(path('take.json'),'é'.repeat(setLimit/2)+'x');
  await assert.rejects(bridge.readTake(session.id),/32 KiB/);
  assert.doesNotMatch(await readFile(path('argv'),'utf8'),/funk|night-1/);
  assert.deepEqual(JSON.parse(await readFile(path('deck.json'),'utf8')),{
    setId:'night-1', playing:'club', arc:'lift', revision:0, queue:['dub'], pinned:['dub'], skipped:['trap']
  });
  const info={playing:'club',arc:'keep',revision:2,queue:['gospel','funk'],pinned:['gospel'],skipped:['metal']};
  assert.equal(await bridge.deck(session.id,{...info,score:'v19.Hidden',title:'Private'}),true);
  assert.deepEqual(JSON.parse(await readFile(path('deck.json'),'utf8')),{setId:'night-1',...info});
  const clock={state:'playing',track:2,bar:6,bars:32,key:'D.dor',tempo:110,meter:[7,8],
    transition:{mix:'echo',outBar:31,inBar:5}};
  const groove={kick:4,snare:2,percussion:8,bass:3,chords:1,melody:2,offbeat:38,held:54};
  const mark={track:1,bar:23,style:null,preference:'more',groove};
  const withTime={...info,clock:{...clock,score:'secret',transition:{...clock.transition,title:'Private'}},
    feedback:[{...mark,project:'Hidden',title:'Also hidden',groove:{...groove,score:'secret'}}]};
  assert.equal(await bridge.deck(session.id,withTime),true);
  const snapshot = {setId:'night-1',...info,clock,feedback:[mark]};
  assert.deepEqual(JSON.parse(await readFile(path('deck.json'),'utf8')),snapshot);
  for (const change of [{bar:0},{bar:33},{track:-1},{key:'private words'},{tempo:NaN},{meter:[7,9]},
      {state:'not playing'},{transition:{mix:'echo',outBar:2,inBar:0}}])
    assert.equal(await bridge.deck(session.id,{...info,clock:{...clock,...change}}),false);
  for (const feedback of [null, [null], Array(9).fill(mark), [{...mark,bar:1.5}],
    [{...mark,preference:'next'}], [{...mark,style:'invalid/style'}],
    [{...mark,groove:{...groove,held:101}}], [{...mark,groove:{...groove,kick:0.5}}], [{...mark,groove:null}]])
    assert.equal(await bridge.deck(session.id,{...info,feedback}),false);
  assert.deepEqual(JSON.parse(await readFile(path('deck.json'),'utf8')),snapshot);
  assert.equal(await bridge.deck(session.id,{...info,playing:'wrong style'}),false);
  assert.equal(await bridge.deck(session.id,{...info,revision:1}),false);
  assert.equal(await bridge.deck('unrelated',info),false);
  await unlink(path('argv'));
  await bridge.cancel(session.id);
  assert.equal(await bridge.deck(session.id,info),false);
  assert.deepEqual(await readdir(bridge.temp),['mock vapor']);
  const other=await bridge.launch('codex',request);
  assert.equal(await bridge.deck(other.id,info),false);
});

test('only style IDs published in this DJ session can enter its rotation', async t => {
  const {makeBrief,librarySlot} = await import('../../compose/set.mjs');
  const brief = makeBrief({...librarySlot('club'),setId:'rotation'},'Find a related groove.',[]);
  const bridge = await fixture(t);
  const deck = () => readFile(join(bridge.work,'deck.json'),'utf8').then(JSON.parse);
  const start = async () => {
    const {id} = await bridge.launch('codex',JSON.stringify(brief));
    await output(bridge,id);
    assert.equal((await deck()).recent,undefined);
    return id;
  };
  const id = await start();
  const send = (playing,revision) => bridge.deck(id,{playing,revision,queue:[],pinned:[],skipped:[],
    recent:['unshared'],score:'v19.Private',title:'Unreleased'});
  assert.ok(await send('club',1));
  assert.equal((await deck()).recent,undefined);
  assert.ok(await send('garage',2));
  assert.deepEqual((await deck()).recent,['club']);
  assert.equal(await send('techno',1),false);
  assert.ok(await send(null,3));
  assert.ok(await send(null,4));
  assert.ok(await send('dub',5));
  assert.deepEqual((await deck()).recent,['club','garage']);
  const ids = ['jazz','ambient','bossa','funk','blues','baroque','gospel','folk','afro'];
  for (const [i,style] of ids.entries()) assert.ok(await send(style,6+i));
  assert.deepEqual((await deck()).recent,ids.slice(0,-1));
  assert.ok(await send('jazz',20));
  assert.deepEqual((await deck()).recent,ids.slice(1));
  assert.doesNotMatch(JSON.stringify(await deck()),/unshared|Private|Unreleased/);
  await bridge.cancel(id);
  await bridge.cancel(await start());
});

test('move one live session to the next reviewed clip without typing or replacing the first request', async t => {
  const {createBrief} = await import('../../studio/project.mjs');
  const a = 'v19.Sol/p:epiano/b:sub/A=chords:C,G;p:C4,G4;b:G2,D2';
  const initial = await createBrief(a,{section:0,part:'p',start:0,end:1},'Cut a note');
  const next = await createBrief(a,{section:0,part:'b',start:1,end:2},'Answer $(touch nope)\nnext',{withParts:true});
  const typed = [];
  const bridge = await fixture(t,{start(_,args,folder) {
    bridge.work = folder;
    return {stop(){}, input(s){ typed.push(s); }};
  }});
  const {id} = await bridge.launch('codex',JSON.stringify(initial));
  assert.ok(id);
  const save = (brief, session=id) => bridge.selection(session, JSON.stringify(brief));
  const read = name => readFile(join(bridge.work,name),'utf8');
  assert.equal(await save(next,'../request.json'),false);
  assert.equal(await save({...next, score:a}),false);
  assert.equal(await save({...next,kind:'dj-set'}),false);
  assert.equal(await save({...next,example:{...next.example,request:'../../take.tmp'}}),false);
  assert.equal(await save({...next,instruction:'é'.repeat(projectLimit)}),false);
  assert.equal(await bridge.selection(id,'{'),false);
  assert.equal(await save(next),'request-2.json');
  assert.deepEqual(JSON.parse(await read('request.json')),initial);
  assert.deepEqual(JSON.parse(await read('request-2.json')),next);
  assert.equal((await lstat(join(bridge.work,'request-2.json'))).mode & 0o077,0);
  assert.deepEqual(typed,[]);
  assert.equal(await save(next),false,'the same request cannot take two slots');
  const third = await createBrief(a,{section:0,part:'p',start:0,end:2},'Two bars');
  assert.deepEqual(await Promise.all([save(third), save(third)]),['request-3.json',false]);
  assert.deepEqual(JSON.parse(await read('request-3.json')),third);
  const band = await createBrief(a,{section:0,part:'p',start:0,end:2},'Answer together',{voices:[{part:'b'}]});
  const change = fields => save({...band,example:{...band.example,...fields}});
  assert.equal(await change({voices:[]}),false);
  assert.equal(await change({voices:[{...band.example.voices[0],score:a}]}),false);
  assert.equal(await change({voices:[{...band.example.voices[0],part:'p'}]}),false);
  assert.equal(await change({version:2}),false);
  assert.equal(await save(band),'request-4.json');
  assert.deepEqual(JSON.parse(await read('request-4.json')),band);
  const sound = await createBrief(a,{section:0,part:'p'},'Raise the room send',{sound:true});
  assert.equal(await save({...sound,example:{...sound.example,voices:[]}}),false);
  assert.equal(await save({...sound,controls:[{word:'rev',score:a}]}),false);
  assert.equal(await save({...sound,example:{...sound.example,sound:{pan:42}}}),false);
  assert.equal(await save(sound),'request-5.json');
  assert.deepEqual(JSON.parse(await read('request-5.json')),sound);
  assert.deepEqual(typed,[]);
  await bridge.cancel(id);
  assert.equal(await save(next),false);
  assert.deepEqual(await readdir(bridge.temp),['mock vapor']);
});

test('a selection cannot replace another file or follow a switched session directory', async t => {
  const {createBrief} = await import('../../studio/project.mjs');
  const next = await createBrief('v19/p:piano/A=chords:C;p:E4',{section:0,part:'p',start:0,end:1},'Hold longer');
  const bridge = await fixture(t);
  const {id} = await bridge.launch('codex',request);
  await output(bridge,id);
  const victim = join(bridge.temp,'saved');
  await writeFile(victim,'untouched');
  const collision = join(bridge.work,'request-2.json');
  await symlink(victim,collision);
  assert.equal(await bridge.selection(id,JSON.stringify(next)),false);
  assert.equal(await readFile(collision,'utf8'),'untouched');
  const original = bridge.work+'-original';
  await rename(bridge.work,original);
  await symlink(original,bridge.work);
  assert.equal(await bridge.selection(id,JSON.stringify(next)),false);
  await bridge.cancel(id);
  assert.equal(await readFile(victim,'utf8'),'untouched');
  assert.deepEqual((await readdir(original)).sort(),['AGENTS.md','argv','request-2.json','request.json']);
});

test('Open player accepts both takes of the full library and only recognized destinations', async () => {
  const {canOpenLink} = require('../files.cjs');
  const {listeningSet} = await import('../../examples/listening.mjs');
  const {scoreURL} = await import('../../track/source.mjs');
  const {replaceClip} = await import('../../studio/core.mjs');
  const host = 'https://vapor.town/music/';
  const formats = new Set();
  for (const entry of listeningSet) {
    assert.equal(canOpenLink(host + 's/' + entry.published),true);
    for (const score of [entry.a,replaceClip(entry.a,entry)]) {
      const link = scoreURL(score);
      assert.equal(canOpenLink(link),true,entry.title);
      formats.add(link.includes('#') ? 'fragment' : 'path');
    }
  }
  assert.equal(formats.size,2);
  const fragment = host + 'play/#/v19.Test';
  assert.ok(canOpenLink(fragment.padEnd(32767,'A')));
  assert.ok(canOpenLink('https://vapor.town/docs/getting-started'));
  for (const url of [
    fragment.padEnd(32768,'A'), fragment.replace('vapor.town','other.example'),
    fragment.replace('https:','http:'), fragment.replace('v19','v18'), host + 'play/#/other',
    host + 'play/', host + 'play/#v19.Song', host + 'v19.Song?jump=1', host + 's/' + 'a'.repeat(65),
  ]) assert.equal(canOpenLink(url),false);
});

test('reading a take once permits a byte-identical resend by rename', async t => {
  const bridge = await fixture(t);
  const {id} = await bridge.launch('codex', request);
  t.after(() => bridge.cancel(id));
  await output(bridge, id);
  const temp = join(bridge.work, 'take.tmp'), file = join(bridge.work, 'take.json');
  for (let attempt = 0; attempt < 3; attempt++) {
    await writeFile(temp, '{"clip":"C4---"}');
    await rename(temp, file);
    assert.equal(await bridge.readTake(id), '{"clip":"C4---"}');
    assert.equal(await bridge.readTake(id), null);
    if (attempt === 1) {
      await unlink(file);
      assert.equal(await bridge.readTake(id), null);
    }
  }
});
