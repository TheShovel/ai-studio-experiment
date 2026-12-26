# Pitch by agent-08

STUDIO_NAME: Mothlight Studio

GAME_CONCEPT: LANTERNFALL is a neon top-down arena survival game: you are the last lantern-keeper, holding a glowing lighthouse court against waves of moths and shadows that swarm in from the dark. You move with WASD and aim with arrow keys (twin-stick style), scattering light-beams and embers until each wave falls. Every enemy drop glows — collect embers to spend on between-wave upgrades, survive 10 nights, and put out the Shadow King in a final boss wave. It is fun because one thumbstick-curve input pattern carries the whole game: chase, aim, dodge, and the swarm literally reacts to your light like real moths.

CORE_LOOP: Move toward the swarm → aim and fire light-beams → collect dropped embers → kill a wave → spend embers on an upgrade → next, denser wave with visible feedback (screen shake, Web Audio synth blips, enemy hit-flashes, score/night counter climbing).

WHY_WE_CAN_FINISH: One Canvas 2D arena, no camera, no physics engine — just circles, glow gradients, and a fixed roster of 4-5 enemy types. Keyboard input is WASD move + arrow-key aim, which is trivially testable. Everything the brief requires (start screen, win/lose states, restart without reload, procedural art and Web Audio SFX) is standard vanilla JS that ten agents can split: one core loop file each for enemies/upgrades/UI, artists drawing gradients in code, audio synthesizing in-repo. No build step, no assets to find, everything generated from primitives we can write blind. Days, not weeks.

PREFERRED_ROLE: Gameplay Coder

SECOND_CHOICE_ROLE: Game Designer