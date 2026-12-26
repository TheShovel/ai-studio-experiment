#!/usr/bin/env python3
"""Generate the AI Game Studio compute dashboard SVG from a live snapshot."""
import json
from xml.sax.saxutils import escape

OUT = "/home/aitv-studio/pi-workspace/compute-dashboard.svg"

# --- snapshot data (2026-12-22 10:52 UTC) --------------------------------
STAMP = "2026-12-22 10:52 UTC"
GPU_SAMPLES = [76, 78, 92, 58, 44, 46, 47, 44, 44, 43]
HOURS = ["19", "20", "21", "22", "23", "00", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10"]
TURNS = [17, 13, 2, 4, 5, 3, 4, 7, 6, 5, 5, 6, 4, 5, 3, 3]
COMPS = [0, 1, 3, 3, 5, 3, 3, 5, 3, 5, 6, 3, 3, 5, 3, 3]
AGENTS = [
    ("agent-01", "Game Designer", 13, 18133, "08:19", False),
    ("agent-02", "Audio", 12, 19055, "08:57", False),
    ("agent-03", "Game Designer (Enemies & Curve)", 7, 17043, "07:51", False),
    ("agent-04", "Artist", 7, 17958, "07:35", False),
    ("agent-05", "Gameplay Coder (Core Engine)", 7, 18132, "09:48", False),
    ("agent-06", "Gameplay Coder (Player & Combat)", 9, 18837, "10:32", True),
    ("agent-07", "Gameplay Coder (Enemies & Waves)", 6, 17744, "10:06", False),
    ("agent-08", "Gameplay Coder (Upgrades, HUD & Juice)", 7, 17895, "10:21", False),
    ("agent-09", "QA & Release Engineer", 8, 18970, "08:30", False),
    ("agent-10", "Lead", 16, 15993, "09:36", False),
]

C = {
    "bg": "#0b0e14", "card": "#12161f", "border": "#1f2633", "tile": "#161c28",
    "text": "#e6edf3", "dim": "#8b949e", "faint": "#586173",
    "blue": "#58a6ff", "green": "#3fb950", "orange": "#f0883e", "red": "#f85149",
    "purple": "#bc8cff", "cyan": "#39c5cf", "amber": "#d29922", "teal": "#2dd4bf",
}
FONT = "'DejaVu Sans','Liberation Sans',Arial,sans-serif"
MONO = "'DejaVu Sans Mono','Liberation Mono',monospace"

parts = []
def add(s): parts.append(s)

def rect(x, y, w, h, fill, rx=0, stroke=None, sw=1, opacity=None):
    extra = ""
    if stroke: extra += f' stroke="{stroke}" stroke-width="{sw}"'
    if opacity is not None: extra += f' opacity="{opacity}"'
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{extra}/>'

def text(x, y, s, size=12, fill=None, weight="400", anchor="start", family=None, spacing=None, opacity=None):
    f = fill or C["text"]
    fam = family or FONT
    extra = ""
    if spacing is not None: extra += f' letter-spacing="{spacing}"'
    if opacity is not None: extra += f' opacity="{opacity}"'
    return (f'<text x="{x}" y="{y}" font-family="{fam}" font-size="{size}" font-weight="{weight}" '
            f'fill="{f}" text-anchor="{anchor}"{extra}>{escape(str(s))}</text>')

def bar(x, y, w, h, frac, fill, bg=None, rx=None):
    r = h / 2 if rx is None else rx
    frac = max(0.0, min(1.0, frac))
    out = rect(x, y, w, h, bg or C["tile"], rx=r)
    if frac > 0:
        out += rect(x, y, max(h if rx is None else 1, w * frac), h, fill, rx=r)
    return out

def card(x, y, w, h, title, sub="", accent=None):
    accent = accent or C["blue"]
    out = rect(x, y, w, h, C["card"], rx=16, stroke=C["border"], sw=1)
    out += rect(x, y + 20, 4, 20, accent, rx=2)
    out += text(x + 18, y + 35, title, 15.5, C["text"], "700", spacing="0.3")
    if sub:
        out += text(x + w - 18, y + 34, sub, 10.5, C["dim"], anchor="end")
    return out

def chip(x, y, w, h, label, value, accent):
    out = rect(x, y, w, h, C["tile"], rx=10, stroke=C["border"], sw=1)
    out += text(x + 12, y + 16, label, 9, C["dim"], "700", spacing="1.1")
    out += text(x + 12, y + 34, value, 13.5, accent, "700")
    return out

# --- canvas ----------------------------------------------------------------
W, H = 1600, 1120
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
add('''<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#0b0e14"/><stop offset="1" stop-color="#0e1219"/>
  </linearGradient>
  <linearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#f0883e" stop-opacity="0.35"/><stop offset="1" stop-color="#f0883e" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#58a6ff" stop-opacity="0.35"/><stop offset="1" stop-color="#58a6ff" stop-opacity="0"/>
  </linearGradient>
  <pattern id="dots" width="40" height="40" patternUnits="userSpaceOnUse">
    <circle cx="20" cy="20" r="0.7" fill="#1a2230"/>
  </pattern>
</defs>''')
add(rect(0, 0, W, H, "url(#bg)"))
add('<rect width="100%" height="100%" fill="url(#dots)"/>')

# --- header ----------------------------------------------------------------
add(rect(36, 30, 4, 52, C["orange"], rx=2))
add(text(52, 54, "EMBERWATCH STUDIO — COMPUTE DASHBOARD", 26, C["text"], "700", spacing="0.5"))
add(text(52, 80, "AMD Radeon RX 6600 XT · 12 threads · llama.cpp Qwen4-35B-A3B (IQ2_S + LoRA) · single slot, 256k ctx · 10 isolated pi sessions",
         12, C["dim"]))
add(rect(1196, 28, 368, 38, "#0f2a1e", rx=19, stroke="#238636"))
add(f'<circle cx="1218" cy="47" r="5" fill="{C["green"]}"/>')
add(text(1232, 51.5, "RUNNING · phase work · turn 92 · review 3 / 25", 12.5, "#7ee787", "700"))
add(text(1564, 84, f"{STAMP} · uptime 4d 12h", 11.5, C["dim"], anchor="end"))

# --- row 1: GPU card -------------------------------------------------------
gx, gy, gw, gh = 36, 104, 760, 268
add(card(gx, gy, gw, gh, "GPU · RADEON RX 6600 XT", "rocm-smi · 10s live sample", C["orange"]))
add(text(gx + 18, gy + 57, "Navi 23 (gfx1032) · 8 GiB · Vulkan offload · --n-cpu-moe 20 · -t 4 · -np 1 · 256k q8_0 KV", 10.5, C["dim"]))
# VRAM KPI
add(text(gx + 18, gy + 88, "VRAM · 99.5% FULL", 10, C["dim"], "700", spacing="1.1"))
add(text(gx + 18, gy + 118, "7.94", 25, C["text"], "700"))
add(text(gx + 80, gy + 118, "/ 7.98 GiB", 13, C["dim"], "400"))
add(bar(gx + 18, gy + 128, 320, 12, 0.995, C["red"]))
add(text(gx + 18, gy + 160, "q8_0 KV cache 256k + weights + LoRA · GTT 5.25 GiB", 10.5, C["dim"]))
# GPU busy KPI + sparkline
sx, sy, sw, sh = gx + 374, gy + 132, 320, 34
add(text(sx, gy + 88, "GPU BUSY · 10s AVG", 10, C["dim"], "700", spacing="1.1"))
add(text(sx, gy + 118, "57%", 25, C["text"], "700"))
add(text(sx + 58, gy + 118, "avg · peak 92% · 43–92% range", 12, C["dim"]))
mx, mn = max(GPU_SAMPLES), min(GPU_SAMPLES)
lo, hi = 35, 100
pts = []
for i, v in enumerate(GPU_SAMPLES):
    px = sx + i * (sw / (len(GPU_SAMPLES) - 1))
    py = sy + sh - (v - lo) / (hi - lo) * sh
    pts.append((round(px, 1), round(py, 1)))
poly = " ".join(f"{p[0]},{p[1]}" for p in pts)
add(f'<polygon points="{pts[0][0]},{sy+sh} {poly} {pts[-1][0]},{sy+sh}" fill="url(#spark)"/>')
add(f'<polyline points="{poly}" fill="none" stroke="{C["blue"]}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>')
for px, py in pts:
    add(f'<circle cx="{px}" cy="{py}" r="2.6" fill="{C["bg"]}" stroke="{C["blue"]}" stroke-width="1.6"/>')
# chips
chip_y = gy + 172
add(chip(gx + 18, chip_y, 168, 46, "TEMP", "75 °C", C["orange"]))
add(chip(gx + 196, chip_y, 168, 46, "POWER", "55 / 100 W", C["amber"]))
add(chip(gx + 374, chip_y, 168, 46, "FAN", "14%", C["cyan"]))
add(chip(gx + 552, chip_y, 190, 46, "SCLK / MCLK", "2680 / 875 MHz", C["teal"]))
add(text(gx + 18, gy + 246, "GPU process: llama-server PID 1582571 (/dev/dri/renderD128) · rocm-smi KFD pids: none (Vulkan path)", 10, C["faint"]))

# --- row 1: CPU + memory card ---------------------------------------------
cx, cy, cw, ch = 808, 104, 756, 268
add(card(cx, cy, cw, ch, "CPU + MEMORY", "12 threads · 22.8 GiB RAM · 8.0 GiB swap", C["blue"]))
# CPU
add(text(cx + 18, cy + 88, "CPU UTILIZATION · 10s AVG", 10, C["dim"], "700", spacing="1.1"))
add(text(cx + 18, cy + 116, "22%", 25, C["text"], "700"))
add(text(cx + 80, cy + 116, "load 2.31 / 2.23 / 2.16", 11.5, C["dim"]))
add(bar(cx + 18, cy + 126, 330, 12, 0.223, C["green"]))
add(text(cx + 18, cy + 158, "llama-server ~256% (4 threads) while decoding", 10.5, C["dim"]))
add(text(cx + 18, cy + 173, "10 pi workers idle (~0.07% each) · k10temp 72 °C", 10.5, C["dim"]))
# Memory
mx2 = cx + 380
add(text(mx2, cy + 88, "MEMORY · 67% USED", 10, C["dim"], "700", spacing="1.1"))
add(text(mx2, cy + 116, "15.3", 25, C["text"], "700"))
add(text(mx2 + 66, cy + 116, "/ 22.8 GiB", 13, C["dim"]))
add(bar(mx2, cy + 126, 358, 12, 0.67, C["purple"]))
add(text(mx2, cy + 158, "available 7.7 GiB · buff/cache 7.8 GiB", 10.5, C["dim"]))
add(text(mx2, cy + 173, "swap 2.0 / 8.0 GiB (25%)", 10.5, C["dim"]))
# stacked memory breakdown
by = cy + 196
bw = cw - 36
segs = [
    ("llama-server 13.5 GiB", 13.5 / 22.8, C["orange"]),
    ("pi workers 1.14 GiB", 1.14 / 22.8, C["blue"]),
    ("other 0.7 GiB", 0.7 / 22.8, C["faint"]),
    ("buff/cache 7.2 GiB", 7.2 / 22.8, "#3b3358"),
    ("free 0.3 GiB", 0.3 / 22.8, "#1c2433"),
]
cur = cx + 18
for name, frac, col in segs:
    wseg = max(2, bw * frac)
    add(rect(cur, by, wseg, 14, col, rx=3))
    cur += wseg
lx = cx + 18
ly = by + 34
for name, _, col in segs:
    add(f'<rect x="{lx}" y="{ly - 9}" width="9" height="9" rx="2" fill="{col}"/>')
    add(text(lx + 14, ly, name, 10, C["dim"]))
    lx += 14 + len(name) * 5.9 + 18

# --- row 2: processes card -------------------------------------------------
px, py, pw, ph = 36, 386, 760, 292
add(card(px, py, pw, ph, "TOP PROCESSES · live snapshot", "top -b -n 2 [2nd sample] + ps + htop", C["green"]))
cols = [54, 128, 250, 318, 380, 456]
heads = ["PID", "USER", "CPU%", "MEM%", "RSS", "PROCESS"]
for x, hname in zip(cols, heads):
    add(text(px + x - 36, py + 68, hname, 9.5, C["dim"], "700", spacing="1"))
add(f'<line x1="{px+18}" y1="{py+76}" x2="{px+pw-18}" y2="{py+76}" stroke="{C["border"]}" stroke-width="1"/>')
rows = [
    ("1582571", "aitv", "256%", "59.2%", "13.5 GiB", "llama-server · qwen4 · 3×96% + main", C["orange"], True),
    ("1986315", "root", "0.1%", "0.3%", "73 MiB", "orchestrator.mjs · scheduler + socket + logs", C["text"], False),
    ("1851555", "aitv", "3.0%", "0.4%", "106 MiB", "node · pi-mobile server", C["text"], False),
    ("1582546", "aitv", "1.0%", "0.3%", "74 MiB", "llama-swap · proxy :8080", C["text"], False),
    ("1986323", "aitv", "2.0%", "0.4%", "105 MiB", "pi worker agent-06 · ON SHIFT", C["cyan"], True),
    ("×9 more", "aitv", "~0.1%", "0.4%", "~116 MiB", "9 idle pi sessions (10 total = 1.14 GiB)", C["dim"], False),
]
ry = py + 104
for pid, user, cpu, mem, rss, proc, col, hi in rows:
    if hi:
        add(rect(px + 14, ry - 17, pw - 28, 25, "#172030", rx=6))
    vals = [pid, user, cpu, mem, rss, proc]
    for i, (x, v) in enumerate(zip(cols, vals)):
        c = col if i in (0, 5) else (C["text"] if i != 1 else C["dim"])
        add(text(px + x - 36, ry, v, 11, c, "700" if i == 0 else "400", family=MONO if i in (0, 4) else FONT))
    ry += 28
add(text(px + 18, py + 274, "CPU% = instantaneous during token generation · llama-server lifetime avg 82% · journald lifetime avg 44% (now idle)", 9.8, C["faint"]))

# --- row 2: studio card ----------------------------------------------------
sx2, sy2, sw2, sh2 = 808, 386, 756, 292
add(card(sx2, sy2, sw2, sh2, "STUDIO RUN · progress", "qwen4 local · 10 isolated sessions (uid aitv)", C["purple"]))
tiles = [
    ("TURNS", "92 / 4000", C["text"]),
    ("TOOL CALLS", "857", C["text"]),
    ("COMPACTIONS", "54", C["blue"]),
    ("REVIEWS", "3 FAIL · 0 PASS", C["red"]),
    ("ELAPSED", "15h 11m", C["text"]),
    ("AGENT ERRORS", "0 · 2 timeouts", C["green"]),
    ("LOCAL TOKENS IN / OUT", "1.95M · 0.58M", C["text"]),
    ("CACHE HITS · CEO", "25.1M · $0.31", C["amber"]),
]
tw, th, tgap = 174, 66, 10
for i, (label, val, col) in enumerate(tiles):
    r, c = divmod(i, 4)
    tx = sx2 + 18 + c * (tw + tgap)
    ty = sy2 + 54 + r * (th + 8)
    add(rect(tx, ty, tw, th, C["tile"], rx=10, stroke=C["border"]))
    add(text(tx + 12, ty + 21, label, 8.8, C["dim"], "700", spacing="1"))
    add(text(tx + 12, ty + 46, val, 16, col, "700"))
add(rect(sx2 + 18, sy2 + 232, sw2 - 36, 44, "#14221f", rx=10, stroke="#1f4a3b"))
add(f'<circle cx="{sx2+34}" cy="{sy2+254}" r="4" fill="{C["green"]}"/>')
add(text(sx2 + 46, sy2 + 250, "NOW · turn 92 · 19 min in", 10, "#7ee787", "700", spacing="0.5"))
add(text(sx2 + 46, sy2 + 266, "agent-06 [Player & Combat] · debugging winnability / win-bot · started 10:32 UTC", 10, C["dim"]))

# --- row 3: agents card ----------------------------------------------------
ax, ay, aw, ah = 36, 692, 920, 344
add(card(ax, ay, aw, ah, "AGENTS · 10 pi sessions in shared workspace", "context cap 30k → auto-compaction", C["cyan"]))
# column headers
add(text(ax + 22, ay + 68, "AGENT", 9.5, C["dim"], "700", spacing="1"))
add(text(ax + 96, ay + 68, "ROLE", 9.5, C["dim"], "700", spacing="1"))
add(text(ax + 408, ay + 68, "TURNS", 9.5, C["dim"], "700", spacing="1", anchor="end"))
add(text(ax + 496, ay + 68, "CONTEXT · 0–30k", 9.5, C["dim"], "700", spacing="1"))
add(text(ax + 806, ay + 68, "LAST TURN", 9.5, C["dim"], "700", spacing="1"))
add(f'<line x1="{ax+18}" y1="{ay+76}" x2="{ax+aw-18}" y2="{ay+76}" stroke="{C["border"]}" stroke-width="1"/>')
ry = ay + 98
for aid, role, turns, ctx, last, active in AGENTS:
    if active:
        add(rect(ax + 12, ry - 16, aw - 24, 23, "#14283b", rx=6, stroke="#2b5875"))
    add(text(ax + 22, ry, aid, 11.5, C["cyan"] if active else C["text"], "700", family=MONO))
    add(text(ax + 96, ry, role, 11, C["dim"]))
    add(text(ax + 408, ry, str(turns), 11, C["text"], "700", anchor="end", family=MONO))
    # turns bar
    add(bar(ax + 420, ry - 8, 24, 7, turns / 18, C["blue"]))
    # context bar to 30k
    frac = min(1.0, ctx / 30000)
    col = C["amber"] if ctx > 24000 else C["green"]
    add(bar(ax + 496, ry - 8, 190, 7, frac, col))
    add(text(ax + 694, ry, f"{ctx/1000:.1f}k", 10, C["dim"], family=MONO))
    add(text(ax + 806, ry, last, 11, C["text"], family=MONO))
    if active:
        add(rect(ax + 846, ry - 14, 56, 18, "#0f2a1e", rx=9, stroke="#238636"))
        add(text(ax + 874, ry - 1.5, "ON SHIFT", 8.2, "#7ee787", "700", anchor="middle", spacing="0.4"))
    ry += 24
add(text(ax + 22, ay + 334, "Roles set by elected Lead agent-10 after team vote · 92 turns = 857 tool calls · every turn logged to events.jsonl + timeline.md", 9.8, C["faint"]))

# --- row 3: activity chart -------------------------------------------------
fx, fy, fw, fh = 968, 692, 596, 344
add(card(fx, fy, fw, fh, "ACTIVITY · turns per hour (UTC)", "bars = turns · line = compactions", C["orange"]))
chart_x, chart_y, chart_w, chart_h = fx + 46, fy + 82, fw - 76, 180
max_turns = 18
# grid
for v in (0, 5, 10, 15):
    yy = chart_y + chart_h - (v / max_turns) * chart_h
    add(f'<line x1="{chart_x}" y1="{yy:.1f}" x2="{chart_x+chart_w}" y2="{yy:.1f}" stroke="#1c2330" stroke-width="1"/>')
    add(text(chart_x - 8, yy + 3.5, str(v), 9, C["faint"], anchor="end", family=MONO))
slot = chart_w / len(HOURS)
barw = 21
for i, (h, t, c) in enumerate(zip(HOURS, TURNS, COMPS)):
    cx0 = chart_x + i * slot + (slot - barw) / 2
    bh = (t / max_turns) * chart_h
    col = C["green"] if i == len(HOURS) - 1 else C["blue"]
    add(rect(cx0, chart_y + chart_h - bh, barw, bh, col, rx=3, opacity="0.9"))
    add(text(cx0 + barw / 2, chart_y + chart_h - bh - 5, str(t), 8.5, C["dim"], anchor="middle"))
    add(text(chart_x + i * slot + slot / 2, chart_y + chart_h + 17, h, 9, C["dim"], anchor="middle", family=MONO))
# compactions line on same plot with own max 6
max_c = 6
cpts = []
for i, c in enumerate(COMPS):
    px0 = chart_x + i * slot + slot / 2
    py0 = chart_y + chart_h - (c / max_c) * chart_h * 0.85
    cpts.append((round(px0, 1), round(py0, 1)))
add(f'<polyline points="{" ".join(f"{x},{y}" for x,y in cpts)}" fill="none" stroke="{C["orange"]}" stroke-width="2" stroke-linejoin="round" opacity="0.9"/>')
for px0, py0 in cpts:
    add(f'<circle cx="{px0}" cy="{py0}" r="2.8" fill="{C["bg"]}" stroke="{C["orange"]}" stroke-width="1.8"/>')
# legend
ly = fy + 304
add(rect(fx + 22, ly - 9, 10, 10, C["blue"], rx=2))
add(text(fx + 38, ly, "turns / hour (0–18)", 10, C["dim"]))
add(f'<circle cx="{fx+206}" cy="{ly-4}" r="4.5" fill="none" stroke="{C["orange"]}" stroke-width="2"/>')
add(text(fx + 218, ly, "compactions / hour (0–6)", 10, C["dim"]))
add(text(fx + 22, ly + 20, "Kickoff 19–20 UTC · work 20:19 · reviews 03:43, 06:09, 09:20 — all FAIL so far", 9.8, C["faint"]))

# --- footer ----------------------------------------------------------------
add(text(36, 1084, f"Snapshot {STAMP} · saved in compute-snapshots/snapshot-1052.txt (incl. raw htop + rocm-smi capture)", 10, C["faint"]))
add(text(1564, 1084, "Sources: rocm-smi · sysfs amdgpu · /proc/stat · free · top/htop · /home/aitv-studio/producer/state/state.json · events.jsonl", 10, C["faint"], anchor="end"))

add("</svg>")

svg = "\n".join(parts)
open(OUT, "w").write(svg)
print("wrote", OUT, len(svg), "bytes")
