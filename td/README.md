# Brevrom with Texdown

Run these from the Brevrom checkout. The first command builds the static reader, both EPUBs and four PDF interiors. The second verifies all seven outputs.

```sh
python3 td/build.py
python3 td/check.py
```

Choose one target with `python3 td/build.py web`, `epub`, `print`, `standard`, `latin`, `compact` or `enlarged`. Add `-j 4` for parallel PDF builds on a machine with adequate memory. Set `SOURCE_DATE_EPOCH` to control the printed publication date in UTC.

## Requirements

- Node 22 or newer and a built sibling checkout of `../root`. Set `TD_ROOT` to its absolute path for another location. Run `pnpm install` and `pnpm build` there first. Brevrom uses the Texdown parser, PDF compositor, PDFKit, Hypher, reader controls, fonts and chant assets from that checkout.
- Python 3.10 or newer with lxml. EPUB packaging uses Calibre's `ebook-convert` and the existing Brevrom package validator. Full verification also uses Poppler's `pdfinfo`, `pdffonts` and `pdftotext`.
- The four GNU FreeSerif OTFs in `/usr/share/fonts/gnu-free` or `TD_FONT_DIR`. Keep the Brevrom artwork, fonts, menus and reader assets in `b/`.

The build runs independently of PHP, Writer and the container. It replaces generated directories under `b/output/td/`. Keep edits in source. The existing site and release workflow continue to use the legacy generator.

## Outputs

- Serve `b/output/td/web/` as a static document root. Start at `index.html`. The 67 office pages live under `b/w/` and use .html URLs. Chant rendering needs HTTP and falls back to the supplied text.
- `breviary_br.epub` and `breviary_parvum.epub` use the Roman and Little Office reading orders. `epub/` holds their intermediate HTML.
- `breviary-{standard,latin,compact,enlarged}.pdf` are typeset directly. The 5.5 × 8.5 inch books use 9 pt FreeSerif. The 7 × 10 and 8.5 × 11 inch editions use 13.6 and 16 pt respectively, with plain serif initials. The Latin book keeps English-only front matter and rubrics as supplied.

## Editing

The starting point is the published arrangements at Brevrom commit `f4a2240`. The TD sources are independent of subsequent PHP edits. There is no date-driven office calculation or ODT export.

- `text/office/` holds the reading order for each digital route. `text/print/diurnale.td` includes eight sections in book order. Each section records the shorter print arrangements and page breaks.
- `text/shared/` holds 4,409 named sections grouped by subject and initial. Search a phrase or reference with `rg` before editing. Passages used once can stay inline. References can include other sections. Cycles, missing resources and duplicate names fail the build.
- Blank lines separate rows. Consecutive Latin and English paragraphs form one aligned row. A stanza can have several paragraphs on each side. An untagged paragraph spans the available width.

```text
anchor. example

p[la](Head2). Ad Laudes
p[en](Head2). At Lauds

use. collects/aperi-domine-os-meum-ad-benedicendum
```

Texdown parses the paragraphs and inline markup. Brevrom handles the surrounding instructions in `book.js`. In print, `use.` keeps both sides of a pair. `select.` chooses English in a bilingual book and Latin in the Latin book. Put `single.` immediately above an inline pair for the same choice. A link such as `[$[#credo]Link$]` becomes a clickable folio in print. Digital links resolve locally first and then in book order. Use an explicit relative .td path before the fragment when necessary.

Use `↵` for a forced line break and `‖` between a short chapter label and its citation. The print reader understands `day.`, `image.`, `page.`, `space.`, `rule.` and `table.`. The three small, pipe-separated datasets in `text/tables/` are specific to the breviary. The final row of each precedence grid supplies the rotated column labels. The movable feasts cover 2020–2059.

## Proofing

Texdown composes paragraphs with language-specific hyphenation. The paginator chooses breaks across each section, keeps headings with following text and adjusts interline and paragraph spacing to align the bottom edges. Section endings can finish short. References are remeasured until their digit counts stabilize. The build rejects overfull lines, missing body glyphs, unresolved references and page counts above the edition limits.

At migration, normalized text was compared with both sides of the PHP web output, the Kindle HTML and the three print streams before Writer layout. The two packaged EPUBs were also compared in spine order. The Roman book restores 84 Ordinary headings in each language and fills in the publication date. Navigation labels and spine counts stayed the same.

`check.py` verifies links, menu reachability, EPUB packages, print streams, grids, trim sizes, embedded fonts, destinations and word bounds. `parity.json` records the normalized migration text and navigation, excluding generated dates and spacing. After an intentional edit, compare `python3 td/check.py --snapshot` with that file and update only reviewed differences. Inspect representative pages and the target devices before a release.
