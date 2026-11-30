# Refresh timer exploration

Latest exploration: user prefers Sweep and requested it keep rotating while fading, plus three endings based on the Noat icon. Sweep now makes two continuous turns over 1900ms, fading without an abrupt stop. New icon variants use the exact crescent path and ellipse from `static/noat-icon.svg`: Coin reveal opens from edge-on; Come together assembles the two shapes; One roll rotates the mark clockwise once. Each briefly shows the icon before returning to the full 22px dot. New default comparison includes these three plus the revised Sweep; prior candidates remain available. All are simulation-only, with reduced-motion and cancellation preserved.

Continuous Finnhub collection remains enabled. These isolated demos explore the one-minute publication indicator; they do not change production rate collection, preferences, storage, or offline behavior.

## Direction contract

THESIS: Let users glance at when to expect another server update without turning a currency converter into a stopwatch.

OWN-WORLD: Preserve Pocket's cobalt wallet and white tiles, and Signal's pale green Index tabs and compact charcoal rows. Reuse the Noat wordmark, coin, flags and fonts.

STORY: Compare four placements at the same point in a simulated minute. Switch themes, collapse the base header, and inspect offline and overdue behavior.

FIRST VIEWPORT: A quiet comparison toolbar above four working Noat excerpts. Every excerpt has an identical amount and rate set; only the refresh indicator differs.

FORM: Narrow extension within an established design, no concept seed required. Four requested alternatives: top rail, coin ring, minute ticks and amount underline. Interactive code prototypes, not a new visual identity.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Research

