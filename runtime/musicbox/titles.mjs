// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {pick, randomFor} from './forms.mjs';

// Each family has its own syntax. These are lexical scores: a held voice can
// suggest longing, and a sharply articulated dance can suggest a gesture.
const readings = [
  {
    word: 'hope',
    subjects: ['Grace', 'Mercy', 'Patience', 'Tenderness', 'Courage', 'Forgiveness', 'Delight', 'Longing'],
    lines: [
      (n) => 'A Little More ' + n,
      (n) => n + ' in Reverse',
      (n) => 'Instructions for ' + n,
      (n) => n + ', Eventually',
      (n) => 'The Weight of ' + n,
      (n) => n + ' Rehearsed in Secret'
    ]
  },
  {
    word: 'hand',
    subjects: [
      'Let Go',
      'Come Closer',
      'Turn Back',
      'Look Again',
      'Speak Softly',
      'Stay',
      'Hold Still',
      'Begin Again'
    ],
    lines: [
      (n) => 'If I ' + n,
      (n) => 'Please ' + n,
      (n) => 'When We ' + n,
      (n) => 'Before You ' + n,
      (n) => n + ', My Love',
      (n) => 'I Almost Said ' + n
    ]
  },
  {
    word: 'sleep',
    subjects: [
      'Awake',
      'Listening',
      'Breathing',
      'Dreaming',
      'Floating',
      'Remembering',
      'Falling',
      'Weightless'
    ],
    lines: [
      (n) => 'Half ' + n,
      (n) => 'Still ' + n,
      (n) => n + ' with the Lights On',
      (n) => 'Practically ' + n,
      (n) => n + ' in Two Tempos',
      (n) => n + ', Almost'
    ]
  },
  {
    word: 'cloth',
    subjects: ['Velvet', 'Silk', 'Felt', 'Cotton', 'Linen', 'Muslin', 'Wool', 'Paper'],
    lines: [
      (n) => n + ' Arithmetic',
      (n) => n + ' Around a Bruise',
      (n) => 'Something Like ' + n,
      (n) => 'Folded into ' + n,
      (n) => 'The ' + n + ' Between Us',
      (n) => n + ' Against the Grain'
    ]
  },
  {
    word: 'shadow',
    subjects: ['Gravity', 'Silence', 'Distance', 'Weather', 'Thunder', 'Friction', 'Afterlight', 'Sleep'],
    lines: [
      (n) => 'Borrowed ' + n,
      (n) => 'The Soft Part of ' + n,
      (n) => 'An Argument with ' + n,
      (n) => n + ' in Your Hands',
      (n) => 'A Small History of ' + n,
      (n) => n + ' for Beginners'
    ]
  },
  {
    word: 'heart',
    subjects: ['Remember', 'Carry', 'Mend', 'Keep', 'Forgive', 'Hear', 'Name', 'Leave Behind'],
    lines: [
      (n) => 'What We Couldn’t ' + n,
      (n) => 'Something to ' + n,
      (n) => 'Hard to ' + n,
      (n) => 'All I Can ' + n,
      (n) => 'What the Hands ' + n,
      (n) => 'Too Soon to ' + n
    ]
  },
  {
    word: 'wheel',
    subjects: [
      'Footfalls',
      'Small Hours',
      'Loose Threads',
      'False Starts',
      'Blue Notes',
      'Quiet Parts',
      'Slow Turns',
      'Long Goodbyes'
    ],
    lines: [
      (n) => 'Three ' + n,
      (n) => 'A Pocketful of ' + n,
      (n) => n + ' in Countertime',
      (n) => 'Counting ' + n,
      (n) => n + ', Soft Edges',
      (n) => n + ' for Two'
    ]
  },
  {
    word: 'rain',
    subjects: ['Rain', 'Snow', 'Ash', 'Salt', 'Light', 'Pollen', 'Cloud', 'Smoke'],
    lines: [
      (n) => n + ' Held Sideways',
      (n) => 'The Taste of ' + n,
      (n) => n + ' on the Tongue',
      (n) => 'Keep a Little ' + n,
      (n) => n + ' Inside the Bell',
      (n) => 'Translucent ' + n
    ]
  }
];
const poemPhrases = [
  {
    feeling: 'hopeful',
    a: [
      'A Measure of',
      'A Season of',
      'One Ounce of',
      'A Letter about',
      'The Exact Shape of',
      'A Small Act of'
    ],
    b: [
      'Ordinary Grace',
      'Second Chances',
      'Quiet Courage',
      'Being Forgiven',
      'Stubborn Delight',
      'Something Kinder',
      'Careful Hands',
      'Sweet Relief',
      'Giving In',
      'Beginning Again'
    ]
  },
  {
    feeling: 'close',
    a: [
      'Hold My Hand',
      'Count to Three',
      'Say It Softly',
      'Let It Happen',
      'Come Apart',
      'Close Your Eyes',
      'Stay Awake',
      'Start from Here'
    ],
    b: [
      'Until It Passes',
      'if You Can',
      'Just This Once',
      'as the Light Goes',
      'a Little Longer',
      'for Both of Us',
      'One More Time',
      'While It Rains'
    ]
  },
  {
    feeling: 'dreamy',
    a: [
      'Half Asleep',
      'Out of Reach',
      'Overtired',
      'All at Once',
      'Underwater',
      'Still Awake',
      'Between Thoughts',
      'Nearly Weightless'
    ],
    b: [
      'and Turning Gold',
      'with My Eyes Open',
      'in Another Life',
      'Before the Birds',
      'Under My Breath',
      'for a Moment',
      'in Slow Motion',
      'Until Noon'
    ]
  },
  {
    feeling: 'curious',
    a: ['Thread', 'Trace', 'Measure', 'Count', 'Gather', 'Fold', 'Mend', 'Follow'],
    b: [
      'the Space Between',
      'a Silver Thread',
      'the Softest Edge',
      'a Loose End',
      'the Underneath',
      'the Last Few Inches',
      'the Grain of Air',
      'the Quiet Side',
      'a Crooked Seam'
    ]
  },
  {
    feeling: 'surprised',
    a: [
      'Proof of',
      'A Recipe for',
      'The Texture of',
      'In Praise of',
      'The Trouble with',
      'A Theory of',
      'Evidence of',
      'A Diagram of'
    ],
    b: [
      'Falling Upward',
      'Borrowed Gravity',
      'Absolute Stillness',
      'Gentle Friction',
      'Weightless Things',
      'Uneven Time',
      'Impossible Weather',
      'Small Collisions',
      'Friendly Ghosts',
      'Open Circuits'
    ]
  },
  {
    feeling: 'tender',
    a: [
      'I Remember',
      'I Was Told',
      'You Once Said',
      'We Dreamed',
      'I Almost Knew',
      'Nobody Knew',
      'Tell Me',
      'I Forgot'
    ],
    b: [
      'It Would Pass',
      'How to Listen',
      'the Colour of It',
      'We Could Stay',
      'How It Felt',
      'the Rest by Heart',
      'Who Was Singing',
      'the Name for This',
      'Where the Warmth Went'
    ]
  },
  {
    feeling: 'playful',
    a: ['Folds', 'Turns', 'Intervals', 'Pauses', 'Measures', 'Footfalls', 'Pulses', 'Knocks'],
    b: [
      'in an Odd Number',
      'Too Many to Count',
      'Against the Grain',
      'With One Missing',
      'in Unequal Parts',
      'Under the Skin',
      'Around a Silence',
      'That Keep Returning'
    ]
  },
  {
    feeling: 'peaceful',
    a: [
      'The Light Is',
      'The Snow Is',
      'The Water Is',
      'My Shadow Is',
      'The Night Is',
      'The Rain Is',
      'The Dust Is',
      'Every Colour Is'
    ],
    b: [
      'Still Moving',
      'Almost Blue',
      'Warm to the Touch',
      'a Kind of Music',
      'Folded Twice',
      'Full of Voices',
      'Lighter Than Air',
      'Coming Loose'
    ]
  }
];
function sleeve(seed, m, variation) {
  const random = randomFor(seed, 'poems', m.index, m.design.rotation, variation);
  const cards = readings.map(({word, subjects, lines}, i) => {
    const poetry = poemPhrases[i];
    const title = pick(lines, random)(pick(subjects, random));
    const left = pick(poetry.a, random),
      right = pick(poetry.b, random);
    const pair = left + (i === 1 || i === 2 ? ', ' : ' ') + right;
    return {anchor: word, feeling: poetry.feeling, title: random() < 0.55 ? pair : title};
  });
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
// Each anchor offers a different possible reading of the same performance.
// The tiny story model can rank ordinary scene words individually. The full
// title is assembled from an independent seeded stream for each reading.
export function titleCards(seed, movement, variation = 0) {
  if (movement.edition >= 3) return sleeve(seed, movement, variation);
  const {index, design, studio, dance, paletteId} = movement;
  const slow = design.arrangement === 'Atmospheric',
    floor = studio.active;
  const images = [
    [
      floor ? 'train' : 'bell',
      floor
        ? ['Last Train', 'Signal Box', 'Freight Lift', 'Night Bus']
        : ['Little Bell', 'Bell Foundry', 'Clockmaker', 'Bell Tower']
    ],
    ['water', ['Ferry', 'Reservoir', 'Tide Pool', 'Canal', 'Inlet', 'River Mouth']],
    [
      slow ? 'light' : 'wheel',
      slow
        ? ['Porch Light', 'Work Lamp', 'Moon', 'Bedroom Window']
        : ['Turnstile', 'Flywheel', 'Mill Wheel', 'Record Lathe']
    ],
    ['room', ['Reading Room', 'Empty Hall', 'Back Stair', 'Balcony', 'North Landing']],
    [
      floor ? 'wire' : 'wood',
      floor
        ? ['Copper Wire', 'Live Circuit', 'Switchboard', 'Spare Coil']
        : ['Pearwood', 'Spruce', 'Applewood', 'Rosewood']
    ],
    ['night', ['Night Porter', 'Lamplighter', 'Last Swimmer', 'Projectionist', 'Piano Tuner']]
  ];
  const cards = images.map(([anchor, nouns], i) => {
    const r = randomFor(seed, 'movement naming', index, paletteId, variation, i);
    const noun = pick(nouns, r);
    const time = pick(
      [
        'Before Dawn',
        'at Low Water',
        'After Closing',
        'in November',
        'at Blue Hour',
        'in the Rain',
        'After Midnight'
      ],
      r
    );
    const place = pick(
      [
        'the Footbridge',
        'Platform Four',
        'the East Gate',
        'the Orchard',
        'the Lock',
        'the Arcade',
        'the Island'
      ],
      r
    );
    const count = pick(['Two', 'Three', 'Four', 'Seven', 'Nine'], r);
    const choices = [
      ['The ' + noun + ' ' + time, noun + ' at ' + place, 'Listen for the ' + noun],
      [noun + ' ' + time, 'A Map of the ' + noun, 'Crossing the ' + noun],
      [
        noun + ', ' + pick(['04:17', 'Side B', 'Second Shift', 'First Light', 'Take Two'], r),
        'One More Turn at ' + place,
        'By the ' + noun
      ],
      [count + ' Steps to the ' + noun, 'Music from the ' + noun, 'The ' + noun + ' ' + time],
      [
        noun + ' Studies, ' + pick(['I', 'II', 'III', 'IV', 'V', 'VI'], r),
        floor ? noun + ' at ' + place : 'A Measure of ' + noun,
        noun + ' Under Glass'
      ],
      ['The ' + noun + ' Hums', 'For the ' + noun, 'The ' + noun + ' at ' + place]
    ];
    return {anchor, title: pick(choices[i], r)};
  });
  const first = Math.floor(randomFor(seed, 'first title', index, dance.name, variation)() * cards.length);
  return [...cards.slice(first), ...cards.slice(0, first)];
}

export function namingCue(seed, m, variation = 0) {
  const pulse = m.studio.active
    ? {
        'Pressure dub': 'a low ringing bass and slow chords',
        'Broken relay': 'drums answering each other across an empty room',
        'Machine shuffle': 'a tapping rhythm that swung back and forth'
      }[m.studio.style]
    : m.design.arrangement === 'Atmospheric'
      ? (m.edition >= 9 ? 'quiet strings rising together' : 'quiet voices rising together')
      : 'strings dancing in a circle';
  const material =
    m.studio.material === 30
      ? 'Silver bells rang overhead.'
      : m.studio.material === 29
        ? 'A hollow wooden drum answered.'
        : 'A small string kept ringing.';
  return {
    ...(m.edition >= 3 ? {edition: m.edition, pulse: m.rhythmCell?.style ?? m.dance.name} : {}),
    cards: m.cards,
    scene: m.dance.color,
    feel: pulse,
    material,
    seed: (seed ^ m.index ^ variation) >>> 0
  };
}
