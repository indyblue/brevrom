# Print editions (specifications checked 1 December 2026)

The existing `clp` preset is 5.5 × 8.5 inches with **9 pt FreeSerif** body text, 8 pt small text, 7.5 pt small rubric headings and 95% horizontal text scaling. The historical `Az6` Amazon preset is 6 × 9 inches with the same type sizes. These are in `b/content/styles.php`; the old production notes are `tools/legacy/docs/legacy/print-notes.txt`.

## UK options

All three below serve UK readers. Font size is a layout choice; the useful constraint here is the number of pages the binding and paper allow. Limits below refer to the particular paperback configuration, not every product a company sells.

| Service | Relevant trim sizes | Paperback page limits | Margins and gutter | Suitability |
|---|---|---|---|---|
| Amazon KDP | 5.5 × 8.5, 6 × 9, 7 × 10, 8 × 10; also 8.5 × 11 | Black/white: 24–828 through 8 × 10; 24–590 at 8.5 × 11. Cream: 776 and 550 respectively. | Non-bleed outer/top/bottom minimum 0.25 in; inside minimum 0.375/0.5/0.625/0.75/0.875 in for 24–150/151–300/301–500/501–700/701–828 pages. Inside is the total binding-side margin, not an additional amount. | Convenient for the traditional Latin edition and Amazon.co.uk orders. Lower page ceiling limits the enlarged bilingual edition. |
| Lulu | Pocket 4.25 × 6.875; Digest 5.5 × 8.5; A5 148 × 210 mm; Trade 6 × 9; Executive 7 × 10; Letter 8.5 × 11 | Perfect-bound 32–800; coil 2–470; casewrap 24–800. | Recommends 0.5 in safety margins. Total inside: 0.5 in below 60 pages; 0.625 at 61–150; 1 at 151–400; 1.125 at 400–600; 1.25 above 600. | Useful for private/direct orders, and coil binding where applicable. UK printing facilities; nearest printer is used when possible, not guaranteed. |
| **IngramSpark** | White-paper custom paperbacks from 4 × 6 to 8.5 × 11; standard 7 × 10 also available | B&W 50 lb / 74 gsm white: **18–1,200**. Cream: 18–1,050. Other paper options have lower limits. | Recommends at least 0.5 in on every side. These thick-book builds use **1 in total inside**, mirrored, and 0.5 in outside/top/bottom. | Best fit for maximizing readable type in one bilingual volume. The 1,200-page limit requires the specified white stock. |

Primary sources:

