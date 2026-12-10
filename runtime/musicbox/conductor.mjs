// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {developmentWords} from './writing-words.mjs';
import {readVocabulary, tinyStories} from '../painter/tiny-stories.mjs';
import {interplayWords} from './phrase-direction.mjs';
import {
  bassDirections,
  bowDirections,
  bassColors,
  vowelDirections,
  timingWords,
  rhythmWords,
  answers,
  colors,
  figures,
  spaces,
  touches,
  touchesFor,
  pickups,
  randomFor,
  steps,
  weighted
} from './forms.mjs';

// TinyStories can rank familiar verbs. The score interprets each verb as an
// operation on the same performed subject, or as a harmonic destination.
const motifActions = {repeat: 'recall', move: 'displace', cut: 'fragment', climb: 'sequence', stretch: 'stretch'};
const cadenceActions = {stay: 'linger', turn: 'interrupt', rest: 'resolve'};
// Concrete descriptions also let the little language model hear the difference
// between a played rhythm section and a repeating electronic figure.
const popEnsemble = {
  'city-pop': 'The low notes leaned ahead. She left room for the keys to answer.',
  'electro-pop': 'A small bell and a short pulse took turns over the same steady beat.'
};
const heardHead = {
  first: 'She played her little tune.',
  recalled: 'They had heard the same tune again.',
  varied: 'The tune had changed.',
  silent: 'The tune had gone quiet.'
};
const heardEnding = {
  open: 'It hung in the air.',
  interrupted: 'The last time, it stopped short.',
  resolved: 'The last tune came home.'
};

// Conditional language probabilities tell us which verbs the model finds
// plausible. A modest musical prior distinguishes situations a tiny story
// model barely distinguishes in prose. No choice is ruled out.
function phrasePreference(action, cue) {
  const heard = cue.motif;
  if (!heard) return 0;
  if (['linger', 'interrupt', 'resolve'].includes(action)) {
    if (heard.closure === 'interrupted') return action === 'resolve' ? .9 : -.15;
    if (heard.closure === 'resolved') return action === 'linger' ? .7 : action === 'resolve' ? -.45 : 0;
    return (cue.bridge || cue.phrase % 4 === 3) && action === 'resolve' ? .63 : 0;
  }
  let weight = 0;
  if (heard.relation === 'recalled')
    weight += action === 'recall' ? -.8 : action === 'sequence' || action === 'displace' ? .55 : .15;
  else if (heard.relation === 'silent' || heard.relation === 'varied' && cue.phrase % 4 === 0)
    weight += action === 'recall' ? 1.05 : -.12;
  if (heard.occupancy === 'crowded') weight += action === 'stretch' || action === 'fragment' ? .7 : -.16;
  return weight;
}

