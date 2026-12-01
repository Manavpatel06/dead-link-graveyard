# Dead Link Graveyard — UI design plan

## What the visitor sees first

A dark ink page with a churchyard gate drawn in flat SVG lines. The gate arch frames the title
"Dead Link Graveyard" in IM Fell English, carved as if cut into stone — not in a card, not
centred in the viewport, but left-aligned at reading position. Beside the gate is a wooden
noticeboard (also SVG) holding the input field and the three entry points. One sentence below
the title explains what the tool does. No moon. No fence. No gradient sky.

The memorable element is the gate with the carved lintel. It is a specific, hand-made object
that could not appear on any other page.

## Palette reminder

- Yew     #10201C  — ground, page background
- Slate   #8A9A94  — stone faces, secondary text
- Bone    #E9E4D4  — primary text, inscriptions
- Lichen  #C9C46B  — single accent, focus rings, action buttons
- Oxblood #9E3B2F  — cause of death only
- Wisp    #7FE3D0  — resurrectable / risen stones only

## Home page — ASCII sketch

### Desktop (≥ 640 px)

```
┌─────────────────────────────────────────────────────────┐
│  [Yew background, full bleed]                           │
│                                                         │
│  ╔════════════════════════╗  ┌──────────────────────┐   │
│  ║  SVG gate              ║  │  NOTICEBOARD         │   │
│  ║                        ║  │                      │   │
│  ║  ┌──────────────────┐  ║  │  Find broken links   │   │
│  ║  │ DEAD LINK        │  ║  │  in any page or doc  │   │
│  ║  │ GRAVEYARD        │  ║  │                      │   │
│  ║  │ (lintel, carved) │  ║  │  [Page URL ________] │   │
│  ║  └──────────────────┘  ║  │  — or paste text —   │   │
│  ║  ║posts║   ║posts║     ║  │  [____________     ] │   │
│  ╚════════════════════════╝  │                      │   │
│         [hatching]           │  [Dig]  [Try sample] │   │
│                              └──────────────────────┘   │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

### 360 px wide

```
┌────────────────────┐
│  SVG gate (full w) │
│  ┌────────────────┐│
│  │ DEAD LINK      ││
│  │ GRAVEYARD      ││
│  └────────────────┘│
│  NOTICEBOARD       │
│  One-sentence desc │
│  [URL input      ] │
│  — or paste text — │
│  [textarea       ] │
│  [Dig]             │
│  [Try the sample]  │
└────────────────────┘
```

## Graveyard page — ASCII sketch

### Desktop (≥ 640 px)

```
┌──────────────────────────────────────────────────────────────┐
│  [Epitaph sentence — IM Fell — across the full content width]│
│  "Here lie 12 links. 8 alive · 3 dead · 2 resurrected · 1 lost"│
│                                                              │
│  [Copy all fixes]  [Download mended Markdown]               │
│                                                              │
│  ░░░░░░░░░░░░ HILLSIDE ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░    │
│  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ (ground line) ~~       │
│    ╔═╗  ┌─┐   ▲   ╔╗  ┌─┐                 (back row,       │
│    ║ ║  │ │  ╱│╲  ║║  │ │                  smaller+paler)  │
│    ╚═╝  └─┘ ╱─│─╲ ╚╝  └─┘                                  │
│  ┌────┐ ╔══╗ ▲▲▲ ┌──┐ ╔══╗             (front row,         │
│  │arch│ ║shd║ │ob│ │  │ ║  ║             full size)        │
│  │    │ ║   ║ │  │ │  │ ║  ║                               │
│  └────┘ ╚═══╝ └──┘ └──┘ ╚══╝                               │
│  ════════════════════════════ (ground line, Slate)          │
│                                                             │
│  ▸ Still living (8)      [closed by default]               │
│  ▸ Not checked (1)       [closed by default]               │
│                                                             │
│  [← Dig another]                                           │
└─────────────────────────────────────────────────────────────┘
```

### 360 px wide

```
┌──────────────────────┐
│  Epitaph sentence    │
│  [Copy all fixes]    │
│  [Download …]        │
│                      │
│    ╔╗  ╔══╗  ▲       │
│    ║║  ║  ║  │       │
│    ╚╝  ╚══╝  │       │
│    ══════════        │
│                      │
│  ▸ Still living (8)  │
│  ▸ Not checked (1)   │
│                      │
│  [← Dig another]     │
└──────────────────────┘
```

## The one memorable element

The churchyard gate SVG on the home page. It is a flat woodcut-style arch with two posts, a
lintel crossbar, and hatching lines on the posts. The title sits on the lintel as if carved.
No other app has this object. It is the cover of the experience.

## Stone attribute derivation

Each stone is an SVG path, not a rounded rectangle. The graveyard page renders stones on a
hillside using a CSS grid that shrinks row size as row index increases (perspective illusion).

### Shape
Derived from `urlHash % 3`:
- 0 → arched (semicircle top, the classic churchyard shape)
- 1 → shouldered (chamfered corners at the top, common 18th-century style)
- 2 → obelisk (tapered top, tall and narrow)

`urlHash` is a simple djb2 integer hash of the URL string, stable between renders.

### Height
`baseHeight + (urlHash % 3) * 20` px, within the range 90–150 px. Wider stones are shorter.

### Lean
`firstSeenYear` → age in years from 2025.
Lean angle = `Math.min(age * 0.1, 4)` degrees, alternating left/right by `urlHash % 2`.
Applied as `transform: rotate(Ndeg)` on the stone SVG.

### Lichen spots
Age-derived: 0–4 small circles drawn inside the stone's SVG, Lichen colour (#C9C46B),
placed at deterministic positions from the hash. Each 20 years of age adds one spot,
capped at 4 spots.

### Broken top
When `snapshot.found === false` (lost link): the stone's top edge is replaced with a
jagged break path. Same stone shape, top 15% replaced with a stepped/broken line.

### Wisp
When `snapshot.found === true` and not yet risen: a small `#7FE3D0` ellipse (12×6 px)
floats to the left of the stone, 8 px above the base.
When risen: the wisp moves to above the stone cap and pulses once (translateY -8 → 0,
one iteration, suppressed under prefers-reduced-motion).

