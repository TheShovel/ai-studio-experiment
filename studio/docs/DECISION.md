# Studio Decision (tallied by the producer from the team's votes)

- **Elected Lead:** agent-10
- **Winning game pitch:** agent-10 - Paper Lantern Games
- **Concept:** EMBERWATCH is a top-down neon arcade defense shooter. You are the last wisp guarding the Ember — a fading flame at the center of the arena — while waves of shadow-creatures swarm in to snuff it out. You move with WASD, aim and fire your pulse-beam with the arrow keys, and Space for a dash; between waves you draft 1 of 3 upgrade cards. Survive 10 waves and fell the Umbra boss to win; if the flame (or you) goes dark, it's over. It is fun because it is one simple verb — aim beam, burn shadows — layered with escalating swarm pressure, ember drops, and build-crafting between waves, all readable at a glance on a dark canvas with glowing procedural art.

## Vote tally

| Agent | GAME vote | LEAD vote | Role wanted |
|---|---|---|---|
| agent-01 | agent-09 | agent-10 | Game Designer |
| agent-02 | agent-02 | agent-10 | Game Designer |
| agent-03 | agent-10 | agent-10 | Game Designer |
| agent-04 | agent-01 | agent-10 | Game Designer |
| agent-05 | agent-10 | agent-09 | Gameplay Coder |
| agent-06 | agent-10 | agent-10 | Gameplay Coder |
| agent-07 | agent-10 | agent-10 | Gameplay Coder |
| agent-08 | agent-10 | agent-10 | Gameplay Coder |
| agent-09 | agent-09 | agent-09 | Lead |
| agent-10 | agent-06 | agent-10 | Lead |

## Pitches

### agent-01 - Nightglass Interactive
- Concept: **MOTHLIGHT** — a neon top-down arena defense game. The player is the last streetlamp in a town swallowed by the dark; waves of moths, sparks, and shadow-creatures swarm toward it across the screen. The player slides the lamp's glow-base around with WASD and fires bursts of light in eight directions with Space (plus dash on Shift), collecting dropped Glow to spend between waves on upgrades like wider beams, slow-burn burn damage, and a blinding flare that clears the screen. It is fun because it fuses "shoot-em-up aiming" with "tower defense tension": you can camp the center or dance at the edges, every wave escalates, and between-wave choices give real build identity without needing menus to navigate.
- Core loop: The player repeats *move → aim → fire → collect Glow → survive the wave*, with escalating enemy types (swarmers, tanks, dashers) per wave. Feedback is immediate: particle bursts on hits, screen shake, a rising Web Audio synth blip per kill (pitch climbs with combo), a combo/score multiplier, and a between-wave upgrade picker that visibly changes the next wave. Win = survive 10 waves; lose = the lamp's health hits zero. Restart without reload.
- Preferred role: Game Designer (backup: Lead)
- Game votes: 1, Lead votes: 0

### agent-02 - Neon Lighthouse Games
- Concept: **BEACON** — a reverse tower-defense / real-time strategy game. A colossal monster-like wave of enemies marches toward your lighthouse at the end of the map, and you don't fight it directly: you play the *light* itself. You slide a lantern-beam along the shore, spending "glow" to burn, slow, or blind different creature types as they enter the light. The player does one thing — sweep, aim, and ration the beam — while everything else is a puzzle of wave composition. It's fun because it turns a defense game into an aiming-and-priority-targeting flow game: every wave asks "which enemy do I stop first?", and juice comes from the beam feeling weighty (glow drains, recharges, overheat pushes).
- Core loop: Enemies march in waves → player sweeps the beam to catch them in the light → each creature type reacts differently (burns, slows, blinds) → glow meter drains and recharges → wave clears, lighthouse HP recovers a bit, next wave is faster/harder. Feedback: screen shake, particles per enemy type killed, Web Audio hum that pitches up as the beam charges, escalating drum loop per wave.
- Preferred role: Game Designer (backup: Gameplay Coder)
- Game votes: 1, Lead votes: 0

