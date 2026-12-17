// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Read these as decisions about one performance. The sources describe a
// practice or a recording. The scores and listening exercises are original.
export const studies = {
  synthwave: {
    writing:
      "The pluck comes back in Pre. The lead takes its four notes into Chorus, stretching the F and keeping D on the and of three. In bars ten through twelve, answer an octave lower. In Last, move the hook and its bass up a semitone together. Keep the pulse at the same speed.",
    sound:
      "Give the snare a hard edge and a tail short enough to hear the next bass pickup. A bright pulse divides time behind the pad. The absence of that pulse in Bridge makes the return feel faster at the same tempo.",
    tryIt:
      "Loop the first two bars of Verse. Put the bass on every kick, then restore the rests. Can you sing the pickup into bar three with the lead muted?",
    sources: [
      {title: "Attack Magazine on programming synthwave drums",
        url: "https://www.attackmagazine.com/technique/beat-dissected/synthwave-drums/"},
      {title: "LAU on adding a lead synth to a drum loop",
        url: "https://chaoscontrol.com/lau-interview-digital-dream/"},
    ],
  },
  bossa: {
    writing:
      "The opening guitar pinch has G, C, and B over a low A. In the next bar, move only the G down a semitone while the thumb goes to D. That small change turns a minor ninth into a dominant thirteenth. At Verse2, the flute lets the piano try the shape of its first four bars before entering on two short notes.",
    sound:
      "Treat the two nylon parts as one player. Keep the thumb close to the fingers, give the upper notes a shorter release, and occasionally put the highest string ahead of its neighbor. Listen for the thumb arriving early on F sharp in the fourth bar of Verse while the upright bass still has a step to go.",
    tryIt:
      "Loop the first four bars of Verse. Tap the thumb with one hand and the pinches with the other. Remove the early low F sharp. Let the thumb wait until the next downbeat. What does the upright play in the gap?",
    sources: [
      {title: "Gustavo Pinheiro and Bruno Mangueira on João Gilberto’s guitar rhythms",
        url: "https://abrapem.org/wp-content/uploads/2024/09/199.-Padroes-de-acompanhamento-na-bossa-nova-ao-violao-de-Joao-Gilberto.-em-seis.pdf#page=8"},
      {title: "Per Musi on bass anticipation and four-note guitar voicings",
        url: "https://periodicos.ufmg.br/index.php/permusi/article/download/42503/38032#page=22"},
      {title: "Rachel Rogers on form in four songs by Antônio Carlos Jobim",
        url: "https://aquila.usm.edu/masters_theses/596/"},
    ],
  },
  dnb: {
    writing:
      "At 172 bpm a listener can follow the backbeat at half speed. The first three bars of Drop teach its location. Two ghost notes lead into the late snare in bar four. In Flip, sing C, A flat, E flat, F. Each kick takes a turn playing that rhythm.",
    sound:
      "Three filtered saw waves beat against one another above the sub. Take them out with the main kit in bar five of Flip. The sub traces the acoustic kick. Bring the saws back with the electronic kick in bar six.",
    tryIt:
      "Loop bars five and six of Flip. Mute both kits. Follow the first two notes in echoes and the next two in pulse. Bring back breaks, then drums, and follow the phrase across the two kicks.",
    sources: [
      {title: "Native Instruments on breakbeats and drum and bass",
        url: "https://www.native-instruments.com/blogs/blog/drum-patterns"},
      {title: "Danny Byrd on editing a repeating bass line and spacing a drop",
        url: "https://www.musicradar.com/news/the-breakdown-danny-byrd-talks-us-through-his-process-inspiration-to-mixdown"},
      {title: "Native Instruments on detuning and filtering a Reese bass",
        url: "https://www.native-instruments.com/blogs/blog/reese-bass"},
    ],
  },
  dub: {
    writing:
      "Write a bass phrase you can recognize alone. In Throw the organ plays through bar one, cuts its answer short in bar two, and leaves two bars to the echo. In Return the snare sends one hit across a break in the drums. In Version the drums keep going when the bass drops out.",
    sound:
      "Send the clipped guitar to a spring and keep the bass out of the delay. In Horns, lower the trombone’s filter cutoff as you raise its echo send. In Version, open it up. At bar five, stop the call after C and E flat. Listen for the echo in place of F.",
    tryIt:
      "Turn the organ send down to zero in Throw. Restore it on one stroke at a time, starting with the last. Stop when the echo carries the phrase into bar three without covering the next bass attack.",
    sources: [
      {title: "Pachyman on arranging and playing the dub mix",
        url: "https://www.ableton.com/fr/blog/pachyman-dubbing-is-a-must/"},
      {title: "Ableton’s dub remix performance lesson",
        url: "https://www.ableton.com/en/education/teaching-resources/classroom-activities/performance-dub-remix/"},
      {title: "Wayne Marshall on the snare echoes and broken horn phrase in dub",
        url: "https://wayneandwax.com/academic/marshall-rap-reggae-dissertation.pdf#page=187"},
    ],
  },
  shoegaze: {
    writing:
      "The low guitar lays out the chord in broad strokes. The right guitar approaches it from the other side of the beat. In Bridge the right guitar alternates pairs and single notes. Listen for A, G sharp, F sharp in its gaps.",
    sound:
      "The two sides have different envelopes. The left pick excites the fuzz immediately. On the right the volume swells into the drive, and the high layer feeds a longer, grainier tail. The dry center gives the drum attacks somewhere to land.",
    tryIt:
      "Loop Bridge into Last in mono. Silence the high layer, then bring it up until the descending line connects the two guitars. Reopen the stereo field. Can you follow the bass as clearly?",
    sources: [
      {title: "Ride on building the guitar parts of Leave Them All Behind",
        url: "https://www.musicradar.com/artists/ride-take-us-back-to-the-making-of-their-shoegaze-classic-leave-them-all-behind-simon-gallup-from-the-cure-came-up-to-me-and-said-oh-i-must-stop-copying-your-basslines"},
      {title: "Scott Cortez on delay pedals and volume swells",
        url: "https://somewherecold.net/2007/09/04/scott-cortez-of-astrobrite-lovesliescrushing-and-more/"},
    ],
  },
  hiphop: {
    writing:
      "Write a two-stab Wurli cell. Put the first stab on the offbeat and the second a sixteenth after beat three. Give it six bars. The hollow body answers every other bar until its third answer spills into bar seven. Recut the phrase over a gap in the kick in B2.",
    sound:
      "Hold the first kick steady, pull the first snare ahead by 14 ms, and let the second fall 20 ms late. Delay the offbeat hats by different amounts. The kit plays through a twelve-bit sampler. The electric piano goes left of the upright bass and the guitar sits to the right.",
    tryIt:
      "Play the bass edit in A with the piano muted. Every even bar pushes the middle note ahead by a sixteenth, then gives back 36 ms. Focus on how long you wait for the second snare. Put the Wurli back and listen again.",
    sources: [
      {title: "Sean Peterson on microtiming in J Dilla’s beats",
        url: "https://scholarsbank.uoregon.edu/server/api/core/bitstreams/0e04faef-6878-4733-92d0-ae4cf00f9ecd/content#page=155"},
      {title: "Roger Linn on swing, quantization, and sampling",
        url: "https://www.rogerlinndesign.com/about/about-museum"},
      {title: "Rossum on sample rate and resolution in the SP-1200",
        url: "https://www.rossum-electro.com/products/sp-1200/"},
    ],
  },
  romantic: {
    writing:
      "The opening of Answer is a pickup in the right hand. The bass climbs D, E, F, then slips through E flat back to D. Follow the upper voice to its high F as that line falls. The left hand starts playing short chords in Pause. In bars five and six of Return, count three down below against two in the melody.",
    sound:
      "In the opening bar, the tempo map pulls beat two forward 25 ms and holds beat three back 16 ms. Match the piano tone and pedal changes across all three staves. Bring the pedal partway up before clearing the low D. Ascent reaches 89 bpm. Listen for eleven notes in the right hand before Pause draws back to 69.",
    tryIt:
      "Remove the middle staff from Ascent. Sing a new line through the thirds and sevenths using one hand’s reach. Put it back quietly and check whether it leads your ear into Pause.",
    sources: [
      {title: "A pianist’s analysis of Chopin’s A-flat waltz at the Polish Music Center",
        url: "https://polishmusic.usc.edu/research/publications/polish-music-journal/vol6no1/chopin-op-42/"},
      {title: "Jian Yang measures beat lengths in recordings of The Blue Danube",
        url: "https://v3.vmus.net/studies/yang2022-blue-danube/"},
      {title: "The Chopin National Edition on pedaling a waltz, page 1",
        url: "https://www.chopin-nationaledition.com/wp-content/uploads/2022/06/waltzes-B_commentaries_poprawka2020.pdf#page=1"},
    ],
  },
  ambient: {
    writing:
      "Count nineteen eighths from the first pluck in Drift until the figure returns. Then count seventeen, then thirteen. The four groups have four, three, two, and two notes. The last pair ends on D. Let a high C last through the change from major to minor in Bloom.",
    sound:
      "Leave the low part of the pad out of the room return. The electric piano answers on even bars in Light, leaving space for the long reflections. Move the surf forward as the band recedes. Keep the cello’s E natural audible under the pluck.",
    tryIt:
      "Copy the first answer in Light exactly four times. Compare that regularity with the written entrances at a low volume. Change only the length of the final silence and listen for when the next chord starts to feel inevitable.",
    sources: [
      {title: "Reverb Machine’s interactive tape loops for Music for Airports",
        url: "https://reverbmachine.com/blog/deconstructing-brian-eno-music-for-airports/"},
      {title: "Bruce Brubaker on interpreting and recording repeated material",
        url: "https://tapeop.com/interviews/162/bruce-brubaker"},
      {title: "Loscil on texture and composition in Magnet",
        url: "https://magnetmagazine.com/2020/05/05/a-conversation-with-loscil/"},
      {title: "Adam Wiltzie on creating tension in Stars of the Lid’s music",
        url: "https://thequietus.com/interviews/stars-of-the-lid-interview/"},
    ],
  },
  trap: {
    writing:
      "The opening lead steps up an octave after two bars. Count the snare at half speed while the upper parts run at 158. Three short timbres divide one phrase among them. Stall reverses that scale. Two slow bars on the sine pluck hand their register to a repeated lead note that gets progressively shorter.",
    sound:
      "Let the centered 808 own the long pitch slide. Give its distorted double a high-pass filter so small speakers catch the contour. The fast plucks need different attacks and spaces across the stereo field to read as a single darting figure.",
    tryIt:
      "Loop Stall into Last with the bass muted. Sing where you expect the next heavy attack. Put the bass back and trim its release until both the arrival and the slide out of it speak.",
    sources: [
      {title: "MusicRadar on the beat, bass, and subdivision in trap",
        url: "https://www.musicradar.com/news/beginners-guide-to-trap"},
      {title: "The Fader on a signature accent returning in a new arrangement",
        url: "https://www.thefader.com/2023/08/10/yeat--bigger-then-everything"},
    ],
  },
  club: {
    writing:
      "The kick is the fixed point. The electric piano anticipates an answer, the organ often finishes behind it, and the first bar of Rooftop belongs to the guitar. The organ holds two notes in bar four while the bass moves through F and E flat.",
    sound:
      "The sixteenths swing at 57%. Hear the difference between that subdivision and moving an entire part late. The Wurli trails by 15 ms, the organ by 22. A slow rotary sound and an overlapping release soften the join between successive organ notes.",
    tryIt:
      "Move both keyboards onto the beat without changing the swing. Put their delays back one at a time against the kick and bass. Pick the smallest offset at which the two players start answering each other.",
    sources: [
      {title: "Mixmag’s interview with Larry Heard",
        url: "https://mixmag.asia/feature/larry-heard-deep-beats-timeless-wisdom-seoul-modeci"},
      {title: "Larry Heard on making and selecting records",
        url: "https://herbsundays.substack.com/p/herb-sundays-200-an-interview-with"},
    ],
  },
  techno: {
    writing:
      "Start the rim on the third sixteenth of Drop. Strike it every five steps. Sixteen hits carry you through five bars. The same pattern opens both halves of Drop2 on a closed hat.",
    sound:
      "In bar four of Drop, cut the main hats after one beat. Leave the high F over the kick and bass. Let the acid part slide from B flat to C before the downbeat.",
    tryIt:
      "Loop bars three through five of Drop. Compare the four high notes in bar four of A with one longer F in B. Mute tin and follow the accent into bar five. Put tin back and count across the bar line.",
    sources: [
      {title: "Robert Hood on the human element in Detroit techno",
        url: "https://www.attackmagazine.com/features/interview/robert-hood/"},
      {title: "Robert Hood on hearing rhythms within rhythms on Minimal Nation",
        url: "https://daily.redbullmusicacademy.com/2014/03/robert-hood-interview/"},
      {title: "Roland on filter cutoff and accents in the TB-03",
        url: "https://static.roland.com/assets/media/pdf/TB-03_e02_W.pdf#page=1"},
    ],
  },
  disco: {
    writing:
      "Trace the Bridge from C major through B half-diminished and E7 to A minor. Later the piano sneaks a C sharp into the turn toward D minor. Its rising line crosses the falling brass calls without taking their first beat.",
    sound:
      "A soft clap trails the snare. In Last, the tambourine moves to the offbeats. Listen for the piano to make room in bar five. The horns climb in octaves from A to C to D, then open into three voices on E minor.",
    tryIt:
      "Start at the fifth bar of Bridge. Take out the piano pickup to D minor, then replace it with a held chord. Which version makes the horn answer feel shortest? Keep the one that sends you into Last.",
    sources: [
      {title: "Nile Rodgers on how Bernard Edwards shaped Chic’s bass part",
        url: "https://www.guitarworld.com/features/nile-rodgers-on-the-funk-behind-le-freak"},
      {title: "Cory Wong on the guitar voicings he learned from Nile Rodgers",
        url: "https://www.guitarworld.com/lessons/artist-lessons/cory-wong-on-what-he-learned-from-nile-rodgers"},
      {title: "Jerry Hey on fitting a horn line to the rhythm section",
        url: "https://daily.redbullmusicacademy.com/2016/05/interview-jerry-hey/"},
    ],
  },
  industrial: {
    writing:
      "Offset raises the low repeating pitch by a semitone in bar three. Hold the pulse in your foot through the spaces. The short chord, steel strike, and hiss have different lengths, so the ear assembles a rhythm across three sources.",
    sound:
      "Keep the pitched distortion above the kick. A dark room behind the metallic part connects hits without stretching their fronts. In Coast, hear two Gs pass to the toms and the hiss. The final F sharp splits across two octaves. Solo each one, then add the kick and listen for the pitch as the thump dies away.",
    tryIt:
      "Solo steel and vent. Shape their ends so you can tell where Offset turns into Wind with your eyes closed. Add the chord where the pitch change needs emphasis.",
    sources: [
      {title: "Alexander Hacke on working with electronic and industrial sound",
        url: "https://thequietus.com/interviews/strange-world-of/alexander-hacke-einsturzende-neubauten/"},
      {title: "Attack Magazine on fitting a distorted tom around the kick",
        url: "https://www.attackmagazine.com/technique/beat-dissected/industrial-techno/"},
    ],
  },
  lofi: {
    writing:
      "In Break the right hand plays E-flat down to C, then D down to B-flat. The second fall starts later. Play six notes in bar three and listen to what it does to the long B-flat that follows.",
    sound:
      "Keep the hands at the same upright and change the pedal together. Raise the action control until you hear a key spring back under the held pedal. Pull the brushes out for bars 15 and 16. The flute has to show where the beat is.",
    tryIt:
      "In B, give the flute two bars of rest. Compare the direct E flat to D in the first take with the dip through C in the second. How does the high F sharp sound against the D7?",
    sources: [
      {title: "Nils Frahm’s notes on recording Felt",
        url: "https://www.nilsfrahm.com/works/felt/"},
      {title: "Nils Frahm on the sound of his recording room",
        url: "https://tapeop.com/interviews/126/nils-frahm"},
      {title: "Making a lo-fi track at home, from Yamaha",
        url: "https://hub.yamaha.com/proaudio/recording/how-to-create-lo-fi/"},
      {title: "Goebl, Bresin, and Fujinaga on the sound of piano touch",
        url: "https://iwk.mdw.ac.at/goebl/papers/GoeblBresinFujinaga2014-JASA-PianoTouchQuality.pdf"},
    ],
  },
  reggae: {
    writing:
      "The kick and rim meet on three in Verse. In take A, count four starting points for the bass before that accent. In take B, it always starts on beat two. In Sun, the tenor leaves bars three and four to the trumpet and flute. They borrow its first four notes from Verse. At Corner, the trumpet drops to A below middle C in bar three.",
    sound:
      "Keep the organ and guitar on opposite sides. In the last bar of Sun, listen for the tenor sliding from G to G sharp against D on the trumpet. The bass plays E below both notes. Let the next downbeat pass before the trumpet starts again.",
    tryIt:
      "Loop bars two to four of Sun. Double the trumpet with the tenor in bar three. Take the tenor out again. Which version makes the flute sound like an echo?",
    sources: [
      {title: "MusicRadar’s breakdown of the one-drop rhythm and its fills",
        url: "https://www.musicradar.com/how-to/how-to-program-a-typical-one-drop-reggae-beat-and-add-fills"},
      {title: "Wayne Marshall on one-drop, organ shuffle, and echo",
        url: "https://wayneandwax.com/org/lessons/roots-riddim-tutorial.html"},
      {title: "Aston Barrett on writing a bass line against the drums and voice",
        url: "https://www.thewailers.com/guitar-world-an-interview-with-aston-family-man-barrett/"},
      {title: "Bobby Ellis on writing horn lines around a singer",
        url: "https://www.reggae-vibes.com/articles/interview/2017/11/bobby-ellis-interview/"},
    ],
  },
  citypop: {
    writing:
      "In Bend, G major ninth turns to G minor ninth. Name the two notes that move down a semitone. Listen for D, B, A on the guitar in Skyline. The bass fits those notes into the last beat and a half of Lights. The synth stretches them over three beats.",
    sound:
      "Give the guitar the first four bars of Skyline. Let the pulse synth answer it twice before taking over. In Overpass, listen for the alto to bring back E, F sharp, G sharp, A from Lake while the choir drops out.",
    tryIt:
      "Listen to the bass against the kick in bars one and five of Overpass. Both bass phrases end on D, B, A. In bar five, move the two later kicks to match bar one. Which version makes the last A sound like a pickup?",
    sources: [
      {title: "Vice on the musicians, arrangements, and recordings of city pop",
        url: "https://www.vice.com/en/article/city-pop-guide-history-interview/"},
      {title: "Red Bull Music Academy on Tatsuro Yamashita’s production",
        url: "https://daily.redbullmusicacademy.com/2014/12/tatsuro-yamashita-feature/"},
      {title: "Koki Ito on recording bass and drums with Jun Aoyama",
        url: "https://bassmagazine.jp/player/interveiw-itokoki202204/2/"},
    ],
  },
  rock: {
    writing:
      "In Under the first four bars climb a third, a fifth, and an octave before settling. Begin the second half the same way, then follow the octave straight down to the seventh and fifth. The altered ending points back into the full band.",
    sound:
      "A low guitar on the left picks a pair of strings. The right side holds a wider voicing and arrives slightly later. Give the filtered saw room to slide into a gap on that side. The two guitars need different releases even when they share a chord.",
    tryIt:
      "Listen to Verse with the saw muted. Write a two-note fill in the largest gap and let the second note slide across the bar line. Turn the saw back on and choose which player gets to finish the phrase.",
    sources: [
      {title: "Ed O’Brien on finding space for a guitar part in Radiohead",
        url: "https://www.musicradar.com/artists/thom-and-jonny-used-to-write-together-a-lot-so-when-we-got-to-rehearsals-they-had-their-parts-worked-out-and-i-used-to-be-like-where-do-i-fit-into-this-ed-obrien-on-shaping-his-radiohead-role"},
      {title: "Charlie Starr on leaving space for a guitar solo",
        url: "https://www.guitarworld.com/lessons/artist-lessons/charlie-starr-on-the-art-of-the-three-way-guitar-solo"},
    ],
  },
  hyperpop: {
    writing:
      "At 174 bpm the long connecting slides make the hook singable. The little plucked endings divide up the air around it. The first hook teaches the melody. The long Return restates it against a second, much slower line.",
    sound:
      "Keep the bright, narrow lead legible as the saws open out around it. Let the contrast in stereo width mark the section change. Send a little of the lead and the pluck to the same plate. Listen for the tail in the gaps between them.",
    tryIt:
      "Turn the saws down in Return and tap the hook as a single rhythm. Shorten one slide and exaggerate the next. Add the wide layer only when the rhythm survives that change.",
    sources: [
      {title: "MusicRadar on pitch processing and contrast in hyperpop",
        url: "https://www.musicradar.com/tutorials/music-production-tutorials/its-sounds-and-the-producers-responsible-for-them-have-inspired-many-big-developments-in-mainstream-music-exploding-the-vibrant-components-of-hyperpop"},
      {title: "Blackwinterwells on cutting up an arpeggio for IRIS",
        url: "https://splice.com/blog/look-at-hyperpop-production/"},
    ],
  },
  chiptune: {
    writing:
      "Start with D, B, G. In the first bar of Bridge the triangle takes those three notes two octaves lower. Let it play alone for two bars. Bring the lead and kick back in bar three and wait until bar five for the snare.",
    sound:
      "Give the melody a pulse that changes width. In the other ear, switch a narrower pulse between a reply and a burst of thirty-second notes. The noise tick and pitched drums play on separate lanes of one kit. The stereo spread and room belong to this version.",
    tryIt:
      "Solo the right pulse in Chorus. Hold the first note of each fast run for a whole beat in its place. Can you hear where the chord changes without the run? Keep only the runs that make a difference.",
    sources: [
      {title: "The Library of Congress interviews Koji Kondo about composing with channel limits",
        url: "https://lcweb2.loc.gov/static/programs/national-recording-preservation-board/documents/koji-kondo-interview.pdf#page=3"},
      {title: "Yukio Kaneoka on early console sound design",
        url: "https://shmuplations.com/yukiokaneoka/"},
    ],
  },
  jazz: {
    writing:
      "In Answers, bars one, three, and five belong to the hollow-body guitar. The piano puts a small chord under each call, then takes the next bar for a line of its own. The guitar breaks the alternation at the end. Tag recalls the first four pitches at a slightly slower pace.",
    sound:
      "The ride and walking quarter notes give the ear a clock. A small delay across the guitar part sets it behind that clock. A player can also delay the downbeats selectively while keeping the offbeats together. In Piano, listen for the brushes answering the right hand between phrases.",
    tryIt:
      "Compare a late guitar part with a version where you restore the offbeats to the ride. Listen to the short note before each rest. Which version swings without making the upright sound impatient?",
    sources: [
      {title: "Nelias and colleagues on downbeat delay and the perception of swing",
        url: "https://www.nature.com/articles/s42005-022-00995-z"},
      {title: "Jeffrey Benatar on call and response in a small jazz ensemble",
        url: "https://members.jazzednet.org/wp-content/uploads/2021/01/RESEARCH_JOURNAL_V2.pdf#page=178"},
    ],
  },
  funk: {
    writing:
      "Mark beat one and count the sixteenths between bass octaves in Pocket. The low ghost notes imply a nearly continuous hand motion. Subtract the muted guitar and you hear how many of the small attacks belong to the bass itself.",
    sound:
      "The Wurli releases early, leaving room for the guitar’s muted strings. A booth keeps the snare close. At Cut the missing guitar bar makes the held bass note in the next bar feel longer, even before the band comes back.",
    tryIt:
      "Tap the bass with one hand and the muted guitar with the other. Remove a ghost stroke from each. Put back only the one you miss when the kick goes silent.",
    sources: [
      {title: "Bootsy Collins on finding the one and learning the rhythm section",
        url: "https://www.theguardian.com/music/2011/apr/14/bootsy-collins-funkadelic-funk"},
      {title: "TalkingBass on muted ghost notes in a funk bass line",
        url: "https://www.talkingbass.net/bass-technique-ghost-notes/"},
    ],
  },
  latin: {
    writing:
      "Clap beats two and three in the first bar, then one, the and of two, and four in the next. Keep that order while the bass moves into the next chord on beat four. In Montuno the piano alternates octaves with a short inner line. It catches the new chord just before the bar turns.",
    sound:
      "Place the piano on the left and the nylon reply on the right. Leave room between the guitar strokes for the congas. The bongo player moves to a bell for Coro. In Mambo the trombone starts with D and F. Listen for the trumpet to come in on beat two.",
    tryIt:
      "Start at the second bar of Montuno and clap the three strokes first. Keep going through the change to Coro. Move the bass anticipations to beat one and compare which version makes you lean into that change.",
    sources: [
      {title: "Smithsonian Folkways lesson on salsa, clave, and the coro",
        url: "https://folkways-media.si.edu/docs/folkways/lessons/SFLN069_teacher_guide.pdf#page=19"},
      {title: "Adrian Poole on timing in Cuban bass and conga patterns",
        url: "https://journal.iftawm.org/wp-content/uploads/2023/01/Poole_AAWM_Vol_10_2.pdf#page=8"},
      {title: "Orlando Enrique Fiol on octaves and anticipation in Cuban piano",
        url: "https://repository.upenn.edu/edissertations/3112"},
    ],
  },
  afro: {
    writing:
      "In Motor the chord guitar and the tenor guitar never strike together. Hum the start of the bass line against the two guitars. In Turn, listen for the snare taking beats one and three as the kick begins to answer it. The left foot keeps closing the hi-hat between beats.",
    sound:
      "At Signal, the first horn chord puts B-flat and G below the trumpet’s D. The baritone sax doubles the D two octaves down. Give it room to sustain G when the other horns move on. The little F below it pulls back to G.",
    tryIt:
      "Loop bars three and four of Signal. Switch to B and follow the baritone from D down to G. Mute it and play the same two bars again. Which notes did the bass guitar keep? Which have vanished?",
    sources: [
      {title: "Tony Allen on playing four independent parts",
        url: "https://thequietus.com/interviews/tony-allen-interview/"},
      {title: "Sola Olorunyomi on arranging the horns",
        url: "https://books.openedition.org/ifra/pdf/524#page=16"},
      {title: "Tim Carman on two ways to play Afrobeat drums",
        url: "https://hudsonmusic.com/wp-content/uploads/carmangroovesystems-sample.pdf#page=9"},
      {title: "Oyebade Ajibola Dosunmu on tenor and rhythm guitars",
        url: "https://d-scholarship.pitt.edu/concern/etds/24647763-a240-4a4d-9cee-0b6f04c90f25"},
    ],
  },
  folk: {
    writing:
      "Keep an alternating thumb going while the top string sings at a different rate. In Clearing the cello moves E to G and the viola waits until halfway through bar two. Each can finish a thought while the other holds.",
    sound:
      "The steel-string part carries its own bass and inner notes. Start a pinch from the low string. Match the piano’s attack to the softer side of that pinch. Give the viola a slower attack than the cello. Listen for how far the answer spreads across the beat.",
    tryIt:
      "Take the upper notes off the guitar for two bars of Clearing. Sing a replacement against the cello. Restore only the notes you can reach without breaking the low string alternation.",
    sources: [
      {title: "Guitar World on Merle Travis’s thumb and finger independence",
        url: "https://www.guitarworld.com/lessons/how-fingerpick-merle-travis"},
      {title: "Pete Madsen on playing a melody over an alternating bass",
        url: "https://acousticguitar.com/fingerpicking-the-blues-the-alternating-bass-pattern/"},
    ],
  },
  celtic: {
    writing:
      "Learn the two strains in even time before adding cuts and triplets. The opening turns of Run curl around E and then G. Play E, F sharp, E and G, A, G. The second bar ends on E where the first landed on D. Give the fiddle the line as the flute breathes.",
    sound:
      "The open fifth below the tune lets the Dorian sixth come through. The flute and fiddle differ most at the front of a note. A tiny cut can articulate a repeated pitch without attracting an accent of its own.",
    tryIt:
      "Remove the middle pitch of the first turn, then play the passage at dance speed. Restore the turn without moving the next beat. If the pulse lurches, shorten the ornament before changing the tempo.",
    sources: [
      {title: "University of Oregon research on cuts, rolls, slides, and triplets",
        url: "https://scholarsbank.uoregon.edu/server/api/core/bitstreams/fe6b62a1-0abd-410e-80a9-6b87b0d57b6d/content#page=85"},
      {title: "Grey Larsen on using a cut to articulate a repeated flute note",
        url: "https://greylarsen.com/wp-content/uploads/2013/07/GF-Ch.-1-Excerpt.pdf#page=2"},
    ],
  },
  gamelan: {
    writing:
      "Tap the two bronze lines of Cross separately, then put them together. The gong sounds an octave below the marimba, which waits two beats to answer it. In Weave, the high part climbs. Listen for three bars of unbroken sixteenths before the pair meet on A.",
    sound:
      "For this study, five mean intervals from Kartawan’s tirus group are scaled to fit one repeating octave. Above the low A the other steps land near 228, 493, 710, and 979 cents. A particular set of instruments can stretch the octave and beat differently.",
    tryIt:
      "Solo the bronze pair. Extend the releases until the interlocking pattern blurs, then shorten one hand at a time. Restore the gong and try to hear the end of the cycle before it arrives.",
    sources: [
      {title: "I Made Kartawan on measured gender wayang intervals, table 3.2",
        url: "https://modernmarimba.org/wp-content/uploads/2020/08/ubc_2014_spring_kartawan_imade.pdf#page=65"},
      {title: "Bali 1928 recording notes on kebyar ensembles",
        url: "https://arbiterrecords.org/wp-content/uploads/2009/09/Bali-1928-Kebyar-Herbst1.pdf#page=38"},
      {title: "Michael Tenzer on interlocking lines in Balinese gamelan",
        url: "https://www.mtosmt.org/issues/mto.00.6.2/mto.00.6.2.tenzer.php"},
      {title: "UNSW on the layers of a Balinese ensemble",
        url: "https://www.unsw.edu.au/research/interactive-gamelan/cultural-practice-context"},
    ],
  },
  chamber: {
    writing:
      "Trace three descending notes through Shadow. Flute has C, B, A. Clarinet starts earlier with A, G, E and the bassoon divides a low A from C below middle C with a leap to E. In Return, wait for the bassoon to borrow the first six notes of Theme an octave lower. The extra bar gives the clarinet time to hold F over a new bass before it moves to E.",
    sound:
      "Hear the F sharp at the end of the harp’s opening bar. The player stops it before the change back to F. In Together the clarinet climbs to C under the flute’s high G. As the two lines descend, the clarinet breaks the rhythm with a short B. In Shadow, raise the clarinet’s air pressure and listen for the edge on the low E.",
    tryIt:
      "Solo the two upper winds in Together. Keep the first four bars. Change the last four so each player enters on a note the other leaves behind, then restore the bassoon.",
    sources: [
      {title: "Floyd Grave on how Haydn’s two Op. 77 quartets answer each other",
        url: "https://remix.berklee.edu/haydn-journal/vol4/iss1/3/"},
      {title: "Carolyn Mills on damping harp strings and moving the pedals",
        url: "https://nzso.sgp1.cdn.digitaloceanspaces.com/writing-for-harp-in-orchestra.pdf#page=5"},
      {title: "UNSW on the clarinet spectrum at three dynamics",
        url: "https://newt.phys.unsw.edu.au/music/clarinet/E3.html"},
    ],
  },
  baroque: {
    writing:
      "Hear two beats of three in Vellum. In A2 the flute replies on the second beat with C, B, D, then B, A, C, then A, G, B. The drop to a long E breaks the sequence. A longer note can finish a question.",
    sound:
      "Two nylon parts stand in for the lute. The harpsichord adds a brighter stroke with a small knock as the key comes up. In Return, play the quick upper neighbor in the flute on the same breath as the next two notes.",
    tryIt:
      "Take the turn off the first reply in Return. Leave it on the next two. Compare that growing ornament with a fully decorated return and check the approach to the final A.",
    sources: [
      {title: "University of Puget Sound on hearing related endings in binary form",
        url: "https://musictheory.pugetsound.edu/mt21c/BalancedBinary.html"},
      {title: "Netherlands Bach Society on dance movements and the solo flute in BWV 1067",
        url: "https://www.bachvereniging.nl/en/bwv/bwv-1067"},
      {title: "Amy Beth Guitry compares tonguing patterns in Quantz and Tromlitz",
        url: "https://openaccess.city.ac.uk/id/eprint/17424/1/529785.pdf#page=52"},
    ],
  },
  classical: {
    writing:
      "Give a rondo theme a feature the ear can recognize after a change of key. In Couplet the piano moves to A and the horn takes even bars. Minore slows to 93 and darkens D with B flat. Time how soon the next refrain sounds like home.",
    sound:
      "Give the upright a short, dry bass. In Couplet, let the horn take the downbeat alone above the broken chords. Its falling E, D, B reaches a darker register where adding strings at the same pitch can hide the end of the answer.",
    tryIt:
      "Start at the end of Minore. Move bars three and four of the returning tune down an octave. Restore the original and listen for the quiet upper neighbor between the two Gs.",
    sources: [
      {title: "University of Puget Sound on refrains, episodes, and rondo form",
        url: "https://musictheory.pugetsound.edu/mt21c/RondoForm.html"},
      {title: "Donna Gunn on voicing an Alberti bass at the piano",
        url: "https://blog.oup.com/2016/05/affekt-modern-piano-alberti-bass/"},
    ],
  },
  impressionist: {
    writing:
      "In A, the clarinet sustains G sharp across the bar line and drops to the raised fourth of B Lydian. The score shows F for the sounding E sharp. In A2, the piano starts the clarinet’s line. The two meet on G sharp. Its next rise overlaps the clarinet’s answer, bringing the theme back in seven bars.",
    sound:
      "Give the clarinet enough direct sound to follow the change of pitch. Let the tail of the preceding harp figure color that change. Keep the bass in a separate octave so it can anchor B without spelling every harmony.",
    tryIt:
      "Lower the sounding F to E in the clarinet and harp for the first two bars. Leave the rest in place. Compare the sense of arrival before changing any dynamics.",
    sources: [
      {title: "University of Puget Sound on scales, parallel motion, and color in Debussy and Ravel",
        url: "https://musictheory.pugetsound.edu/mt21c/Impressionism.html"},
      {title: "Jennifer P. Beavers on how Ravel blends a horn into a clarinet",
        url: "https://mtosmt.org/issues/mto.21.27.1/mto.21.27.1.beavers.html"},
    ],
  },
  process: {
    writing:
      "Tap the first marimba through One, Two, and Three. Keep that hand still in time and tap the reply with your other hand. It comes in one sixteenth late in Two and four late in Three. Each change happens in a step. The resulting accents make a third line.",
    sound:
      "The two marimbas sit on opposite sides of the room. Listen for the sharp strike of the bar followed by the lower sound of air in the tube. When the strokes coincide in Five, follow where the loudest stroke lands.",
    tryIt:
      "Mute the clarinet in Three and sing the top notes of the combined figure. Write that tune for clarinet, then compare it with the written answer.",
    sources: [
      {title: "Steve Reich on discrete shifts in Clapping Music",
        url: "https://stevereich.com/composition/clapping-music/"},
      {title: "Steve Reich on changing phase and timbre in Drumming",
        url: "https://stevereich.com/composition/drumming-part-i/"},
      {title: "Soares, Debut, and Antunes on how a marimba bar drives the air below it",
        url: "https://research.unl.pt/ws/portalfiles/portal/54547966/02_24.pdf#page=1"},
    ],
  },
  renaissance: {
    writing:
      "Follow the rising D, E, F sharp in Point from one entrance to the next. In Amen, sing the soprano’s D without repeating it as the bass changes to A. What began as a consonance becomes a fourth against the bass. The delayed fall to C sharp resolves it.",
    sound:
      "Give each line a different vowel. The bass opens Point3 alone. Sing one “mo” through D, E, and F sharp. Try melisma0 to hear how a new consonant at each pitch cuts the line. Each part tunes F sharp 14 cents below its place in equal temperament. Listen for the third as Amen closes.",
    tryIt:
      "In bar seven of Point3, follow the alto’s D over the bass A. Compare its short delay with the soprano’s longer one in Amen. Move the soprano’s C sharp back to the downbeat and sing both cadences. What changes when the fourth disappears?",
    sources: [
      {title: "MIT OpenCourseWare on listening to Renaissance polyphony",
        url: "https://ocw.mit.edu/courses/21m-011-introduction-to-western-music-fall-2024/pages/week-3-recitation-3b-listening-reading-goetjen/"},
      {title: "Alexander Morgan on timing and suspensions in Renaissance music",
        url: "https://theory.esm.rochester.edu/integral/33-2019/morgan/"},
      {title: "R. O. Morris on melodic movement in sixteenth-century counterpoint",
        url: "https://s9.imslp.org/files/imglnks/usimg/4/4e/IMSLP510385-PMLP827047-Morris_-_Contrapuntal_Technique.pdf#page=47"},
    ],
  },
  minimal: {
    writing:
      "Follow seven eighth notes of vibraphone against three of marimba in Two. The patterns take 21 eighths to line up in the same way. The next bar line arrives much sooner. The piano opens with E, B, and F sharp. Listen for G and E in bar two. Space raises that G by a semitone and adds notes to four shapes. At the end, the piano returns to G natural and lets the last E fall an octave.",
    sound:
      "Shorten the marimba so the ringing metal carries the connection between strokes. Give the acoustic bass enough finger attack to mark an offbeat. Keep the pulse soft enough that the shifting accents can suggest a different downbeat.",
    tryIt:
      "Loop the four piano shapes at the start of Space. Add B to the end of the second, then E to the third. Let the last E of the fourth shape ring through the gap. Count which change you hear first.",
    sources: [
      {title: "Tim Page on the expanding and contracting figures of Philip Glass’s Two Pages",
        url: "https://philipglass.com/recordings/two_pages/"},
      {title: "University of Puget Sound on the changing patterns in Two Pages",
        url: "https://musictheory.pugetsound.edu/mt21c/AdditiveMinimalism.html"},
    ],
  },
  cinematic: {
    writing:
      "Mark the first entrance and last release of the English horn. It disappears for Shelf and Summit. After the crest, Wake allows a full bar to pass before the reed leaps from G to E flat. The descent D, B flat, A, G carries the tune back into the room.",
    sound:
      "Separate the low cello and the horn in register as well as position. Let the upper strings carry intensity without doubling the whole melody in brass. A soft return needs an audible attack against the dying room tail.",
    tryIt:
      "Bring the English horn into the final two bars of Summit in unison with the theme. Compare the first two bars of Wake both ways at the same volume. Decide when you want the listener to recognize the reed.",
    sources: [
      {title: "Philharmonia Orchestra on the English horn and its registers",
        url: "https://philharmonia.co.uk/resources/instruments/cor-anglais/"},
      {title: "Thomas Goss on the limits of orchestral dynamics",
        url: "https://orchestrationonline.com/extreme-dynamics-part-1-realities-limitations/"},
    ],
  },
  bluegrass: {
    writing:
      "Track the high G in Banjo. On a five-string banjo in open G, the short fifth string can keep that note ringing while the fretting hand changes position. Count in threes across eight eighths and hear where the thumb lands on the next roll. In Twin, the mandolin slides up from B flat to B. The fiddle answers before the band stops for the lower banjo pickup.",
    sound:
      "Place the bass on one and three. On two and four the mandolin closes four courses together and lets go quickly. As soon as it takes the break, listen for the flatpicked guitar in the space it left. Solo the banjo and let the first string ring. Hear how the bright attack falls away before the lower tone.",
    tryIt:
      "Turn the first bar of the roll around. Keep the eighths, put the high G in a different slot, and play into the fiddle’s next pickup before deciding which roll to keep.",
    sources: [
      {title: "Smithsonian Folkways on the bluegrass chop",
        url: "https://folkways.si.edu/bluegrass-music-chopping-and-singing-songs-of-sorrow/tools-for-teaching/smithsonian"},
      {title: "Tony Trischka on the five-string banjo and playing in a band",
        url: "https://blog.artistworks.com/talking-banjo-tony-trischka-part-2/"},
      {title: "Jim Woodhouse on how the banjo bridge moves",
        url: "https://euphonics.org/5-4-an-extreme-case-the-banjo/"},
      {title: "David Politzer compares four first-string plucks",
        url: "https://www.its.caltech.edu/~politzer/banjo-ring/inharmonic-partials-banjo-ring.pdf#page=9"},
    ],
  },
  mande: {
    writing:
      "Learn the cycle in Thumbs by singing the lowest line. In Flight the right hand runs above it and then goes quiet for two bars. Listen through that silence for the part of the returning figure that the balafon carries.",
    sound:
      "The three kora lines share one set of 21 strings. There are gaps below the first complete octave. Keep the thumbs close in the stereo image, and give the ringing wood a different attack so the ear can tell the hands apart.",
    tryIt:
      "Take the first run in Flight and stop it one pulse sooner. Keep the thumb going. Enter on the opposite side after the rest and see whether the new flourish finds its way back to the same cycle.",
    sources: [
      {title: "David Racanelli on kumbengo and birimintingo in Mande guitar playing",
        url: "https://journal.iftawm.org/wp-content/uploads/2022/02/Racanelli_AAWM_Vol_2_1.pdf#page=5"},
      {title: "Kora strings, their order, and the incomplete low octave",
        url: "https://www.kora-music.com/e/tonleitern.htm"},
      {title: "Grinnell College on playing the kora",
        url: "https://omeka-s.grinnell.edu/s/MusicalInstruments/item/632"},
    ],
  },
  yaman: {
    writing:
      "From lower Ni, reach across Sa to Re and settle on Ga. Sing the turn through tivra Ma back into Ga. In Three, count the three repetitions of the short closing phrase. Its last Ga belongs on sam, the first beat of the next cycle.",
    sound:
      "Leave space around the bansuri to hear the tanpura strings bloom. Count four groups of four in Gat. Listen for the bend in an open Ge and the stop under the palm on Ke. The bass head rests for the third group while the treble hand carries the beat. This setting tunes Ga and Pa close to a pure major third and fifth over Sa.",
    tryIt:
      "Mute the tabla and sing the last repeated phrase through the downbeat of Sam. Restore both drum parts. If the return surprises you, mark the start of each repetition before changing the notes.",
    sources: [
      {title: "Darbar’s guide to Yaman",
        url: "https://darbar.org/raga/yaman/"},
      {title: "PureTones on the overtones of a tanpura",
        url: "https://puretones.sadharani.com/learn/tanpuraworking-2/"},
      {title: "A study of pitch and intonation in Indian classical singing",
        url: "https://mtg.upf.edu/files/publications/jserra11ismir_icmtuning.pdf#page=1"},
      {title: "George Howlett plays the two hands of the tabla",
        url: "https://ragajunglism.org/ragas/instruments/tabla/"},
    ],
  },
  sizhu: {
    writing:
      "In Thread, follow the erhu’s two long notes in each of the first three bars. The dizi reaches E from F sharp in bar one and from D in bar three. In bar two it circles the first note, B. In Bend the bow connects the pitches with slides and the flute plays a simpler line. Both tell you where the next arrival is.",
    sound:
      "Keep the silk and bamboo close enough to hear one tune. Let the buzz of the flute membrane stand out briefly over the bow. At the end of Wood, let the flute and bow land together. Wait an eighth note, then play two five-stroke pipa wheels on D4. Count four fingers out, thumb back, then let the last thumb stroke ring.",
    tryIt:
      "Write a third route between the two long notes of the second bar in Thread. Give it to the pipa and remove one of the dizi’s turns. Listen for the point at which the line sounds crowded.",
    sources: [
      {title: "The Oxford Handbook of Music in China and the Chinese Diaspora on heterophony",
        url: "https://academic.oup.com/edited-volume/52498/chapter-abstract/421531033"},
      {title: "Hong Kong Education Bureau listening guide to silk and bamboo ensembles",
        url: "https://www.edb.gov.hk/attachment/en/curriculum-development/kla/arts-edu/resources/mus-curri/listening-to-chinese-music-e.pdf#page=57"},
      {title: "Samuel Wong Shengmiao on pipa thumb strokes and five-finger tremolo",
        url: "https://www.atlasensemble.nl/assets/files/instruments/Pipa/Pipa%20by%20Samuel%20Wong%20Shengmiao.pdf#page=13"},
    ],
  },
  samai: {
    writing:
      "Learn the taslim, the four bars that answer each khana. Listen for the quiet return in Whisper. In Sixes, count two groups of three. On the ninth bar the flute joins and the drum keeps the first low stroke but trades the second for an edge stroke. Follow the oud back into ten.",
    sound:
      "In ten, keep the low strokes on one, six, and seven distinct from the answers on four and eight. In First listen to the last run of D’s. The risha, or pick, turns around after every stroke. The three melody parts share one measured Hijaz tuning.",
    tryIt:
      "Play First slowly with the drum muted. Change the tuning of oud, flute, and violin together. Listen for the width of the step from the second degree to the third before comparing the sixth.",
    sources: [
      {title: "MaqamWorld on the sama‘i and its returning section",
        url: "https://www.maqamworld.com/en/form/ottoman.php"},
      {title: "MaqamWorld on the ten beats of sama‘i thaqil",
        url: "https://maqamworld.com/en/iqaa/samai_thaqil.php"},
      {title: "Hijaz intervals measured from one qanun player, table 11",
        url: "https://squ.elsevierpure.com/ws/portalfiles/portal/134416786/10.12975-rastmd.20261425-5923425.pdf#page=24"},
      {title: "The 6/8 fourth khana in Ibrahim al-Aryan’s Sama‘i Bayati",
        url: "https://www.arabicmusicalscores.com/wp-content/uploads/2018/06/SamaiiBayat_Aryan_ArabicMusicalScores.pdf#page=2"},
      {title: "MaqamWorld on Yuruk Semai in 6/8",
        url: "https://maqamworld.com/en/iqaa/yuruk_semai.php"},
      {title: "Seifed-Din Abdoun on the two drum patterns in six, diagram on page 212",
        url: "https://api.drum.lib.umd.edu/server/api/core/bitstreams/1a600bdd-0c89-4100-aad9-7c487a383960/content#page=226"},
      {title: "Khyam Allami on oud technique and tremolo",
        url: "https://www.open-access.bcu.ac.uk/14036/1/Khyam%20Allami_PhD%20Thesis%20Published_Final%20Version_Submitted%2012%204%2022_Final%20Award%2018%2010%2022.pdf#page=166"},
    ],
  },
  kopanitsa: {
    writing:
      "Walk two, two, three, two, two. In Crown the clarinet fits a quick turn into the long middle step while the accordion holds. Keep walking, then tap the bass line in Chase. The five steps fit inside three larger beats of four, three, and four eighths.",
    sound:
      "Keep the low drum short and the mandolin light on the upstroke. In Chase the accordion gives the tune to the clarinet and moves down. Listen for the two players to come together at the end of the phrase.",
    tryIt:
      "Count eleven eighths over the bass. Remove the clarinet turn in the first bar of Crown and put it back at half speed. Check that its first accent lands with the accordion on the fifth eighth.",
    sources: [
      {title: "Kalin Kirilov on dance meters and larger beat groups, table 2",
        url: "https://journal.iftawm.org/wp-content/uploads/2022/02/Kirilov_AAWM_Vol_9_1.pdf#page=6"},
      {title: "University of British Columbia listening guide to Bulgarian meter",
        url: "https://musiccycles.arts.ubc.ca/files/2021/08/Bulgarian-Meter-5.pdf#page=1"},
    ],
  },
  klezmer: {
    writing:
      "Sing the climb from E flat to F sharp in A and listen for it as part of the return to D. In Lift the clarinet briefly breaks away above the fiddle in bar seven. A short interruption of the tone makes the next held note sound longer.",
    sound:
      "Let the bass walk under the weak-beat accordion strokes. Keep the cuts in the reed audible through the room. The fiddle can hold the tune while the clarinet breathes, then step into its register on the next strain.",
    tryIt:
      "In Lift, replace the quick high note of bar seven with the fiddle’s longer tone. Restore the break and compare the two approaches to the last E flat at dancing speed.",
    sources: [
      {title: "YIVO Encyclopedia on repertory and the changing klezmer ensemble",
        url: "https://encyclopedia.yivo.org/article/2200"},
      {title: "KlezCalifornia’s selection of fiddle and clarinet lessons",
        url: "https://klezcalifornia.org/klezmer-style-links/"},
    ],
  },
  tango: {
    writing:
      "Listen to the last eighth of bar two in Arrastre. The bass starts below A and slides into the downbeat while the piano marks the beat above it. Carry that forward motion into Marcato, then compare the anticipations in Syncopa.",
    sound:
      "Separate two bandoneons across the piano. In Song, withdraw the second set of bellows and slow to 106. The violins can sustain across the beat without another instrument marking every subdivision. Reserve the quickest reed work for Variation.",
    tryIt:
      "Keep the bass pickup in place and shorten its slide from 65 milliseconds to 15. Then remove the pickup. Compare where the downbeat seems to begin against the piano.",
    sources: [
      {title: "Guido Ferrante on marcato and syncopation in tango",
        url: "https://ojs.aamusicologia.ar/index.php/ram/es/article/download/471/534#page=9"},
      {title: "Oxford University Press on the instruments and history of Argentine tango",
        url: "https://blog.oup.com/2016/05/ten-things-you-didnt-know-about-argentine-tango-music/"},
    ],
  },
  huayno: {
    writing:
      "Find the long, short, short figure under the quena. In Call, the high phrase leans on the upper tonic and falls back through the seventh. At Fuga the same family of turns comes back in shorter notes at 111 beats per minute. Listen for the change in the strumming beneath it.",
    sound:
      "Separate the dry thud of the low guitar from the paired charango strings. On selected downbeats a lower note brings an octave partner with it. Leave those strings ringing while the quena breathes.",
    tryIt:
      "Hold Fuga at the opening tempo. Mute the charango and bring it back halfway through. Try to make the second half gather speed with the pick strokes alone.",
    sources: [
      {title: "Ohio State Center for Latin American Studies on Andean instruments and huayno",
        url: "https://clas.osu.edu/andean-music-teacher-guide"},
      {title: "Universidad Nacional de La Plata on the charango’s paired strings",
        url: "https://sedici.unlp.edu.ar/bitstream/handle/10915/73952/Documento_completo.pdf-PDFA.pdf?isAllowed=y&sequence=1#page=40"},
    ],
  },
  flamenco: {
    writing:
      "Keep counting past the cadence. In Melody the bass moves A, G, F, E and arrives on ten. In Falseta a G natural belongs to the passing G chord. Save the G sharp for E. Count eleven and twelve before starting the next cycle.",
    sound:
      "The thumb, brush, and tune share one guitar. In Compas, fret the fourth string at the third fret and the third string at the first. Let B and high E ring open. Hear the F rub against the low E on count three.",
    tryIt:
      "In Palmas, solo the claps on the right. Count three, six, eight, ten, and twelve. Bring in the hands on the left. They slip between beats. Where can you leave out an offbeat and keep the drive?",
    sources: [
      {title: "Óscar Herrero on writing and counting flamenco",
        url: "https://www.oscarherrero.info/Documentos/Musical%20notation%20in%20flamenco.pdf#page=1"},
      {title: "Peter Manuel on soleá in E and its twelve-beat compás",
        url: "https://jjs.libraries.rutgers.edu/index.php/jjs/article/download/113/89#page=8"},
      {title: "Flamenco Explained on open strings and por arriba voicings",
        url: "https://flamencoexplained.com/education/the-complete-guide-to-flamenco-guitar-chords/"},
      {title: "Bernat Jiménez de Cisneros Puig on offbeat claps in soleá",
        url: "https://ddd.uab.cat/pub/tesis/2020/hdl_10803_669363/bjdcp1de1.pdf#page=188"},
    ],
  },
  gospel: {
    writing:
      "Follow the lead and the answering voices through Vamp, Lift, and Higher. Each two-bar exchange keeps its identity while the backing changes. At the end of Lift, the bass and a new chord set up the semitone rise from A flat to A. Sing the top line across that turn.",
    sound:
      "The saxophone stands in for the caller. Give the choir a more open vowel on the response and let the organ connect the piano’s attacks. The four large pulses in 12/8 leave space for pickups within each beat.",
    tryIt:
      "Loop the final exchange of Lift and the first of Higher. Hold the organ back until the choir answers in the new key. Compare that entrance with a swell through the change.",
    sources: [
      {title: "Braxton Shelley on the form, repetition, and purpose of the gospel vamp",
        url: "https://online.ucpress.edu/jams/article/72/1/181/109694/Analyzing-Gospel"},
      {title: "Matthew A. Williams on gospel 12/8 in R&B recordings",
        url: "https://research-information.bris.ac.uk/ws/portalfiles/portal/339663694/Sacred_Secular_Gospel_Pop_Crossovers_by_Dr._Matthew_A._Williams.pdf#page=129"},
    ],
  },
  blues: {
    writing:
      "In Question, count four bars twice and follow the last four through the turn. The guitar leaves most of bars three and four to the harmonica. A related call starts up on IV. Stop keeps the quick change of chord but takes the moving accompaniment away.",
    sound:
      "Keep the fifths and sixths under the lead guitar. Draw on holes four and five of a D harmonica to shake between E and G. In Reply, listen to the quiet snare strokes that join the ride between the backbeats.",
    tryIt:
      "Start the harp an eighth later in the second bar. Give that space back by shortening its last note in bar four. Decide whether it sounds like an answer or a new phrase.",
    sources: [
      {title: "Open Music Theory on twelve-bar blues and the turnaround",
        url: "https://openmusictheory.github.io/popRockHarmony-blues.html"},
      {title: "Chicago shuffle on rhythm guitar",
        url: "https://www.guitarworld.com/lessons/chicago-blues-shuffle"},
      {title: "Smithsonian Folkways, Tony Glover’s blues harmonica lesson",
        url: "https://folkways.si.edu/tony-little-sun-glover/blues-harp-an-instruction-method-for-playing-the-blues-harmonica/music/album/smithsonian"},
      {title: "David Barrett on the four and five draw shake",
        url: "https://www.bluesharmonica.com/davids_tip_day_more_consistent_shakes_part_1_mechanics_good_shake"},
      {title: "Suzuki’s note chart for a D harmonica",
        url: "https://suzuki-harmonicas.com/images/PDF_files/SuzukiHarmonicaChart.pdf#page=4"},
      {title: "Percussive Arts Society on the Chicago shuffle",
        url: "https://pas.org/pasic/wp-content/uploads/2024/11/Drumset-Training-Resource-2024.pdf#page=15"},
    ],
  },
  secondline: {
    writing:
      "Follow the big drum from the first bar of Street into Head. Count the first measure in eighths. The drum hits one, the and of two, and the and of three. The snare turns around those strokes. It opens Drums alone for two bars. The big drum joins for the next two while the horns rest.",
    sound:
      "Put the low drum and the snare on different sides of the listener. Let a short bell stroke cover some of the cymbal replies. When the tuba comes forward, keep the other low notes brief enough to hear the shape of its pickup.",
    tryIt:
      "Keep the snare in Head and put the first bass drum bar from Street underneath it. Restore the displaced hits one at a time and listen for the moment the brass begins to pull forward.",
    sources: [
      {title: "Ethnomusicology Review on second line, jazz, and the New Orleans beat",
        url: "https://ethnomusicologyreview.ucla.edu/journal/volume/18/piece/699"},
      {title: "A Closer Walk on Idris Muhammad’s approach to rhythm",
        url: "https://acloserwalknola.com/places/idris-muhammads-apartment/"},
    ],
  },
  metal: {
    writing:
      "Sing the rhythm of one low E before adding a pitch. In Charge the left guitar keeps the gallop while the right opens out. In the fourth bar, G and D give way to F and C. Listen for bar three of the lead in Open. It comes back as the first bar of Solo. Keep its slides and the short last note when you change the chords underneath. In Lock both hands move up a fret together.",
    sound:
      "Let the low E and the B above it drive one amp together. In Open the left guitar keeps a palm on the strings at left.palm:57 while the right lifts to right.palm:7. The kick sits under the short strokes, and one open chord can ring across two of them. Follow the drums through Sprint. A roll ends the first four bars. The drummer lifts both sticks at the next turn, then comes down the toms into a snare accent.",
    tryIt:
      "Solo the right guitar in Open and change right.palm:7 to right.palm:90. Put the left side back in. Listen for the sustained fifths that drop out when both hands mute, then bring the kick back.",
    sources: [
      {title: "Guitar World on picking the gallop and reverse gallop",
        url: "https://www.guitarworld.com/lessons/techniques/gallop-guitar"},
      {title: "Guitar World on thrash rhythm guitar, tone, and muting",
        url: "https://www.guitarworld.com/lessons/how-to-play-thrash-metal"},
      {title: "Jan-Peter Herbst on distortion, heaviness, and guitar chords",
        url: "https://eprints.hud.ac.uk/id/eprint/33381/1/Herbst_Heaviness_accepted%20version.pdf#page=5"},
    ],
  },
  garage: {
    writing:
      "Count the snare on two and four in Step. The first kick after the downbeat comes one sixteenth before three. In bar two that kick moves earlier. Sing the chopped line against that changing space while keeping the backbeat fixed.",
    sound:
      "Swing the small divisions, leave the kick short, and let the sub hold the longer note. A vowel extends through the dotted echo. In Switch, the higher vowel comes in late enough for the electric piano to establish the harmony.",
    tryIt:
      "Mute the sub. Move the second kick in bar one onto beat three and bring the sub back. Compare how much room the first low note has to turn around before the snare.",
    sources: [
      {title: "Attack Magazine breaks down a UK garage beat",
        url: "https://www.attackmagazine.com/technique/beat-dissected/uk-garage/"},
      {title: "5 Magazine on Todd Edwards and chopped voices in UK garage",
        url: "https://5mag.net/features/todd-edwards-x-uk-garage/"},
    ],
  },
  footwork: {
    writing:
      "Tap once on three through Grid. The clap stays there while the bass drum runs in threes against a voice cut in sixteenths. In the second bar the voice moves onto the same three-part grid. Triples removes it and leaves the change in the drums.",
    sound:
      "Keep the 808 tail short where two kicks touch, then let a low note ring under a gap. Hollow gives the voice the floor without the clap. When the drum returns, test how well you kept its place.",
    tryIt:
      "Move only the first vocal cell onto triplets. Count through the cut back to straight sixteenths. Try the same edit with the clap muted, then restore it to check the landing.",
    sources: [
      {title: "Mixmag’s oral history of Chicago footwork and its dancers",
        url: "https://mixmag.net/feature/chicago-footwork-crossed-the-globe-london-160-bpm-unity-dancers-djs-interviews"},
      {title: "RP Boo on building tracks for dancers",
        url: "https://www.powmag.net/p/the-origins-of-footwork-an-interview-with-rp-boo"},
      {title: "The Quietus interviews DJ Rashad",
        url: "https://thequietus.com/interviews/dj-rashad-interview"},
    ],
  },
  amapiano: {
    writing:
      "Begin with four straight shaker strokes to a beat. Make the second almost disappear and let the last two climb back to the accent. In Step the bass glides from F to C, then from low E to the E above it. Save the long break in that line for the sax solo.",
    sound:
      "At Market, listen for which hand keeps its place while the log drum takes over. The electric piano repeats the Step voicings. The bass starts with space between the hits and builds to a run through F, E, and D. The guitar waits until halfway through Circle to come back.",
    tryIt:
      "Loop the first two bars of Step. Switch to B on the downbeat and listen for the two empty beats. On small speakers follow the knock on the octave. On headphones follow the slide underneath it.",
    sources: [
      {title: "Dion Malcolm Eaby-Lomas on the shaker and log drum in Langa",
        url: "https://open.uct.ac.za/server/api/core/bitstreams/6e9ea7ba-2251-4e59-8d0b-33e95e18d008/content#page=42"},
      {title: "Kelvin Momo on jazz and choosing instruments with collaborators",
        url: "https://iol.co.za/entertainment/music/local/2022-12-11-kelvin-momo-on-his-new-album-my-main-goal-on-this-new-project-is-to-produce-a-more-mature-sound/"},
      {title: "Image-Line on how Kabza De Small layers rhythms in FL Studio",
        url: "https://www.image-line.com/artists/kabza-de-small"},
    ],
  },
  highlife: {
    writing:
      "Sing “Save me a seat” to D, B, A, and G at the start of Call. Drop the line an octave in Answer. In Hold, give the bass four sixteenths, leave beat two empty, and walk back down. Carry that rhythm into the second tune. In Pass, the high guitar ends the tune’s four notes on F sharp over B minor. At Tag, let the bass sing the first tune.",
    sound:
      "In the first bar of Call, the nylon player’s thumb meets the bell after beats two, three, and four. The forefinger answers each time, a sixteenth later. Pan the answering electric guitar to the right. Use a short room so the conga taps come through between the plucks.",
    tryIt:
      "Loop the first bar of Call. Tap the bell and sing B, F, and C after each tap. Move those three notes of the picking part a sixteenth earlier. How does the accent change when both fingers land together?",
    sources: [
      {title: "Mark Millas Coffie on highlife guitar and percussion patterns",
        url: "https://www.ajhssr.com/wp-content/uploads/2020/01/C20411829.pdf#page=9"},
      {title: "Nathaniel Braddock on the thumb and forefinger in Ghanaian guitar music",
        url: "https://dl.tufts.edu/concern/pdfs/m613nc160"},
      {title: "John Collins on guitars playing off each other",
        url: "https://accradotalttours.wordpress.com/2013/04/24/john-collins-digging-ghanas-sonic-gold-part-1/"},
      {title: "Ebo Taylor on moving between minor and major",
        url: "https://afropop.org/articles/ebo-taylor-part-1-highlife-and-afro-funk"},
      {title: "Ernest Owusu-Poku on Francis Kwakye’s mixes at the Ghana Film Studio",
        url: "https://www.cambridge.org/core/journals/popular-music/article/ghanaian-highlife-sound-recordings-of-the-1970s-the-legacy-of-francis-kwakye-and-the-ghana-film-studio/CC4AE025388AA3CA6ED5CCEC9C99AB4D"},
    ],
  },
};
