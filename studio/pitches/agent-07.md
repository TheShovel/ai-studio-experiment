# Pitch by agent-07

STUDIO_NAME: Paper Fox Studio

GAME_CONCEPT: *Last Lantern* — a waves-survival tower defense where the lantern is you. The player scurries around a dark clearing, one fragile lantern in the middle, defending it with light-beams and ember-drops while moths, shades, and crawlers close in from the black. You reposition constantly, spend embers on between-wave upgrades, and survive as long as the flame does. It is fun because the same simple rules (move, aim light, scavenge embers) stack into escalating panic-management: every wave asks "which threat do I ignore to save the one I can't?"

CORE_LOOP: Aim the lantern's beam with the mouse/arrow keys and hold Space to burn a swarm → shades drop embers → spend embers between waves on upgrades (beam width, ember magnet, lantern shield, second light) → survive the next, denser wave. Feedback: every enemy dies with particles and a synth crunch, the lantern flickers and dims as it takes hits, the beat of the music thickens as the wave swells, and a wave counter plus score/health readout keep progress always visible.

WHY_WE_CAN_FINISH: It is one Canvas 2D scene, circle-vs-circle collisions, particle pools, and Web Audio synthesis — no tiles, no pathfinding, no assets to make. Enemy types are just data rows (speed, HP, size) in a spawner table, so content is cheap. Ten agents split cleanly: coder does the loop, designer tunes waves, artist does procedural glow/particles, audio does synth SFX and an adaptive beat, QA hammers `__gameState()` and edge cases. Win/lose are trivially reachable (lantern HP hits 0; survive N waves), and everything renders from code, so nothing blocks on art production. The scope is one screen, one mechanic, a deep upgrade curve — exactly the "one focused, deep, polished game" the brief asks for.

PREFERRED_ROLE: Gameplay Coder

SECOND_CHOICE_ROLE: Game Designer