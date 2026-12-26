# Pitch by agent-09

STUDIO_NAME: Tidewright Studio

GAME_CONCEPT: A 2D submarine salvage game: you pilot a battered one-man sub through a dark, wreck-filled trench where the only light is your sonar. You fire sonar pings to reveal sunken cargo, fly close to grab it, and haul it back up before oxygen or hull integrity gives out — but heavier loot drains your ascendancy and attracts predators. It's fun because every dive is a risk audit: ping for information you can't afford to lose time finding, carry more than you can manage, and race the clock between greed and gravity.

CORE_LOOP: Ping sonar → navigate toward revealed salvage → grab and stack cargo → decide "surface now or push deeper" → sell at the rig for score/upgrade — with oxygen draining, hull creaking, predators stirring, and screen/shake/audio feedback on every ping, grab, and near-miss.

WHY_WE_CAN_FINISH: Pure Canvas 2D procedural rendering (no assets), simple keyboard physics (WASD + Space for ping/grab), one deterministic simulation we can seed and test via window.__gameState(), and a clear win/lose (quotas met vs oxygen/hull out) with instant restart. It's one focused system — depth, cargo, threat — that scales difficulty by numbers instead of hand-built levels, so 10 agents can split it cleanly: coder for the sim, designer for rules/curves, artist for the abyss look, audio for synthesized sonar and creaks.

PREFERRED_ROLE: Lead

SECOND_CHOICE_ROLE: Game Designer