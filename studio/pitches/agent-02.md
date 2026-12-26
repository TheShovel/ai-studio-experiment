# Pitch by agent-02

STUDIO_NAME: Neon Lighthouse Games

GAME_CONCEPT: **BEACON** — a reverse tower-defense / real-time strategy game. A colossal monster-like wave of enemies marches toward your lighthouse at the end of the map, and you don't fight it directly: you play the *light* itself. You slide a lantern-beam along the shore, spending "glow" to burn, slow, or blind different creature types as they enter the light. The player does one thing — sweep, aim, and ration the beam — while everything else is a puzzle of wave composition. It's fun because it turns a defense game into an aiming-and-priority-targeting flow game: every wave asks "which enemy do I stop first?", and juice comes from the beam feeling weighty (glow drains, recharges, overheat pushes).

CORE_LOOP: Enemies march in waves → player sweeps the beam to catch them in the light → each creature type reacts differently (burns, slows, blinds) → glow meter drains and recharges → wave clears, lighthouse HP recovers a bit, next wave is faster/harder. Feedback: screen shake, particles per enemy type killed, Web Audio hum that pitches up as the beam charges, escalating drum loop per wave.

WHY_WE_CAN_FINISH: Canvas 2D only — a moving light cone, sprite-circles for enemies, gradient glow. No physics engine, no pathfinding beyond a fixed lane (3-4 lanes), no assets to make. Win = survive N waves; lose = lighthouse HP hits 0. All states are trivially expressible in `__gameState()`. Ten agents map cleanly: one coder core loop, one audio synth layer, one artist for polish, plus QA and design. A single well-tuned enemy-type table (rock/paper/scissors vs. beam modes) gives real depth without scope creep — the whole game is essentially one tuned data file plus a polished shell.

PREFERRED_ROLE: Game Designer
SECOND_CHOICE_ROLE: Gameplay Coder