- [Turbo progress bar](https://turbo.hotwired.dev/reference/drive): a peripheral bar communicates background activity without moving page content. Adapt its placement, not navigation semantics, for a draining minute rail.
- [Grafana refresh controls](https://grafana.com/docs/learning-paths/visualization-metrics/time-range-refresh/): keeps refresh cadence in the toolbar and recommends the slowest suitable interval. Inspiration for a small toolbar meter, not another network poll.
- [Apple Watch timers](https://support.apple.com/en-euro/guide/watch/apdf448955b2/watchos): compact glanceable timing near existing controls.
- [Amruth K S, Countdown Timer, Dribbble](https://dribbble.com/shots/24689335-Countdown-Timer-DailyUI-014): remaining time encoded by a circular perimeter. Adapted to Noat's coin instead of importing a large central clock or its purple styling.

## Options and tradeoffs

Follow-up: the user worries continuous motion will be too busy. Two additional alternatives are now shown first under **Subtle**, with the original four retained under their own switch. Both inherit Pocket and Signal and add no continuous motion to the idle screen.

- **Quiet dot:** a stationary 7px muted dot beside the existing tools, briefly changing to the theme accent only on a simulated receipt. Tap for countdown/status. Offline uses a hollow dot and explicit text; waiting uses amber and explicit text. Reduced motion suppresses the receipt animation.
- **On demand:** no additional indicator. Hover/focus the existing menu button to reveal seconds; tap to open the status disclosure. Recommended for the user's revised preference for minimal visual activity. In production, the status would live inside the existing functional menu, preserving its other actions.

These are further prototypes, not an approved production choice.

- **Top rail:** strongest recommendation. Visible in the sticky toolbar without consuming height. Tap for seconds and status; may resemble page loading until learned.
- **Coin ring:** smallest footprint. The ring surrounds the coin, and later the minimized amount. Brand-adjacent motion is more noticeable; it must not obscure the wordmark or the compact editor.
- **Minute ticks:** twelve five-second marks and seconds in the toolbar. Most explicit, particularly suitable for Signal; uses more horizontal space.
- **Amount underline:** quietest next to the number it concerns, migrating beneath the minimized amount on scroll. Less discoverable than a toolbar indicator.

## Behavior contract for eventual implementation

The countdown represents the next expected one-minute server publication, not freshness of every asset. OXR remains hourly. Align to an explicit server schedule or snapshot metadata; do not invent a guarantee from local page-load time. Reset only after an acknowledged server event. At zero, wait for the server rather than fabricate success. If no rates changed, an explicit server heartbeat can acknowledge that check without pretending observation timestamps advanced. Offline stops the countdown and keeps saved rates usable. Keep per-asset freshness warnings separate.

Animation is local, adds no periodic network traffic or database writes, pauses offscreen, and respects reduced motion. Screen readers receive state changes, not sixty announcements a minute. Demo buttons simulate events and never call providers.

## Preview

Run `node scripts/serve-design-demos.ts`, then open `http://127.0.0.1:8796/refresh-timers/`. Synthetic rates and a simulated server clock are explicitly labeled. No persistence or service worker is used.

## Design conformance

The prototype preserves the incumbent Pocket and Signal background, surface, ink, muted, border, accent and base-card colors. It reuses the existing local Coin edge icon/wordmark, favicon, currency SVGs and DM Sans/IBM Plex Mono font assets; no raster assets were generated. The comparison canvas, compact excerpt dimensions and provisional timer tracks/status colors belong only to this exploration. No timer has been selected, so this pass leaves `DESIGN.md` and `.impeccable/design.json` untouched rather than promoting an option into the shared system.

Pre-existing documentation drift remains outside this pass: `PRODUCT.md` describes seven history ranges, while `DESIGN.md` lists six and explicitly removes 48H. This exploration does not reconcile that discrepancy.

## Minute dot refinement

Latest adjustment: removed the tick entirely at the user's request. Each receipt now emits three expanding rings, staggered 220ms apart; each fades over 1100ms. The entire ring sequence finishes in 1540ms. Existing cancellation and reduced-motion behavior also cover all three rings.

Second refinement: the user asked for a bigger start and a distinct refresh event. The dot now starts at 16px and shrinks to 4px. On receipt it refills, emits one expanding/fading ring (up to 35.2px), and shows a small tick before returning to its neutral colour. The whole event lasts 1.2 seconds, with no bounce or repeated pulse. Ring and tick never intercept input, disappear between events, cancel when offline/late, and are disabled for reduced motion. The underlying countdown and fixed hit target remain unchanged. This supersedes the initial 10px sizing below.

The user requested a dot that shrinks through the minute and animates back to full size on refresh. The Subtle collection now calls this **Minute dot**: 10px at a full minute, shrinking to a visible 3px minimum. Its tap target stays fixed, so surrounding controls never move. A simulated receipt grows it smoothly from its current displayed size over 800ms, briefly using the theme accent. No overshoot, repeated pulse, or extra text. Repeated receipts restart from the visible size. Late updates hold at the minimum; offline freezes the countdown. Reduced motion uses a stationary dot with details on demand. This remains an isolated simulated preview, not a production timer implementation.

## Three ending comparison

The user requested a still larger start/end dot and three end animations to choose from. All three now use a 22px full dot and roughly 5px minimum, with identical countdowns and synchronized replay. Waves uses three overlapping 1300ms rings staggered 240ms; Sunburst uses a quick ring and eight outward short rays; Scatter dissolves a ring into twelve small radial particles. None includes a tick. A dedicated Three endings view shows the choices side by side on desktop and stacked on mobile; Earlier ideas retains previous placements. All effects remain receipt-only, cancel when interrupted, and are omitted for reduced motion. No production choice or provider changes.

## Dribbble research: quieter endings

The user found the repeated Waves too numerous and Sunburst excessive, and requested three more ideas researched on Dribbble. Reviewed Icey Deng's [liquid dots](https://dribbble.com/shots/4809715-Micro-interaction-loading-dots-liquid), Sonja Ellicott's [minimal circle motion](https://dribbble.com/shots/15037863-Minimalist-Loading-Animation-Principle), and Ketan Damle's [Drop(Dot)](https://dribbble.com/shots/26374451-Drop-Dot-Loader-Animation). The first two support exploring continuous forms and short perimeter movement; the drop study supports a tangible settling gesture. These are inspirations, not copied animations/assets. No audio added.

New alternatives preserve the 22px dot: Merge brings two beads inward and resolves to one circle; Sweep uses one short arc around the dot then disappears; Coin turn is an original Noat-specific interpretation, turning edge-on and reopening with one internal highlight. No repeated waves, rays, tick or particle explosion. Each runs once on receipt, under 1.2s; same cancellation and reduced-motion behavior. New endings is the default comparison, with Previous endings retained separately. No production changes.

## Continuous logo cycles — latest exploration

The user clarified that the timer itself must become Noat seamlessly. The new isolated comparison at http://127.0.0.1:8796/refresh-cycles/ supersedes the separate icon-overlay studies. One persistent SVG crescent and ellipse form every state: a circular face with the crescent folded behind it, the exact Noat geometry when open, and a small circle again. No replacement logo or crossfade.

- **Wheel turn:** the requested growing dot becomes a full circle, tilts into Noat, rolls clockwise once while turning flat, and shrinks.
- **Open & close:** the circle opens into the two logo parts, gently separates, closes and shrinks.
- **Crescent orbit:** the crescent circles the oval before closing into the shrinking dot.

All use a 22px full circle and about 5px minimum. A normal simulated cycle is 56 seconds of growth plus a four-second receipt transition. Subsequent simulated receipts are 60 seconds apart. Fast countdown accelerates growth only; Slow finish halves finish speed. A scrubber pauses playback at any pose, and an enlarged view shares the toolbar geometry. Pocket, Signal, compact header, offline hold and late-update hold remain previewable. Reduced-motion preference pauses automatic playback; manual frame inspection remains available. No provider calls, production timer changes or production motion choice were made. Geometry checks sample all three cycles for finite values, bounded size, continuous transitions and matching endpoints.

## Supplied video — paired-dot finish

The user supplied `original-ddadffa6387353e21d0795b4f0dba631.mp4` and chose its motion: start small, grow, play the finish, then shrink. Inspected sampled frames from the local clip. Recreated its one → four → paired eight → four → one choreography as eight persistent SVG circles, with a 750ms shrink after reunion. Omitted the source clip’s tick in keeping with the earlier explicit no-tick preference. This supersedes the logo-cycle direction; those studies are preserved at `/logo-cycles/`.

The current `/refresh-cycles/` preview shows Pocket and Signal together with the same motion. A normal simulated minute has 53.6s growth and a 6.4s finish/reset; fast mode accelerates only growth. Controls include replay, full-cycle scrubbing, slow finish, delayed/offline holds and compact headers. No video asset is shipped, no dependency added, and no provider or production-app code changed. The reproduction follows the clip’s motion structure rather than embedding its pixels.

## Reference correction — traced positions and overlapping shrink

The user identified inaccurate dot positions/movement and an unwanted pause before shrinking. Replaced the approximate regular-grid orbit with 191 vector silhouettes sampled from the supplied clip at its native 30fps. Preserves original asymmetric positions, radius changes, pair timing and soft connected silhouettes. Compared twelve matched source/reconstruction frames from the opening, paired movement and reunion; these are saved locally in `/private/tmp/noat-trace-comparison.jpg`. The clip background and tick are excluded.

Shrink now starts 5.6 seconds into the finish, during the final inward reunion, and continues through the final settling frames. There is no separate hold or shrink phase. The first and last outline are identical for a seamless small-dot loop. Toolbar hit area accommodates the reference’s wider spread and stays centered; no layout movement. Current minute: about 53.67s growth plus 6.33s finishing motion. This corrects the previous hand-authored reproduction, which is no longer used. Prototype only, with no production data changes.

## Smaller finish with the original tick

The user now explicitly requests the tick from the supplied clip, followed by a quick shrink, superseding the earlier no-tick and simultaneous reunion/shrink preferences. Added traced tick silhouettes from the same source; its reveal begins at 5.83s, then the whole shape shrinks over 320ms beginning at 6.55s. The tick clears during the last half of that shrink. Reduced the entire toolbar animation by about 27%: the full circle is now 16px and the starting dot 4px. All dot spacing and trajectories scale together; hit targets stay fixed. Pocket uses a white tick and Signal a dark tick for contrast within their existing circle colours. No production changes.

Latest refinement: hold the completed circle and tick completely still for one second, then retain the 320ms shrink. Freeze the tick silhouette during that hold, and add a 1.5 SVG-unit rounded stroke for slightly stronger weight. The smaller 16px circle is unchanged.

Tick visibility refinement: increased the tick silhouette to 1.6× around the circle centre and its rounded outline from 1.5 to 2.5 SVG units. Keeps the one-second hold, smaller circle and quick shrink unchanged.

Final-circle refinement: smoothly enlarge only the gathered ending from 16px to 18px, leaving the moving-dot spread unchanged. Tick scale is now 1.65 with a lighter 1.5-unit outline. The shared ending scale also enlarges the tick; retain one-second hold and 320ms reset.
