# Breviarium Romanum

Latin and English texts of the Roman day hours, with printable PDFs and reflowable EPUBs for the Roman Breviary and Little Office.

[Download a release](https://github.com/indyblue/brevrom/releases) · [Choose an edition](docs/GITHUB_RELEASE_RUNBOOK.md#release-lineup)

## Texdown rewrite

Run `python3 td/build.py` and `python3 td/check.py` for the static reader, two EPUBs and four PDF interiors. See the [Texdown build and editing guide](td/README.md) for dependencies, individual targets and proofing. Output goes to `b/output/td/`.

## Existing build and publish workflow

Run commands from the repository root.

- [Print editions](docs/PRINT_RUNBOOK.md) — generate PDFs, choose POD settings and edit ODTs.
- [EPUB editions](docs/EPUB_RUNBOOK.md) — generate and validate e-reader books.
- [GitHub releases](docs/GITHUB_RELEASE_RUNBOOK.md) — choose editions, generate release notes and package downloads.
- [Container setup](docs/DOCKER.md) — run the local PHP environment.
- [PHP upgrades](docs/UPGRADE.md) — validate a new runtime and retain a rollback.

## Editing an ODT

Open the editable ODT in LibreOffice Writer. Before editing:

- Install the TTF files from [b/font](b/font): FreeSerif (including bold and italic variants), Old London and FancyVR.
- Add the [Latin hyphenation dictionary](b/hyph/dict_la-va-github.oxt) through **Tools → Extensions**.
- For older release ODTs, keep the accompanying `Images` directory beside the document. Newly generated ODTs embed their illustrations.

After edits, update all indexes and page references before exporting to PDF. Include **automatically inserted blank pages** in the export so facing pages and gutters remain correct.

See the [print runbook](docs/PRINT_RUNBOOK.md#editing-an-odt-manually) for details.

## Editing and proofreading

- [Accent fixer](tools/scaffolds/accent.htm) — choose Latin accents interactively and copy the corrected text.
- [Latin diff](tools/scaffolds/diff.htm) — compare text while ignoring accents, ligature differences and punctuation.
- [Psalm index](tools/scaffolds/psalms/psalms.htm) and [Psalter index](tools/scaffolds/psalms/psalter.htm) — browse texts and commentary for proofreading.
- [Hyphenation test](tools/scaffolds/hyphenation/testP.htm) — inspect word breaks in sample text.
- [Pattern compressor](tools/scaffolds/hyphenation/compressor.html) — prepare hyphenation patterns.

Historical notes, obsolete automation and the relocation inventory are archived under [tools/legacy](tools/legacy).

[License](LICENSE.md)
