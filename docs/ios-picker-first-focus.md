# iOS picker first-focus scrolling

An opt-in iOS 27 report reproduced a native gesture-routing failure on the first search focus. With the software keyboard open, the results had 199px of visible height and 8,778px of content, but their scroll position stayed at zero. The document moved up to 457px despite the fixed-body lock. The morph was already finished. Dismissing and reopening the keyboard produced the same list dimensions, with list scrolling and no document movement.

The exact browser-internal cause remains unconfirmed. A similar [first-focus searchable-select report](https://github.com/adobe/react-spectrum/issues/10925) is open upstream. [WebKit documents keyboard-open scrolling despite overflow:hidden](https://bugs.webkit.org/show_bug.cgi?id=198244).

The picker now contains single-finger touch gestures explicitly on iOS when the search input is focused and the visual viewport is reduced by the keyboard. It cancels the native viewport pan and updates only the results' scroll position. A bounded exponential coast retains momentum; another touch, input, blur, wheel, key press, viewport resize or unmount stops it. Reduced motion disables the coast. Taps, selection inside the search field, multi-touch zoom, desktop/other browsers and keyboard-free native scrolling are preserved. The existing fixed-body lock still restores the original page position on close.

The change is isolated to the currency picker. No animation timing, appearance, autofocus timing, preferences, data retrieval or offline behavior changes are intended.

## Validation boundary

The supplied physical-device trace establishes the original failure. The new WebKit touch-event regressions failed before the safeguard and passed afterwards. They exercise containment, scrolling, momentum, boundaries, short lists, accidental-click suppression, normal taps, pinch zoom, reduced motion, cleanup and non-iOS passthrough. Existing browser regressions cover native desktop wheel scrolling and picker layout/focus.

Desktop WebKit does not recreate the native iPhone software-keyboard transition, so device evidence was required in addition to these tests.

## Device confirmation — 29 November 2026

The subsequent `picker-first-focus-2` report confirmed the fix on the same iPhone in Safari (not standalone mode). During the first keyboard opening, the first swipe moved listY from 0 to 61px; further swipes and momentum reached 447px. Both pageY and visibleTop remained at 0 throughout, and the picker stayed at 12px with search focused until the user closed it. Closing released the page lock and returned focus to the add button. The same trace checker that rejected the original report now passes: listMoved=447, pageMoved=0, pageLocked=true.

After this confirmation, the temporary recorder, query-parameter activation and its dedicated tests were removed. The scrolling safeguard and its touch regressions remain unchanged. The raw device reports were not added to the repository.
