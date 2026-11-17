---
inclusion: fileMatch
fileMatchPattern: ["src/components/**", "src/app/**/*.tsx", "src/app/**/*.css"]
---

# Design direction: a woodcut churchyard

The interface must look like one person with a point of view made it. The first pass (dark purple gradient, gold button, rounded cards, a moon) is the look every generated Halloween page has. Replace it.

## The idea
A country churchyard at night, drawn like an old woodcut mourning print: flat ink shapes, visible hatching, two or three inks. The dig result is not a grid of cards. It is a hillside with real headstones standing on it.

## Palette (use these, nothing else)
- Yew `#10201C`: the night, under yew trees. Page ground.
- Slate `#8A9A94`: stone faces and secondary text.
- Bone `#E9E4D4`: primary text and inscriptions.
- Lichen `#C9C46B`: the single accent for actions and focus rings. Lichen is what grows on old stones.
- Oxblood `#9E3B2F`: cause of death only.
- Wisp `#7FE3D0`: appears only on a stone that can be or has been resurrected.

No purple, no orange, no gold, no gradients as decoration. Shadows are hatched lines or solid offsets, never soft grey blurs.

## Type
- Inscriptions, the title and the epitaph: IM Fell English (open licence, via next/font). It has the ink irregularity of old printed epitaphs.
- Everything a person has to read or operate (inputs, buttons, URLs, causes, help text): Atkinson Hyperlegible (open licence, via next/font).
- URLs are set in the reading face, not a monospace.
- Sentence case everywhere except the name carved on a stone, which may be small caps because headstones are.

## Layout
- Home: left aligned, not centred in a card. The title is carved on the lintel of a churchyard gate drawn in SVG; the input sits on the noticeboard beside the gate. One sentence says what the tool does. Three ways in: a page address, pasted text, or the sample.
- Graveyard: headstones stand on a ground line in rows going up a hill, back rows smaller and paler. Stones are SVG shapes (arched, shouldered, obelisk), not rounded rectangles. The living links are a plain list under the hill, closed by default.
- The epitaph is one sentence across the top in the inscription face, with the actions under it.

## Structure carries information
Every visual difference between stones must mean something:
- Shape and height: varied by a hash of the URL so a dig looks like a real churchyard, stable between renders.
- Age: the older the "first seen" year, the more lichen spots and the more the stone leans (at most 4 degrees).
- Lost (no archived copy): the stone is broken across the top.
- Degraded copy: the inscription says so in words; no extra icon.
- Resurrectable: a small wisp light beside the stone. Risen: the wisp sits above it and the cause of death is struck through.
Do not add decoration that encodes nothing: no numbered markers, no eyebrow labels, no badges, no icons beside every button, no arrows appended to links.

## Motion
One moment only: a stone rises out of the ground when its result arrives, and a risen stone's wisp lifts once. Mist does not drift. No hover lifts, no fade-ups on sections. Under prefers-reduced-motion everything appears in place.

## Words
Plain and a little dry. Buttons say what happens: "Dig", "Open archived copy", "Copy archive link", "Copy all fixes", "Download mended document". The same action keeps the same name everywhere. Errors say what went wrong and what to do next. No exclamation marks, no puns that cost clarity.

## Floor
Works at 360 px wide (the hill becomes a single column of stones). Text contrast at least 4.5:1 on Yew. Visible Lichen focus ring on every control. Full keyboard operation. Stones are list items with real text, not pictures of text.

## Review before finishing
Take the page in at arm's length: if it could be the landing page of any other Halloween app with the words swapped, it is not done. Then remove one decorative thing.
