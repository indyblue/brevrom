"""Build the static reader, reflowable books and typeset editions from TD."""
import argparse
from pathlib import Path
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

import epub

HERE = Path(__file__).resolve().parent
PRINT = ('standard', 'latin', 'compact', 'enlarged')


def node(*args):
    subprocess.run(['node', *args], cwd=HERE, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target', nargs='?', default='all',
                        choices=['all', 'web', 'epub', 'print', *PRINT])
    parser.add_argument('-j', '--jobs', type=int, default=1,
                        help='number of simultaneous PDF builds')
    args = parser.parse_args()
    if args.target in ('all', 'web', 'epub'):
        epub.OUT.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=epub.OUT) as tmp:
            node('digital.js', args.target, tmp)
            sources = list(Path(tmp).iterdir())
            for source in sources:
                epub.check_pages(source)
            for source in sources:
                dest = epub.OUT / source.name
                if dest.exists():
                    dest.rename(Path(tmp) / ('previous-' + source.name))
                source.rename(dest)
    if args.target in ('all', 'epub'):
        epub.build()
    if args.target in ('all', 'print', *PRINT):
        with ThreadPoolExecutor(args.jobs) as pool:
            editions = [args.target] if args.target in PRINT else PRINT
            list(pool.map(lambda name: node('print', name), editions))


if __name__ == '__main__':
    main()
