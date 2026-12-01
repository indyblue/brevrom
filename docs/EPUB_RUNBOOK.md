# Building the Kindle EPUBs

From the repository root, run:

```sh
python3 container/build_epubs.py
```

The command produces both books:

- `b/output/epub/breviary_parvum.epub`: the Little Office menu, including the four seasonal offices, Office for the Dead, appendix, supplemental psalter, and the English pages linked from that menu.
- `b/output/epub/breviary_br.epub`: the Roman Breviary menu, including the Ordinary, Psalter, seasons, saints, commons and appendix, with its linked English pages.

Both retain the existing title, **Breviarium Romanum**, and author, **Catholic Church**. The primary language is marked as Latin; included English pages are retained. `breviary.epub` was the historical combined-menu experiment and is not one of these two outputs.

## Requirements

This workflow is tested on this Linux machine with:

- Python 3 and `lxml` (`python-lxml` in the system package manager).
- Rootless Podman exposed as the `docker` command, as in the existing Docker instructions.
- The running `brevrom` container. Its exact image is used for rendering, including its PHP extensions and configuration.
- The distro Calibre installation and `ebook-convert` on PATH. The tested version is 9.19.0, with its Python library in `/usr/lib/calibre`.

No Apache, HTTrack, browser, Node packages, or manually edited mirror is required. This command uses the current working tree, so reviewed but uncommitted content changes can be tested.

```sh
# Inspect the PHP container and Calibre version:
docker ps --filter name=brevrom
ebook-convert --version

# Choose another runtime container or output directory:
python3 container/build_epubs.py --container brevrom --output b/output/epub

# Use one worker for troubleshooting or a serial comparison:
python3 container/build_epubs.py --jobs 1 --output b/output/epub-serial
```

`--jobs` accepts 1–4 and defaults to 4. The builder warms the cross-file bookmark map once, renders pages concurrently, and converts the two books concurrently. A comparison of serial and parallel builds confirmed identical document/resource contents, reading order and navigation after normalizing generated metadata and IDs. Example timings on this machine were 20.0 seconds serial versus 12.6 seconds with the default workers, for both books together. Timings vary with machine load and software versions.

## What the command does

1. Copy the current source into a temporary directory, excluding Git data and generated outputs.
2. Start a temporary PHP-FPM container using the running container's image. The source mount is read-only, and its temporary port is bound to loopback. The live service and its bookmark cache are not changed.
3. Split `b/htm_k.htm` at its existing `sec1` and `sec3` markers to create the two menus automatically. To change book contents, edit the repository menu rather than a downloaded mirror.
4. Render the linked Kindle pages and follow their local page dependencies. This is real PHP rendering, including `b/htm_links.php`; it is not a copy of raw PHP source. Both Latin and linked English pages are included.
5. Rewrite local page URLs to relative HTML paths, copy the required assets, and verify every local file and fragment target before conversion. The current menu reaches 71 rendered pages across the two books.
6. Apply the presentation previously supplied by `first-letter.js --epub --brev -cfl-drop`: explicit drop-cap spans, ornamental initials and borders, verse-initial bold-span removal, and splitting the opening drop-cap paragraphs at their line breaks. The markup changes happen before conversion; final drop-cap sizes and the historical indentation adjustment are applied to the EPUB CSS afterward, matching the original tool. No external Node postprocessor is required.
7. Run Calibre using the existing chapter/TOC selectors and breadth-first traversal. The depth limit is increased from 5 to 100 so cross-file dependencies are not silently omitted. Hyphenation is retained.
8. Check both EPUBs. Only after both pass are the output files replaced. An existing output is backed up as `*.epub.bak`. Those backups represent the previous successful build, not an archive of every build.
9. Remove the temporary source, containers and Calibre copy. Generated outputs stay under the ignored `b/output` directory.

## Why the cross-file link repair stays

The source commonly writes a bookmark reference such as `#orLauds` when the target lives in another chapter. `b/htm_links.php` builds an anchor-to-page map, and `b/htm_k.php` uses that map to turn the reference into a Kindle page URL. The exporter runs that existing logic with a fresh cache and then translates the resulting URL into a relative file reference. Calibre can consequently retain the destination after splitting HTML into EPUB chapters.

Do not bypass the helper with `x=1`: that emits intermediate source and skips the link repair. Do not substitute a naive PHP-file download or strip fragments. The pre-conversion and post-conversion link checks are both necessary.