- [KDP trim, page-count and margin specifications](https://kdp.amazon.com/en_US/help/topic/GVBQ3CMEQW3W2VL6).
- [KDP UK proof/author-copy ordering](https://kdp.amazon.com/en_US/help/topic/GVEG4YA9G2T7N6DR).
- [Lulu binding page limits](https://help.lulu.com/en/support/solutions/articles/64000255480-publishing-the-basics), [creation guide, margins and trim dimensions](https://assets.lulu.com/media/guides/en/lulu-book-creation-guide.pdf), [UK manufacture and shipping](https://help.lulu.com/en/support/solutions/articles/64000255307-shipping-faq).
- [IngramSpark file guide, including page-limit matrix on printed p.40](https://www.ingramspark.com/hubfs/downloads/file-creation-guide.pdf), [paper and custom trim options](https://www.ingramspark.com/plan-your-book/print/trim-sizes).

## Readability and the one-volume constraint

The [Macular Society's document guidance](https://www.macularsociety.org/professionals/preparing-documents/) recommends 16 pt, with 14 pt as a compromise, left alignment, plain fonts and generous line spacing. Individual readers differ. This book's one-volume requirement forces a compromise on line spacing and column width; the generated editions are proofs to try at actual size, rather than a guarantee of suitability for a particular reader.

The enlarged editions preserve the paired Latin/English columns. FreeSerif remains familiar but is no longer horizontally compressed; black text, plain headings, normal-size initials and left alignment make it clearer. The original type-size ratios in the prayer sections are preserved: for example the small-text styles remain 8/9 of body size and small rubric headings 7.5/9. Rubrics within prayer text remain proportional. Page headers use 10.5 pt. The default is proportional enlargement. Only layout-constrained material (the full-width calendar grid, running headers and publication-date artwork) retains smaller type. The movable-feasts spreadsheet remains the original full-width grid, at a smaller font so all its columns fit. All years 2020–2059 and their eleven fields are retained. This reference material is an explicit exception to enlargement of the prayer text.

A separate full-width interleaved trial at 16 pt DejaVu Sans required 2,003 pages even at 8.5 × 11 inches. It was therefore rejected for this one-volume project.

### Efficient sizing model

For otherwise identical layouts, a useful local approximation is:

```
P ≈ C × f² / ((W − inside − outside) × (H − top − bottom))
f_target ≈ f_measured × sqrt(P_limit / P_measured)
```

`P` is pages, `f` is body points, and dimensions/margins are inches. Font size affects both characters per line and lines per page, hence the square rather than a linear font-to-page relationship. In a narrow range, a straight-line approximation is also usable. Tables, paragraph endings, page breaks, headers and TOC reflow introduce discontinuities, so a final render is necessary.

Measured paired-column trials with 0.875 in inside and 0.5 in outer margins:

| Trim | Font | Rendered pages | Fitted C |
|---|---:|---:|---:|
| 7 × 10 | 14 | 1,256 | 324.4 |
| 8 × 10 | 16 | 1,401 | 326.3 |
| 8.5 × 11 | 18 | 1,461 | 321.3 |

Mean C is about 324, within roughly 1% of these measurements. Increasing inside margin to 1 inch and preserving prayer-text proportions while keeping reference material compact changes the pagination slightly. The compact edition uses 13.6 pt at 7 × 10. The larger edition now uses a conventional 16 pt at 8.5 × 11, deliberately reduced from the earlier 16.2 pt trial for a slightly thinner book; these are bounded practical choices, not a claim of a globally optimal font down to arbitrary fractions of a point. The compact version prioritizes form factor; the larger version prioritizes type size. Both retain the complete bilingual content in one volume.

## Reproduce a release

Requirements: the existing Podman `brevrom` image/container, LibreOffice/UNO, `unopkg`, Python `lxml`, installed repository fonts. The build installs the repository Latin hyphenation extension into its own temporary LibreOffice profile. It copies sources to a temporary directory and leaves `b/output/b.odt` and `b/output/b.pdf` untouched.

```sh
python3 container/build_print.py --edition standard --name breviary-standard
python3 container/build_print.py --edition latin --name breviary-latin
python3 container/build_print.py --edition large --width 7 --height 10 \
  --font-size 13.6 --inside 1 --name breviary-compact
python3 container/build_print.py --edition large --width 8.5 --height 11 \
  --font-size 16 --inside 1 --name breviary-enlarged
```

Outputs are PDF, portable ODT (illustrations embedded), and PHP render log in `b/output/print/` (git-ignored). Export includes automatically inserted blank pages and repeatedly updates the TOC and page references. The interior PDF has no bleed and uses the exact trim dimensions, with no crop marks. Covers must be generated separately for the chosen printer, stock and final page count; these are interior proofs, not complete publication packages. A printer upload and physical proof remain the final manufacturing check.

The standard bilingual release retains the original 9 pt type sizes and both language columns. Its TOC uses a single column to avoid the same Writer column-layout problem encountered in the Latin workflow.

The Latin release uses the old `x=1` method, two columns, 9 pt FreeSerif and the 5.5 × 8.5 preset. Rubrics/calendar/source material supplied only in English remain in English: “Latin-only” describes the liturgical parallel text, not a newly translated all-Latin book. It now automatically selects Latin headings, accepts multi-digit cell-style suffixes, and gives sections/tables unique names. The release builder converts the historical column sections into native two-column page masters, with single-column calendar/table pages, to avoid a Writer pagination hang. All illustrations are embedded, so the Latin export skips the hanging updateLinks call and still refreshes pagination, indexes and reference fields. The movable-feasts object gets explicit dimensions rather than invalid `auto` dimensions.


## Final verified interiors

| PDF | Body size | Trim | Pages | Intended printer |
|---|---:|---|---:|---|
| `b/output/print/breviary-standard.pdf` | Traditional 9 pt preset | 5.5 × 8.5 in | 775 | KDP, black ink, white paperback |
| `b/output/print/breviary-compact.pdf` | 13.6 pt | 7 × 10 in | 1,187 | IngramSpark, B&W, 50 lb white paperback |
| `b/output/print/breviary-enlarged.pdf` | 16 pt | 8.5 × 11 in | 1,170 | IngramSpark, same stock/binding |
| `b/output/print/breviary-latin.pdf` | Traditional 9 pt preset | 5.5 × 8.5 in | 417 | KDP, black ink, white paperback |

Recommendation: the 16 pt version for prayer readability; choose the 13.6 pt version when the smaller form factor takes priority. The earlier 16.2 pt trial had 1,196 pages; the chosen 16 pt version intentionally leaves more space below the page ceiling. Final counts come from the actual PDFs. The Latin preset retains historical horizontal compression, so PDF font extraction reports approximately 8.77 pt despite the 9 pt ODT setting.

The final PDFs were checked across every page: no missing-reference error messages or text within 17 pt of the page edge. All contain the actual movable-feasts grid including 2020–2059. Fonts are embedded. Representative prayer, rubric and calendar pages were inspected. `b/output/print/verification.json` records the checks. Blank-page rounding may bring the standard/compact/Latin interiors to 776/1,188/418 physical pages, still within their limits. No cover or printer upload has been produced.

For the complete publication lineup, packaging checklist and reader-facing text, see [GITHUB_RELEASE_RUNBOOK.md](GITHUB_RELEASE_RUNBOOK.md) and its [embedded release-notes template](GITHUB_RELEASE_RUNBOOK.md#release-notes-template).

## Editing an ODT manually

Install the repository's TTF fonts from `b/font` (FreeSerif, Old London and FancyVR) and add `b/hyph/dict_la-va-github.oxt` through LibreOffice's extension manager. These paths are relative to the repository root.

Open the ODT in Writer, enable editing if necessary, and update all indexes and fields before exporting. Repeat the update after any layout edits. Export as PDF with automatically inserted blank pages included. ODTs produced by the current builder embed illustrations; older release ODTs may require the accompanying `Images` directory beside the document.