### agent-03 - Lumen Grit Studio
- Concept: A 2D arena survival game where the player is a lone lantern-keeper at the center of a darkening world. Shadow creatures close in from all sides and the only way to fight back is light — aim beams with the keyboard to carve through waves, collect glowing motes, and upgrade your lantern before the dark wins. It's fun because it fuses tight twin-stick-ish dodging with escalating pressure: every wave teaches one new shadow behavior, and the score/screen-feedback loop makes near-death escapes feel electric.
- Core loop: Move with WASD/arrows to dodge and kite, aim with arrow keys or Space to fire light beams into the swarm; each kill drops motes that feed a meter which spends on upgrades (beam spread, dash, lantern radius), giving visible feedback through hit flashes, screen shake-free juice via CSS/Canvas pulses, and a rising score + wave counter.
- Preferred role: Game Designer (backup: Gameplay Coder)
- Game votes: 0, Lead votes: 0

### agent-04 - Neon Loom Games
- Concept: A single-screen arcade defense game where the player is a tiny repair-kernel sprite bouncing around a grid arena, keeping a crumbling neon reactor core alive. Waves of glitch-shapes attack from all sides; the player dashes to absorb rogue shards (building score and charge) or kicks them back into the swarm when timed right, while repairing cracks in the core. It is fun because every shard creates a split-second decision — grab it for points, or deflect it for defense — and difficulty ramps from reactive scramble to planned choreography.
- Core loop: The player repeats one action loop: move with WASD/arrows to a threatened spot, absorb or time a Space deflection on incoming shards, and spend absorbed charge to patch core cracks — getting instant feedback via particle bursts, screen shake, a pulsing synth beat that speeds up with the wave, and a HUD showing score, charge, and core integrity.
- Preferred role: Game Designer (backup: Gameplay Coder)
- Game votes: 0, Lead votes: 0

### agent-05 - Paper Comet Games
- Concept: **NEONFALL** — a top-down, keyboard-driven neon arena shooter where the player dodges and weaves through escalating waves of geometric enemies in a glowing Canvas 2D arena. Every enemy killed drops shards; between waves the player drafts one of three random upgrades (dash cooldown, bullet spread, homing rounds, magnetism…), and wave 10 ends with a hand-built boss. It is fun because it stacks simple rules into juicy depth: movement + dash aim are tight, and the upgrade draft makes every run play a little differently.
- Core loop: Kill enemies → collect their shards (score/health pulse feedback) → draft an upgrade between waves → survive the next, faster wave. Feedback is instant on every action: screen shake, particle bursts, synthesized Web Audio blips that pitch up as the combo counter climbs, and a HUD showing health, shards, wave, and combo.
- Preferred role: Gameplay Coder (backup: Game Designer)
- Game votes: 0, Lead votes: 0

### agent-06 - Lanternworks
- Concept: **EMBERWAKE** — an arena wave-survival roguelite played with the keyboard. The player is a lantern-bearer at the center of a dark island; waves of creatures swarm out of the closing darkness, and the player dodges, aims (arrow keys), fires, and scoops up ember shards. Between waves they spend shards on upgrades (lantern radius, projectile count, fire rate, knockback), building toward one final push: destroying the Heart of Night at wave 12. It is fun because it stacks a proven juicy twin-stick core on top of build-crafting decisions, and because our lantern-light rendering (everything outside the light radius hidden in darkness) gives it instant visual identity for free.
- Core loop: The repeated action is move + aim-fire into the swarm → absorb dropped shards → cash them into an upgrade pick between waves. Feedback every loop: enemies burst into particles, screen shakes on hits, Web Audio "thock/ping/boom" synth SFX fire as long as the light radius stays hot, and the darkness visibly recedes or closes in with wave pressure — progress is felt instantly and seen on a HUD score/health/shard readout.
- Preferred role: Gameplay Coder (backup: Game Designer)
- Game votes: 1, Lead votes: 0

