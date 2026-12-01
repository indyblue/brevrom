# GH release runbook

Use this checklist whenever preparing a new GitHub release of the breviary. Generate all editions from the same reviewed source revision. The release has four PDF interiors and two reflowable EPUBs; generate the reader-facing release body from the [release-notes template below](#release-notes-template). The template is versioned source; the rendered notes belong with generated artifacts under `b/output/`, which Git ignores.

## Release lineup

Keep the public release notes grouped in this order: Amazon KDP standard editions, IngramSpark enlarged editions, then EPUBs last. Put general printing notes before the EPUB section. Link each POD service. Explain that higher page capacity allows for larger fonts in one volume; omit regional notes. Include each generated PDF's actual page count in the summary. EPUBs are reflowable and have no fixed page count.

### [Amazon KDP](https://kdp.amazon.com/) — Standard print

Compact editions using the traditional font size.

| Asset | Contents and use case | Format / intended POD option |
|---|---|---|
| `breviary-standard.pdf` | Latin/English day hours in parallel. Familiar small print for readers who value a compact everyday book. | 5.5 × 8.5 in, traditional 9 pt FreeSerif preset. Amazon KDP: paperback, black ink, white paper, no bleed. |
| `breviary-latin.pdf` | Latin liturgical text in two columns, with the traditional type and ornamental initials. For readers who pray primarily in Latin. English-only rubrics/calendar material remain English. | 5.5 × 8.5 in, traditional 9 pt preset. Amazon KDP: paperback, black ink, white paper, no bleed. |

### [IngramSpark](https://www.ingramspark.com/) — Enlarged print

Higher page capacity allows for larger fonts while keeping each bilingual edition in one volume.

| Asset | Contents and use case | Format / intended POD option |
|---|---|---|
| `breviary-compact.pdf` | Complete bilingual day hours, enlarged prayer text in a smaller one-volume format. | 7 × 10 in, 13.6 pt body. IngramSpark: perfect-bound paperback, B&W, **50 lb / 74 gsm white paper**, no bleed. |
| `breviary-enlarged.pdf` | Complete bilingual day hours for readers who prefer larger prayer text. The recommended PDF for readability when a larger book is acceptable. | 8.5 × 11 in, **16 pt body**. IngramSpark: same stock and binding as the compact edition. |

### EPUBs — Digital reading

| Asset | Contents and use case | Format / intended POD option |
|---|---|---|
| `breviary_br.epub` | Roman Breviary/day-hours menu: Ordinary, Psalter, seasons, saints, commons and appendix, with linked English pages. For an e-reader or reading app, including the tested KOReader workflow. | Reflowable EPUB; reader-controlled font size. No POD use. |
| `breviary_parvum.epub` | Little Office menu: four seasonal offices, Office for the Dead, appendix and supplemental psalter, with linked English pages. A smaller digital collection for Little Office users. | Reflowable EPUB; reader-controlled font size. No POD use. |

The EPUBs are distinct collections, not digital copies of each PDF layout. Do not substitute the old combined-menu `breviary.epub`, EPUB backups, or an unrevised legacy `b.pdf` for these assets. The PDF contents are the day hours; do not describe them as including a complete Matins cycle.

Within enlarged PDFs, Psalms, prayers, hymns, responses and rubrics scale proportionally. Smaller type is retained where the layout requires it, notably the full-width movable-feasts table, running headers and publication-date artwork. The calendar remains an actual table. The 16 pt size is a conventional large-print choice, not a universal accessibility guarantee.

## 1. Choose the source and check prerequisites

Record the source commit and intended tag/date. Build from the reviewed release state, without unrelated pending content edits. The build scripts use the working tree, including uncommitted changes; a release should identify the commit containing those changes.

```sh
git status --short
git rev-parse HEAD
```

Use [PRINT_RUNBOOK.md](PRINT_RUNBOOK.md) for fonts, LibreOffice/UNO, the Latin hyphenation dictionary, Podman and printer specifications. Use [EPUB_RUNBOOK.md](EPUB_RUNBOOK.md) for Calibre, the `docker` alias/runtime and EPUB checks. Recheck the printer's current paper/trim/page limits before each release; the print notes record the date last researched.

## 2. Generate the release files

From the repository root:

```sh
python3 container/build_print.py --edition standard --name breviary-standard
python3 container/build_print.py --edition latin --name breviary-latin
python3 container/build_print.py --edition large --width 7 --height 10 \
  --font-size 13.6 --inside 1 --name breviary-compact
python3 container/build_print.py --edition large --width 8.5 --height 11 \
  --font-size 16 --inside 1 --name breviary-enlarged
python3 container/build_epubs.py
```

PDFs and portable ODTs are generated under `b/output/print/`; EPUBs under `b/output/epub/`. The ODTs embed their illustrations. The standard PDF uses the same black-ink print preparation as the Latin edition while retaining both language columns and a larger binding margin than the old default export; its contents page uses a single column for reliable Writer pagination. These commands do not overwrite the historical `b/output/b.pdf` or `b/output/b.odt`.

Generate fresh files for every content release. Do not assume an older generated file contains the latest corrections. Keep the named format settings stable across releases unless deliberately revising that edition.

## 3. Verify the generated files

For each PDF:

- Check the actual page count and trim with `pdfinfo`; check embedded fonts with `pdffonts`.
- Check the body font and proportional smaller styles. Confirm the large edition is 16 pt, not the earlier 16.2 pt experiment.
- Check the TOC, several links/page references, facing-page gutter direction, automatically inserted blank pages, and opening/closing content.
- Inspect representative Psalms, prayers, hymns and rubrics, the actual movable-feasts grid, calendar dates, and the occurrence/concurrence tables. Do not replace tables with prose to save space.
- Check missing-reference messages, text clipping/overlap and text near the trim edge. Print a few sample pages at 100% for a size check.

The standard and Latin files must remain within KDP's limit for the chosen trim/paper (currently 828 pages on white paper). The two enlarged files must remain within IngramSpark's **1,200-page** ceiling for the specified white stock. Include any blank-page rounding in the budget. The existing inside margins are 0.875 in for the two KDP editions and 1 in for the two IngramSpark editions. Do not reduce prayer text or gutters silently if new content crosses a limit: report the count and revise the edition deliberately.

For EPUBs:

```sh
python3 container/build_epubs.py --check b/output/epub/breviary_br.epub
python3 container/build_epubs.py --check b/output/epub/breviary_parvum.epub
```

Inspect `b/output/epub/validation.json` and conversion logs. Open both EPUBs in the intended reader and spot-check navigation, cross-file references, accented Latin/ligatures, drop caps and Advent Little Office spacing. The script's structural checks are not the full EPUBCheck standards suite. EPUB font sizes depend on reader settings, not the PDF point sizes.

## 4. Prepare attachments and release text

Before staging, generate `b/output/RELEASE_NOTES.md` from the versioned template and the actual PDF page counts. This reads existing PDFs using Poppler's `pdfinfo`; it does not rebuild any books. Only the template belongs in version control.

```sh
python3 - <<'PYCOUNTS'
from pathlib import Path
import re
import subprocess

runbook = Path('docs/GITHUB_RELEASE_RUNBOOK.md').read_text()
match = re.search(
    r'^### Release notes template\n\n```markdown\n(.*?)^```[ \t]*$',
    runbook, re.MULTILINE | re.DOTALL)
if not match:
    raise RuntimeError('Release-notes template block not found in runbook')
text = match.group(1)
for name in ('breviary-standard.pdf', 'breviary-latin.pdf',
             'breviary-compact.pdf', 'breviary-enlarged.pdf'):
    info = subprocess.check_output(
        ['pdfinfo', str(Path('b/output/print') / name)], text=True)
    match = re.search(r'^Pages:\s+(\d+)', info, re.MULTILINE)
    if not match:
        raise RuntimeError(f'No page count found for {name}')
    token = '{{pages:' + name + '}}'
    if text.count(token) != 1:
        raise RuntimeError(f'Expected exactly one page-count placeholder for {name}')
    count = int(match.group(1))
    text = text.replace(token, f'{count:,}')
    print(f'{name}: {count:,} pages')
if '{{' in text:
    raise RuntimeError('Unresolved release-note placeholder')
notes = Path('b/output/RELEASE_NOTES.md')
notes.parent.mkdir(parents=True, exist_ok=True)
notes.write_text(text)
print(f'Generated {notes}')
PYCOUNTS
```

Stage only verified deliverables. The following command refuses to overwrite an existing staging directory; use a fresh directory for a new candidate.

```sh
python3 - <<'PY'
from pathlib import Path
import hashlib
import shutil

stage = Path('b/output/gh-release')
stage.mkdir(exist_ok=False)
assets = [
    *(Path('b/output/print') / name for name in (
        'breviary-standard.pdf', 'breviary-compact.pdf',
        'breviary-enlarged.pdf', 'breviary-latin.pdf')),
    *(Path('b/output/epub') / name for name in (
        'breviary_br.epub', 'breviary_parvum.epub')),
]
for source in assets:
    shutil.copy2(source, stage / source.name)
shutil.copy2('b/output/RELEASE_NOTES.md', stage / 'RELEASE_NOTES.md')
checksums = []
for file in sorted(stage.iterdir()):
    checksums.append(hashlib.sha256(file.read_bytes()).hexdigest() + '  ' + file.name)
(stage / 'SHA256SUMS').write_text('\n'.join(checksums) + '\n')
PY
```

The six reading files, `RELEASE_NOTES.md` and `SHA256SUMS` are the normal attachments. Portable ODTs may be offered as optional editable sources, clearly labelled by edition; they are not required for reading or POD upload. Keep build logs, `.bak` files, experiments and machine-specific verification reports out of the reader download list.

Review `b/output/RELEASE_NOTES.md` for the release's actual content changes and any material limitations before staging. If a wording or edition-description change should persist across releases, edit the template block below and regenerate. Use downloadable PDF page counts, rather than estimates or printer-added blank pages. Keep the generated notes out of commits; attach the staged copy to the GitHub release and use it as the release description.

### Release notes template

```markdown
# Breviarium Romanum — PDFs and EPUBs

Choose the edition that suits how you pray and read. The PDF editions contain the Roman day hours.

## [Amazon KDP](https://kdp.amazon.com/) — Standard print

Compact editions using the traditional font size.

- **Standard bilingual — `breviary-standard.pdf`:** **{{pages:breviary-standard.pdf}} pages**, Latin and English in parallel, using the traditional 9 pt font preset on 5.5 × 8.5-inch pages. A compact everyday edition.
- **Latin-only — `breviary-latin.pdf`:** **{{pages:breviary-latin.pdf}} pages**, Latin liturgical text in two columns, using the traditional 9 pt preset on 5.5 × 8.5-inch pages. For readers who pray primarily in Latin. Rubrics and calendar material available only in English remain in English.

Both interiors are prepared for a KDP paperback with **black ink on white paper, without bleed**.

## [IngramSpark](https://www.ingramspark.com/) — Enlarged print

Higher page capacity allows for larger fonts while keeping each bilingual edition in one volume.

- **Compact enlarged print — `breviary-compact.pdf`:** **{{pages:breviary-compact.pdf}} pages**, bilingual day hours, with 13.6 pt prayer text on 7 × 10-inch pages. A smaller one-volume option for readers who want larger text than the standard edition.
- **Larger print — `breviary-enlarged.pdf`:** **{{pages:breviary-enlarged.pdf}} pages**, the same bilingual day hours, with 16 pt prayer text on 8.5 × 11-inch pages. The recommended edition for readers who prefer larger type, also in one volume.

Both interiors are prepared for an IngramSpark **black-and-white, perfect-bound paperback on 50 lb / 74 gsm white paper, without bleed**. This paper option provides the page capacity these editions require. They are not interchangeable with KDP or Lulu upload files.

Rubrics and other prayer-section text grow proportionally with the prayers. Tables and other material constrained by the layout may use smaller type. The movable-feasts calendar remains a table.

## Before printing

Print PDFs at their stated size, without shrinking them to fit another paper size. These are interior files; POD production also requires a separate cover sized for the chosen printer, paper and final page count, and a physical proof before ordering multiple copies.

`SHA256SUMS` provides checksums for the release downloads.

## EPUBs — Digital reading

Use an EPUB for adjustable text size on an e-reader or in a reading app. These are reflowable collections with no fixed page count, rather than copies of the PDF page layouts; they are for digital reading rather than POD.

- **Roman Breviary — `breviary_br.epub`:** Ordinary, Psalter, seasons, saints, commons and appendix, with linked English pages.
- **Little Office — `breviary_parvum.epub`:** the four seasonal offices, Office for the Dead, appendix and supplemental psalter, with linked English pages.

Use an EPUB-compatible reader such as KOReader; presentation can vary between readers.
```

## 5. Prepare the GitHub release when requested

Create a draft for the intended tag/commit, paste the generated `b/output/gh-release/RELEASE_NOTES.md` as its description and attach the staged files. Check that attachment names agree with the description, all six reading files are present and the tag points to the source used for the build. Review the concrete draft before publishing when publication has not already been authorized. This runbook does not itself publish anything.

PDFs are interior files. A POD order/publication also needs a cover made for that printer, paper and final page count, plus printer preflight and a bound proof. The IngramSpark interiors are not interchangeable with KDP or Lulu files merely because a trim name matches. Lulu is an alternative for a separately prepared layout; none of these attachments is labelled as a Lulu-ready interior.
