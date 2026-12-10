# Audio

CONFLUENCE makes all of its sound in the browser. There are no audio files, no recordings and nothing to licence (decisions H-47, I-57).

The code is in `src/client/lib/sfx.ts` (the engine), `audioPrefs.ts` (settings), `announcer.ts` (the narrator's lines) and `src/client/play/roundSummary.ts` (which cue a resolved turn gets).

## Channels and settings

| Channel | Default  | What it is                     |
| ------- | -------- | ------------------------------ |
| Music   | on, 35 % | Generative ambient score       |
| Effects | on, 70 % | Interface and gameplay cues    |
| Voice   | on, 80 % | Narrator for important moments |

There is also a master mute. The speaker button in every header toggles the master mute; the sliders button next to it opens the sound settings. Settings are kept per browser (`confluence.audio.v2`). The old effects switch carries over.

Nothing plays until the first tap or key press, because browsers block audio before that. Sound pauses while the tab is hidden and resumes on the next tap.

## Music

The music is generated bar by bar in D Dorian at 66 bpm. It has four layers:

- a low drone on D and A through a slowly breathing filter;
- slow string chords (i – VII – IV – v – i – III – VII – i), two bars each;
- a plucked lyre that improvises over the chords, mostly on chord tones, with no leaps over an octave;
- a soft frame drum, heard during a match and faded out on menus and in the lobby.

Because the music is generated live, there is no loop point to hear. It keeps playing across screen changes; only the drum layer follows the screen.

## Effects

| Moment                                           | Cue                                            |
| ------------------------------------------------ | ---------------------------------------------- |
| Button                                           | `tap`                                          |
| Dialog or panel opens / closes                   | `open` / `close`                               |
| Territory chosen                                 | `select`                                       |
| CONQUER confirmed / ATTACK / FORTIFY / REINFORCE | `confirm` / `attack` / `fortify` / `reinforce` |
| Order cancelled or cleared                       | `cancel`                                       |
| Lock / unlock                                    | `lock` / `unlock`                              |
| Last 5 seconds                                   | `tick` each second                             |
| Planning starts                                  | `phase`; `event` too if the turn has an event  |
| A turn resolves                                  | `resolve`, then one outcome cue (below)        |
| Victory / defeat                                 | `victory` / `defeat`                           |
| Rematch                                          | `rematch`                                      |

A turn's outcome plays **one** cue, chosen in this order:

1. CORE taken, lost, or taken by a rival;
2. Hold progress or the CORE attacked;
3. mission complete;
4. captures, then losses, defences and failed attacks;
5. reinforcements and fortifications.

Bursts of more than four cues inside a quarter of a second are thinned out.

## Narrator

The narrator speaks short original lines through the device's own speech voices (`speechSynthesis`), preferring a British English voice. It sounds different on every device, and some browsers have no voices; the settings say so.

| Category                                                 | When                 | Priority |
| -------------------------------------------------------- | -------------------- | -------- |
| CORE taken, lost, or taken by a rival; victory; defeat   | resolution, results  | 3        |
| Hold progress, CORE under attack, mission, capture, loss | resolution           | 2        |
| Defence, failed attack, event announced                  | resolution, planning | 1        |

Only one line plays at a time. A higher-priority line interrupts a lower one; an equal or lower one is dropped. Ordinary lines keep at least 2.5 seconds apart. Lines of one kind rotate, so the same words never come twice in a row.

**What exists:** the event system, the line catalogue and spoken output through device voices.

**What is not included:** recorded voice actors. To add recordings later, replace `Voice.say` in `sfx.ts` with playback of files keyed by line kind. The priority and no-overlap rules stay the same.
