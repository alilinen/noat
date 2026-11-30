# Noat fonts

`font-0` through `font-3`: DM Sans, weights 400/500/600/700.
`font-4` and `font-5`: IBM Plex Mono, weights 400/500.

The original TTF files are retained as sources. The app serves WOFF2 copies,
converted with FontTools 4.65.0 (`font.flavor = 'woff2'`, `recalcTimestamp=False`).
No subsetting or font replacement was performed. Conversion checks verified
identical character maps, character widths, vertical ascent/descent and every
glyph outline. Preserve these checks when regenerating fonts.

The PWA excludes TTF sources from its offline cache. WOFF2 files for both themes
are cached, including when only one theme was used online. Original SIL OFL
licences remain in `static/licenses/dm-sans-OFL.txt` and
`static/licenses/ibm-plex-mono-OFL.txt`.
