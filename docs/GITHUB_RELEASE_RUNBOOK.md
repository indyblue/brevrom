# GH release runbook

Use this checklist whenever preparing a new GitHub release of the breviary. Generate all editions from the same reviewed source revision. The release has four PDF interiors and two reflowable EPUBs; generate the reader-facing release body from the [release-notes template below](#release-notes-template). The template is versioned source; the rendered notes belong with generated artifacts under `output/`, which Git ignores.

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

## Build and verify

Follow the [setup instructions](../readme.md). Use a clean source revision and run the full build.

```sh
node build.js -j 4
node tests/check.js
```

Inspect representative prayer pages, calendar tables and cross-references. Check both EPUBs in the intended reader. Review the page count and current printer requirements before ordering.

## 1. Prepare attachments and release text

Generate the release notes from the actual PDF page counts. Review the text and edit the template below if any wording needs to change for future releases.

```sh
node - <<'JS'
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const doc = fs.readFileSync('docs/GITHUB_RELEASE_RUNBOOK.md', 'utf8');
const template = doc.split('\n### Release notes template\n\n```markdown\n')[1].split('\n```')[0];
const notes = template.replace(/{{pages:([\w-]+\.pdf)}}/g, (_, file) => {
  const info = execFileSync('pdfinfo', ['output/pdf/' + file], {encoding:'utf8'});
  return Number(info.match(/^Pages:\s+(\d+)/m)[1]).toLocaleString('en-US');
});
if (notes.includes('{{')) throw Error('Unresolved release note placeholder');
fs.writeFileSync('output/RELEASE_NOTES.md', notes + '\n');
JS
```

Stage the six books, reviewed notes and checksums in a new directory. Keep generated files out of Git.

```sh
(
  set -e
  cd output
  mkdir gh-release
  cp pdf/breviary-{standard,latin,compact,enlarged}.pdf epub/breviary_{br,parvum}.epub RELEASE_NOTES.md gh-release/
  cd gh-release
  sha256sum *.pdf *.epub RELEASE_NOTES.md > SHA256SUMS
)
```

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

## 2. Prepare the GitHub release when requested

Create a draft for the intended tag/commit, paste the generated `output/gh-release/RELEASE_NOTES.md` as its description and attach the staged files. Check that attachment names agree with the description, all six reading files are present and the tag points to the source used for the build. Review the concrete draft before publishing when publication has not already been authorized. This runbook does not itself publish anything.

PDFs are interior files. A POD order/publication also needs a cover made for that printer, paper and final page count, plus printer preflight and a bound proof. The IngramSpark interiors are not interchangeable with KDP or Lulu files merely because a trim name matches. Lulu is an alternative for a separately prepared layout; none of these attachments is labelled as a Lulu-ready interior.