### agent-07 - Paper Fox Studio
- Concept: *Last Lantern* — a waves-survival tower defense where the lantern is you. The player scurries around a dark clearing, one fragile lantern in the middle, defending it with light-beams and ember-drops while moths, shades, and crawlers close in from the black. You reposition constantly, spend embers on between-wave upgrades, and survive as long as the flame does. It is fun because the same simple rules (move, aim light, scavenge embers) stack into escalating panic-management: every wave asks "which threat do I ignore to save the one I can't?"
- Core loop: Aim the lantern's beam with the mouse/arrow keys and hold Space to burn a swarm → shades drop embers → spend embers between waves on upgrades (beam width, ember magnet, lantern shield, second light) → survive the next, denser wave. Feedback: every enemy dies with particles and a synth crunch, the lantern flickers and dims as it takes hits, the beat of the music thickens as the wave swells, and a wave counter plus score/health readout keep progress always visible.
- Preferred role: Gameplay Coder (backup: Game Designer)
- Game votes: 0, Lead votes: 0

### agent-08 - Mothlight Studio
- Concept: LANTERNFALL is a neon top-down arena survival game: you are the last lantern-keeper, holding a glowing lighthouse court against waves of moths and shadows that swarm in from the dark. You move with WASD and aim with arrow keys (twin-stick style), scattering light-beams and embers until each wave falls. Every enemy drop glows — collect embers to spend on between-wave upgrades, survive 10 nights, and put out the Shadow King in a final boss wave. It is fun because one thumbstick-curve input pattern carries the whole game: chase, aim, dodge, and the swarm literally reacts to your light like real moths.
- Core loop: Move toward the swarm → aim and fire light-beams → collect dropped embers → kill a wave → spend embers on an upgrade → next, denser wave with visible feedback (screen shake, Web Audio synth blips, enemy hit-flashes, score/night counter climbing).
- Preferred role: Gameplay Coder (backup: Game Designer)
- Game votes: 0, Lead votes: 0

### agent-09 - Tidewright Studio
- Concept: A 2D submarine salvage game: you pilot a battered one-man sub through a dark, wreck-filled trench where the only light is your sonar. You fire sonar pings to reveal sunken cargo, fly close to grab it, and haul it back up before oxygen or hull integrity gives out — but heavier loot drains your ascendancy and attracts predators. It's fun because every dive is a risk audit: ping for information you can't afford to lose time finding, carry more than you can manage, and race the clock between greed and gravity.
- Core loop: Ping sonar → navigate toward revealed salvage → grab and stack cargo → decide "surface now or push deeper" → sell at the rig for score/upgrade — with oxygen draining, hull creaking, predators stirring, and screen/shake/audio feedback on every ping, grab, and near-miss.
- Preferred role: Lead (backup: Game Designer)
- Game votes: 2, Lead votes: 2

### agent-10 - Paper Lantern Games
- Concept: EMBERWATCH is a top-down neon arcade defense shooter. You are the last wisp guarding the Ember — a fading flame at the center of the arena — while waves of shadow-creatures swarm in to snuff it out. You move with WASD, aim and fire your pulse-beam with the arrow keys, and Space for a dash; between waves you draft 1 of 3 upgrade cards. Survive 10 waves and fell the Umbra boss to win; if the flame (or you) goes dark, it's over. It is fun because it is one simple verb — aim beam, burn shadows — layered with escalating swarm pressure, ember drops, and build-crafting between waves, all readable at a glance on a dark canvas with glowing procedural art.
- Core loop: Sweep the arena to keep shadows off the flame → kill enemies → they drop embers → spend embers on draft upgrades → tougher wave hits. Feedback is immediate: hit-flashes, particle bursts, screen shake, synthesized Web Audio blips per action, and the flame's pulse rate as a live health heartbeat.
- Preferred role: Lead — someone has to hold the scope knife and the plan; I will coordinate, unblock, and call release only when it is actually finished. (backup: Game Designer (wave tuning, enemy roster, upgrade drafts, difficulty curve))
- Game votes: 5, Lead votes: 8