// A decision is an acoustic instruction in a closed grammar. The small story
// model sees familiar English. Candidate scores are length-normalized conditional
// log probabilities, lightly calibrated against each word's standalone frequency.
export function createConductor(model, tokens) {
  const {forward} = tinyStories(model),
    {encode} = readVocabulary(tokens);
  const words = new Map();
  const ids = (word) => {
    if (!words.has(word)) words.set(word, encode(word));
    return words.get(word);
  };
  function feed(sequence, position) {
    let logits;
    for (let i = 0; i < sequence.length; i++)
      logits = forward(sequence[i], position + i, i === sequence.length - 1);
    return logits;
  }
  function logProbability(logits, id) {
    let max = -Infinity;
    for (const x of logits) max = Math.max(max, x);
    let z = 0;
    for (const x of logits) z += Math.exp(x - max);
    return logits[id] - max - Math.log(z);
  }
  function scores(options, logits, pos) {
    const start = logits.slice(); // forward reuses its output and KV suffix
    return options.map((word) => {
      const path = ids(word);
      let l = start,
        sum = 0;
      for (let i = 0; i < path.length; i++) {
        sum += logProbability(l, path[i]);
        if (i + 1 < path.length) l = forward(path[i], pos + i);
      }
      return sum / path.length;
    });
  }
  const priors = new Map();
  const neutral = [1, ...encode('One day she wanted to')];
  for (const options of [
    steps,
    figures,
    answers,
    colors,
    touches,
    spaces,
    pickups,
    bassDirections,
    bowDirections,
    bassColors,
    vowelDirections,
    timingWords,
    rhythmWords,
    interplayWords,
    developmentWords,
    Object.keys(motifActions),
    Object.keys(cadenceActions)
  ]) {
    const base = scores(options, feed(neutral, 0), neutral.length);
    options.forEach((w, i) => priors.set(w, base[i]));
  }
  let lastPrefix = [];
  function phraseIntent(cue, alternatives) {
    const heard = cue.motif;
    const parts = [
      heardHead[heard?.relation] ?? 'She started a new song.',
      heardEnding[heard?.closure],
      cue.edition >= 18 && popEnsemble[cue.character],
      heard?.occupancy === 'crowded' ? 'Everyone played at once.' :
        heard?.occupancy === 'sparse' ? 'There was room to answer.' : '',
      cue.bridge ? 'She was about to leave.' : [
        'Now she began another verse.', 'Her friend called back.',
        'She tried a different way.', 'It was nearly the end of the verse.'
      ][cue.phrase % 4]
    ];
    const prefix = [1, ...encode(parts.filter(Boolean).join(' '))];
    feed(prefix, 0);
    lastPrefix = []; // The two questions share this prefix; the next cue starts a new story.
    function choose(actions, question, key) {
      const options = Object.keys(actions), suffix = ids(question);
      const values = scores(options, feed(suffix, prefix.length), prefix.length + suffix.length)
        .map((logP, i) => logP - .75 * priors.get(options[i]) + phrasePreference(actions[options[i]], cue));
      const peak = Math.max(...values);
      const weight = word => Math.exp((values[options.indexOf(word)] - peak) / .92);
      const word = weighted(options, weight, randomFor(cue.seed, 'phrase intent', key));
      if (alternatives) alternatives[key] = actions[weighted(options.filter(w => w !== word), weight,
        randomFor(cue.seed, 'phrase alternative', key))];
      return actions[word];
    }
    return {
      technique: choose(motifActions, 'She took the little tune and decided to', 'technique'),
      cadential: choose(cadenceActions, 'At the end, she wanted to', 'cadential')
    };
  }
  function conduct(cue, alternatives) {
    const random = randomFor(cue.seed, 'language');
    const feeling = {Still: 'soft and sleepy', Wandering: 'curious', Bright: 'happy and quick'}[cue.mood];
    const narrative = cue.bridge
      ? 'It was time to go to a new place.'
      : cue.section === 'B'
        ? 'She heard a friend call back.'
        : cue.section === 'C'
          ? 'She went exploring.'
          : 'She remembered her song.';
    const prompt =
      'In the ' +
      cue.scene +
      ', she felt ' +
      feeling +
      '. ' +
      narrative +
      (cue.character ? ({
        ballad: ' A low note hummed. She plucked the strings and let them ring.',
        pulse: ' Her left hand kept a tune. Her right hand played in the gaps.',
        ambient: ' One bell rang over a soft, long sound.',
        phase: ' Two small patterns crossed, and met again.',
        nocturne: ' The harp sounded softly across a long night.',
        breakbeat: ' The drum jumped ahead, then the low note answered.',
        dialogue: ' One friend asked a question, and the other answered.',
        chorale: ' Three long notes moved slowly beside each other.',
        counterpoint: ' One sang a little tune. Another began the same tune lower.',
        drone: ' A low sound rose very slowly.'
      }[cue.character] ?? (cue.edition >= 18 && popEnsemble[cue.character] ? ' ' + popEnsemble[cue.character] : '')) : '') +
      ({
        together: ' The two hands had met.',
        between: ' The hands had taken turns.',
        space: ' There was room for an answer.'
      }[cue.hands] ?? '') +
      ({
        Phase: ' One friend went a little ahead.',
        Addition: ' She added one sound.',
        Afterglow: ' She let it ring.',
        Lift: ' The beat grew bright.',
        Reprise: ' She brought it back.'
      }[cue.process] ?? '') +
      ({
        anchor: ' The low beat was missing.',
        space: ' The voices needed room.',
        ring: ' The last sound kept ringing.'
      }[cue.feedback] ?? '') +
      ' Before, she liked to ' +
      cue.previous.a +
      ' and ' +
      cue.previous.figure +
      '. Now she could';
    const prefix = [1, ...encode(prompt)];
    let shared = 0;
    while (shared < prefix.length - 1 && lastPrefix[shared] === prefix[shared]) shared++;
    let pos = prefix.length,
      logits = feed(prefix.slice(shared), shared);
    lastPrefix = prefix;
    function select(options, link, part) {
      if (link) {
        const glue = ids(link);
        logits = feed(glue, pos);
        pos += glue.length;
      }
      const values = scores(options, logits, pos).map((v, i) => v - 0.65 * priors.get(options[i]));
      const best = Math.max(...values);
      const likelihood = (w) => Math.exp((values[options.indexOf(w)] - best) / 0.86);
      const word = weighted(options, likelihood, random);
      if (alternatives && part) {
        // The alternate uses the same actual conditional distribution. A
        // separate deterministic draw preserves the primary reading and KV.
        alternatives[part] = weighted(
          options.filter((w) => w !== word),
          likelihood,
          randomFor(cue.seed, 'second reading', part)
        );
      }
      const path = ids(word);
      logits = feed(path, pos);
      pos += path.length;
      return word;
    }
    return {
      a: select(steps, undefined, 'a'),
      b: select(steps, 'and then', 'b'),
      figure: select(figures, '. She wanted to', 'figure'),
      answer: select(answers, '. Her friend would', 'answer'),
      color: select(colors, '. They went to the'),
      touch: select(touchesFor(cue.edition), '. On the string she chose'),
      space: select(spaces, '. The sound was'),
      pickup: select(pickups, '. She played by the'),
      bass: select(bassDirections, '. Below they would'),
      bow: select(bowDirections, '. The strings could'),
      bassColor: select(bassColors, '. She let it'),
      ...(cue.edition >= 9 ? {} : {vowel: select(vowelDirections, '. Their voices sounded')}),
      ...(cue.edition >= 3
        ? {
            rhythm: select(rhythmWords, '. Hearing the drum, they began to'),
            timing: select(timingWords, '. Their feet felt')
          }
        : {}),
      ...(cue.edition >= 15 ? {interplay: select(interplayWords, '. The two friends could', 'interplay')} : {}),
      ...(cue.edition >= 16 ? {writing: 'auto',
        development: select(developmentWords, '. To tell the story again, they could', 'development')} : {}),
      ...(cue.edition >= 17 ? phraseIntent(cue, alternatives) : {})
    };
  }
  conduct.title = ({scene, feel, material, cards, seed}) => {
    // The model understands concrete objects more reliably than abstract
    // genre labels. Score the title cards against this movement's own cue.
    const listening = cards.every((card) => card.feeling);
    const prefix = [
      1,
      ...encode(
        listening
          ? 'She heard ' + feel + '. ' + (material ?? '') + ' She remembered the music. Deep inside she felt'
          : 'She heard ' +
              feel +
              ' in the ' +
              scene +
              '. ' +
              (material ?? '') +
              ' When she closed her eyes she saw the'
      )
    ];
    const words = cards.map((c) => (listening ? c.feeling : c.anchor));
    const nounPrompt = [1, ...encode(listening ? 'One morning she felt' : 'She looked and saw the')];
    const base = scores(words, feed(nounPrompt, 0), nounPrompt.length);
    const values = scores(words, feed(prefix, 0), prefix.length).map((v, i) => v - 0.75 * base[i]);
    lastPrefix = [];
    const best = Math.max(...values);
    const slots = words.map((_, i) => i);
    return weighted(slots, (i) => Math.exp((values[i] - best) / 1.15), randomFor(seed, 'record sleeve'));
  };
  return conduct;
}