## Calibre and soft hyphens

The installed Calibre EPUB plugin was manually customized to preserve soft hyphens by commenting out its ADE character-stripping statements. The installed file currently has empty Python `if` blocks, which causes an `IndentationError` during an ordinary conversion. `ebook-convert --version` alone does not detect this.

The builder does not modify that installation. It copies Calibre's Python library into its temporary working directory and removes the entire character-stripping block there. `CALIBRE_PYTHON_PATH` selects this private copy. This both avoids the syntax error and preserves soft/nonbreaking hyphens. The patch is checked and compiled; the build stops if a future plugin version changes the expected block.

For another distro library location, set `CALIBRE_PYTHON_PATH` to the installed library root before running the builder. Standalone Calibre bundles, Windows and macOS layouts have not been tested. Future Calibre upgrades should be validated against the produced books rather than assumed compatible.

## Checks and review

The output directory contains:

- The two EPUBs and previous-success backups, if any.
- `parvum-convert.log` and `br-convert.log`, with complete Calibre output.
- `validation.json`, including timings, document counts, spine counts and validation results.

Validation checks ZIP integrity and the required uncompressed mimetype entry; parses package/XHTML/NCX XML; checks manifest resources, spine membership, duplicate IDs, file links, bookmark targets and leftover localhost URLs. It also requires an EPUB 2 navigation document. This is an application-specific structural validator, not the full EPUBCheck standards suite.

To check a book independently:

```sh
python3 container/build_epubs.py --check b/output/epub/breviary_parvum.epub
python3 container/build_epubs.py --check b/output/epub/breviary_br.epub
```

Before replacing a book on the Kindle, open the new files in KOReader or your usual reader. Check Advent Little Office Vespers and Compline, the little chapter/versicle spacing at None and Compline, drop caps, the contents navigation and several links to the Ordinary/Psalter. A desktop structural check cannot reproduce every Kindle firmware rendering choice. Copying to the device is a separate manual step; the builder does not replace the books in `~/tmp/kindle-brev` or on the Kindle.

If a command fails, inspect the error and conversion log. Previously published EPUBs are retained. A missing bookmark target should be repaired in source or the cross-file map rather than ignored. A temporary container is removed even if rendering raises an error; after a force-killed build, inspect `docker ps -a --filter name=brevrom-epub-` before removing any leftover test container.

## Historical workflow

The recovered notes are archived in [epub-httrack.txt](../tools/legacy/docs/legacy/epub-httrack.txt). The original remains at `/home/user/0das/1/books/texdown/texdown-node/brevrom/brevrom.txt`. The mirror and manually trimmed menu files live under `/home/user/tmp/kindle-brev/localhost/brevrom/b/`, with a prior repair audit under `repair-20261013/`.

The old process mirrored `http://localhost/brevrom/b/htm_k.htm` with HTTrack, copied/trimmed its menu into `htm_k_parv.html` and `htm_k_br.html`, converted each with Calibre, and ran the external first-letter postprocessor. HTTrack supplied static files and local links; the new exporter supplies those directly while retaining the PHP cross-file repair. The historical files have been left intact for comparison and recovery.

## Comparison with the last HTTrack-built books

The November 30, 2026 audit compared the generated EPUBs against the existing files in `~/tmp/kindle-brev`, not just against another new build:

| Check | Little Office | Roman Breviary |
| --- | ---: | ---: |
| Readable paragraphs, old and new | 7,977 | 31,809 |
| Reading-order XHTML documents, old and new | 148 | 1,085 |
| TOC entries, old and new | 133 | 1,025 |
| Authored soft hyphens, old and new | 86,132 | 241,880 |
| Explicit drop caps, old and new | 682 | 2,492 |

Ordered text matched after accounting for the corrected Advent repeated antiphon, missing commas in final-antiphon navigation, and the previously corrected accent in `cœ́tui`. The added chapter/versicle spacers are blank layout paragraphs. TOC labels and destinations matched, normalizing only the internal menu filename `htm_k_parv.html` → `htm_k_parvum.html`. Both embedded font files matched byte for byte. Drop-cap size, border, margins and indentation were checked against the old `first-letter.js` output.

The new packaging also repairs malformed XHTML in the old Little Office book and includes the source's existing `crucifix.png`, which the old mirror had not bundled. These are intentional packaging corrections, not removed or rewritten prayer text. The old files and their device annotations were not overwritten.
