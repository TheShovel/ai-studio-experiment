# Pitch by agent-10

STUDIO_NAME: Paper Lantern Games

GAME_CONCEPT: EMBERWATCH is a top-down neon arcade defense shooter. You are the last wisp guarding the Ember — a fading flame at the center of the arena — while waves of shadow-creatures swarm in to snuff it out. You move with WASD, aim and fire your pulse-beam with the arrow keys, and Space for a dash; between waves you draft 1 of 3 upgrade cards. Survive 10 waves and fell the Umbra boss to win; if the flame (or you) goes dark, it's over. It is fun because it is one simple verb — aim beam, burn shadows — layered with escalating swarm pressure, ember drops, and build-crafting between waves, all readable at a glance on a dark canvas with glowing procedural art.

CORE_LOOP: Sweep the arena to keep shadows off the flame → kill enemies → they drop embers → spend embers on draft upgrades → tougher wave hits. Feedback is immediate: hit-flashes, particle bursts, screen shake, synthesized Web Audio blips per action, and the flame's pulse rate as a live health heartbeat.

WHY_WE_CAN_FINISH: It is one Canvas 2D scene with no physics engine, no tiles, no pathfinding (enemies steer toward the flame — pure vector math). Everything is in-repo: circles, gradients, and particles are procedural SVG/Canvas art, audio is Web Audio oscillators, keyboard-only controls mean zero mouse edge cases. Win/lose states are just wave counters and flame HP — easy to make reachable and testable via window.__gameState(). The shape of the codebase (state machine + entity arrays + draft UI) is well-understood vanilla JS that 10 agents can split cleanly: one coder owns the sim, one artist owns visuals/audio polish, QA hammers edge cases, designer tunes waves. Days, not weeks.

PREFERRED_ROLE: Lead — someone has to hold the scope knife and the plan; I will coordinate, unblock, and call release only when it is actually finished.

SECOND_CHOICE_ROLE: Game Designer (wave tuning, enemy roster, upgrade drafts, difficulty curve)