## Motion — the one moment

When a stone's SSE result arrives, the stone rises: `translateY(100%) → translateY(0)`
over 500 ms, `cubic-bezier(0.22, 0.61, 0.36, 1)`. The stone emerges from below the
ground line. Under `prefers-reduced-motion: reduce` the stone appears instantly.

The wisp lift on resurrection: `translateY(0) → translateY(-8px) → translateY(0)`,
one iteration, 600 ms. Under reduced-motion: suppressed entirely.

Nothing else moves. No hover lifts. No section fades. No drifting mist.

## Empty / loading / error / no-dead states

- **Loading (stream running)**: stones rise as they arrive. Epitaph shows "Examined N of M…"
  with a static (non-spinning under reduced-motion) dot indicator in Bone.
- **Empty** (no submission in sessionStorage): instant redirect to home, no flash.
- **Error**: an Oxblood-bordered message in Bone text explaining what went wrong and
  offering a "Dig another" link. No decorative icon.
- **No dead links found**: a positive message in IM Fell English, Bone colour:
  "Every link survived. Nothing to bury." The hillside is empty but the ground line
  still appears, with the living links list open by default in this case only.

## Things never shipped (checklist)

- [ ] Purple or orange Halloween gradients — none
- [ ] Gold buttons — none, Lichen only
- [ ] Rounded card grids — none; SVG stone shapes on a hillside
- [ ] Soft grey drop shadows — none; hatched offset or none
- [ ] All-caps eyebrow labels — none
- [ ] Numbered markers — none
- [ ] Icons beside every button — none; buttons are text only
- [ ] Arrows appended to links — none
- [ ] Fade-and-slide entrances on sections — none
- [ ] Hover lifts on cards — none
- [ ] Monospace for URLs — none; Atkinson Hyperlegible throughout
- [ ] Centred hero cards — none; left-aligned
