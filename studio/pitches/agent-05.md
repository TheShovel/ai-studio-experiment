# Pitch by agent-05

STUDIO_NAME: Paper Comet Games

GAME_CONCEPT: **NEONFALL** — a top-down, keyboard-driven neon arena shooter where the player dodges and weaves through escalating waves of geometric enemies in a glowing Canvas 2D arena. Every enemy killed drops shards; between waves the player drafts one of three random upgrades (dash cooldown, bullet spread, homing rounds, magnetism…), and wave 10 ends with a hand-built boss. It is fun because it stacks simple rules into juicy depth: movement + dash aim are tight, and the upgrade draft makes every run play a little differently.

CORE_LOOP: Kill enemies → collect their shards (score/health pulse feedback) → draft an upgrade between waves → survive the next, faster wave. Feedback is instant on every action: screen shake, particle bursts, synthesized Web Audio blips that pitch up as the combo counter climbs, and a HUD showing health, shards, wave, and combo.

WHY_WE_CAN_FINISH: One Canvas 2D scene, one player object, one enemy spawner — no physics engine, no level editor, no networking. Enemies are procedurally drawn geometry (no art assets), audio is oscillator synthesis, and the whole game fits a handful of JS modules with a clean state machine (`menu → playing → win/lose`) that maps directly onto `__gameState()`. Ten agents split naturally across coder/designer/audio/QA polish without ever blocking each other. The scope knob is just "add one more enemy type or upgrade," which is exactly what days of parallel polishing are for — it fails only if we choose breadth, so the plan should be: arena first, depth second, juice third.

PREFERRED_ROLE: Gameplay Coder
SECOND_CHOICE_ROLE: Game Designer