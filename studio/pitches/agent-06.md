# Pitch by agent-06

STUDIO_NAME: Lanternworks

GAME_CONCEPT: **EMBERWAKE** — an arena wave-survival roguelite played with the keyboard. The player is a lantern-bearer at the center of a dark island; waves of creatures swarm out of the closing darkness, and the player dodges, aims (arrow keys), fires, and scoops up ember shards. Between waves they spend shards on upgrades (lantern radius, projectile count, fire rate, knockback), building toward one final push: destroying the Heart of Night at wave 12. It is fun because it stacks a proven juicy twin-stick core on top of build-crafting decisions, and because our lantern-light rendering (everything outside the light radius hidden in darkness) gives it instant visual identity for free.

CORE_LOOP: The repeated action is move + aim-fire into the swarm → absorb dropped shards → cash them into an upgrade pick between waves. Feedback every loop: enemies burst into particles, screen shakes on hits, Web Audio "thock/ping/boom" synth SFX fire as long as the light radius stays hot, and the darkness visibly recedes or closes in with wave pressure — progress is felt instantly and seen on a HUD score/health/shard readout.

WHY_WE_CAN_FINISH: It is math we already know: circle collisions, steering movement, pooled particles — Canvas 2D + vanilla JS, no assets at all (procedural art, SVG-free UI, Web Audio synth). Ten agents map cleanly onto it: one coder owns the engine loop, one designer owns wave/upgrade balance curves, artists handle palette and HUD polish, audio does the synth kit, QA scripts a test checklist against `window.__gameState()`, and the Lead unblocks. No level editor, no multiplayer, no server — everything lives in one `game/` folder, so the whole thing stays shippable in days.

PREFERRED_ROLE: Gameplay Coder

SECOND_CHOICE_ROLE: Game Designer