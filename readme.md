# Brevrom

Brevrom assembles the Latin and English offices in Node and passes the resulting TD directly to Texdown. Everything generated stays in this checkout under [output](output/).

## Build

Use Node 22 or newer. Build the sibling [root](../root) checkout with `pnpm install` and `pnpm build:pdf`. Set `TD_ROOT` to use a different checkout. Texdown needs its built Hypher dictionaries, fonts, chant assets and browser bundles. Print uses the four FreeSerif OTFs in `/usr/share/fonts/gnu-free` or `TD_FONT_DIR`. EPUB packaging uses Calibre's `ebook-convert`. Verification uses Poppler, `unzip` and `xmllint`.

```sh
node build.js -j 4
node tests/check.js
```

Run `node build.js` for a serial build. Choose one target by appending `web`, `epub`, `br`, `parvum`, `print`, `standard`, `latin`, `compact` or `enlarged`. Set `SOURCE_DATE_EPOCH` for both commands to reproduce a particular publication date in UTC.

| Directory | Contents |
| --- | --- |
| [output/web](output/web/) | Static reader. Serve this directory over HTTP and open `index.html`. The existing site can also serve it under `/brevrom/`. |
| [output/epub](output/epub/) | Roman Breviary and Little Office, each with its own menu and linked chapters. |
| [output/pdf](output/pdf/) | Standard bilingual and Latin day hours at 5½ × 8½ in, compact at 7 × 10 in and enlarged at 8½ × 11 in. |
| [output/td](output/td/) | Exact Texdown inputs for inspection. One file per print profile and one tree per digital edition. Each build replaces these copies. |

## Line art

Keep the original PNGs in [assets/images](assets/images/). To use a reviewed vector, add an SVG beside its PNG with the same base name and aspect ratio. Leave the office reference unchanged. Without a matching SVG, every edition keeps the original PNG. The frontispiece, Crucifix, St. Joseph Patron of the Church, Transfiguration, Dedication of St. Michael and Separator 4 currently use that fallback.

Print uses native vector paths and requires a Texdown checkout with SVG support in the parallel PDF renderer. The web reader prefers SVG. EPUB builds render each referenced SVG once per book with the same grayscale PNG converter used for chants. Only images referenced in the digital offices are included. Currently the Crucifix is the sole digital illustration.

Use `node build.js epub --images svg` to package SVGs directly, or `node build.js web --images png` for PNG output. The flag affects digital illustrations only. Generated PNGs stay in the output or the temporary EPUB build directory.

## Bilingual print columns

The `bilingual` settings in [src/print.js](src/print.js) apply to standard, compact and enlarged PDFs. `parallelWidth: 0.47` gives Latin 47% of the text width after the column gap. `parallelPosition: 'inside'` keeps Latin next to the binding. Use `'outside'` for the outer edge, or `'left'` or `'right'` for a fixed side. Position changes preserve line and page breaks.

## Edit the texts

Start with [offices](offices/). Each file lists sections in reading order. For example, `psalms/109#verses` reads the `[verses]` section of [Latin](texts/la/psalms/109.td) and [English](texts/en/psalms/109.td). A bare key uses the office's own file. Reuse a key wherever the same passage recurs.

Blank lines inside a text section separate aligned blocks. A hymn stanza can have a different number of lines in each language. A one-language section spans the page. Print normally uses a single heading or instruction and parallel body text. Prefix a reference with `single` or `parallel` to override the default.

In the office lists, blank lines add space. `@route` starts a digital page, `@anchor` names a destination, and `@page` starts a print page. Use `print` or `digital` before a single line, or `[print]`, `[digital]` and `[both]` to switch a whole passage.

[Calendar calculations](src/calendar.js) generate the title date and one full page of movable feasts starting three years before publication. Other calendars and precedence tables are edited as texts. The books give the arranged offices, without selecting a daily office for the reader.

[Checks](tests/check.js) compare text and navigation with the migration baseline, verify links, validate EPUB markup and check printed margins, fonts and destinations. Review intentional text changes before updating the corresponding [snapshot](tests/parity.json). See the [release runbook](docs/GITHUB_RELEASE_RUNBOOK.md) for print specifications and packaging.
