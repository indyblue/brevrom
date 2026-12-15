#!/usr/bin/env python3
"""Capture real FPM responses and compare PHP versions without modifying live output.

Mount separate copies of the web root into the two containers. Their FPM ports
must be published on loopback. Captures include complete response bytes, stderr,
the generated XML, and uncompressed ODT members (ZIP timestamps are irrelevant).
"""
import argparse
import difflib
import hashlib
import html
import json
from pathlib import Path
import re
import shutil
import socket
import struct
import subprocess
import tempfile
from datetime import datetime
from urllib.parse import urlencode
import zipfile


def record(kind, data=b''):
    padding = (-len(data)) % 8
    return struct.pack('!BBHHBB', 1, kind, 1, len(data), padding, 0) + data + b'\0' * padding


def fcgi(port, script, query, uri, hide_diagnostics=False):
    params = {
        'GATEWAY_INTERFACE': 'CGI/1.1', 'SERVER_SOFTWARE': 'regression',
        'SERVER_PROTOCOL': 'HTTP/1.1', 'REQUEST_METHOD': 'GET',
        'SCRIPT_FILENAME': '/var/www/html/brevrom/b/' + script,
        'SCRIPT_NAME': '/brevrom/b/' + script, 'DOCUMENT_ROOT': '/var/www/html',
        'REQUEST_URI': uri, 'QUERY_STRING': urlencode(query),
        'SERVER_NAME': 'localhost', 'HTTP_HOST': 'localhost',
        'SERVER_ADDR': '127.0.0.1', 'REMOTE_ADDR': '127.0.0.1',
        'SERVER_PORT': '80', 'REDIRECT_STATUS': '200',
    }
    if hide_diagnostics:
        # Request-local test setting; the application's files and live FPM
        # configuration are unchanged. Keep warnings in stderr for review.
        params['PHP_ADMIN_VALUE'] = 'display_errors=0\nlog_errors=1'
    def length(n):
        return bytes([n]) if n < 128 else struct.pack('!I', n | 0x80000000)
    encoded = b''
    for key, value in params.items():
        key, value = key.encode(), value.encode()
        encoded += length(len(key)) + length(len(value)) + key + value
    stdout, stderr = bytearray(), bytearray()
    with socket.create_connection(('127.0.0.1', port), timeout=180) as sock:
        sock.sendall(record(1, struct.pack('!HB5x', 1, 0)) + record(4, encoded) + record(4) + record(5))
        def receive(n):
            result = bytearray()
            while len(result) < n:
                chunk = sock.recv(n - len(result))
                if not chunk:
                    raise RuntimeError('FPM disconnected before END_REQUEST')
                result.extend(chunk)
            return result
        while True:
            version, kind, request_id, size, padding, _ = struct.unpack('!BBHHBB', receive(8))
            data = receive(size)
            receive(padding)
            if kind == 6:
                stdout.extend(data)
            elif kind == 7:
                stderr.extend(data)
            elif kind == 3:
                app_status, protocol_status = struct.unpack('!IB3x', data)
                if app_status or protocol_status:
                    raise RuntimeError(f'FPM failed: {app_status=}, {protocol_status=}')
                break
    headers, separator, body = bytes(stdout).partition(b'\r\n\r\n')
    if not separator:
        raise RuntimeError('Missing FPM response headers')
    stable_headers = []
    for line in headers.decode(errors='replace').splitlines():
        key, _, value = line.partition(':')
        if key.lower() in ('status', 'content-type', 'location'):
            stable_headers.append((key.lower(), value.strip()))
    return body, bytes(stderr), stable_headers


def cases(source):
    paths = set()
    for filename in ('htm.htm', 'htm_p.htm', 'htm_k.htm'):
        text = re.sub(r'<!--.*?-->', '', (source / 'b' / filename).read_text(), flags=re.S)
        for target in re.findall(r'href=[\"\']([^\"\']+)', text):
            target = html.unescape(target).split('#')[0].split('?')[0]
            for prefix in ('/b/w/', '/b/kindle/', 'kindle/', '/br/'):
                if target.startswith(prefix):
                    target = target[len(prefix):]
                    if target.startswith('en/'):
                        target = target[3:]
                    if target.endswith('.php'):
                        paths.add(target)
                    break
    result = []
    for path in sorted(paths):
        for renderer, lang in [('htm_p.php', None), ('htm.php', None),
                               ('htm_k.php', 'la'), ('htm_k.php', 'en')]:
            query = {'url': path}
            uri = '/b/w/' + path
            if lang:
                query['lang'] = lang
                uri = '/brevrom/b/kindle/' + ('en/' if lang == 'en' else '') + path
            result.append({'name': f'{renderer}:{lang or "parallel"}:{path}',
                           'script': renderer, 'query': query, 'uri': uri})
    # Exercise content-only output and the heading visibility option as well.
    for path in ('1Ordinary/index.php', '2Psalter/1sunday.php', '6ComS/BVMp/677_BVMp1.php'):
        for option in ({'x': '1'}, {'v': '1', 'h': '0'}):
            query = {'url': path, **option}
            result.append({'name': f'kindle-options:{path}:{urlencode(option)}',
                           'script': 'htm_k.php', 'query': query,
                           'uri': '/brevrom/b/kindle/' + path + '?' + urlencode(option)})
    return result


def digest(data):
    return hashlib.sha256(data).hexdigest()


def normalize_generated_ids(data, case):
    # htm.php's hdiv() uses uniqid("t"). Normalize only those IDs and their
    # onclick references, preserving uniqueness and checking every target exists.
    if case['script'] != 'htm.php':
        return data
    ids = re.findall(rb'onclick="h10\(\'(t[0-9a-f]{13})\'\);"', data)
    if len(ids) != len(set(ids)):
        raise RuntimeError(f'Duplicate generated section IDs: {case["name"]}')
    for number, value in enumerate(ids):
        target = b'id="' + value + b'"'
        if data.count(target) != 1:
            raise RuntimeError(f'Missing or duplicate section target: {case["name"]}')
        replacement = f't_generated_{number:04d}'.encode()
        data = data.replace(target, b'id="' + replacement + b'"')
        data = data.replace(b'h10(\'' + value + b'\')', b'h10(\'' + replacement + b'\')')
    return data


def capture(args):
    args.destination.mkdir(parents=True, exist_ok=False)
    manifest = {'hide_diagnostics': args.hide_diagnostics, 'cases': [], 'artifacts': {}}
    requests = cases(args.source)
    requests += [{'name': 'book:parallel', 'script': 'index.php', 'query': {},
                  'uri': '/brevrom/b/index.php'},
                 {'name': 'book:latin-two-column', 'script': 'index.php',
                  'query': {'x': '1'}, 'uri': '/brevrom/b/index.php?x=1'}]
    for i, case in enumerate(requests):
        body, stderr, headers = fcgi(args.port, case['script'], case['query'], case['uri'], args.hide_diagnostics)
        filename = f'{i:04d}.html'
        (args.destination / filename).write_bytes(body)
        (args.destination / f'{i:04d}.stderr').write_bytes(stderr)
        # Displayed errors look like "<b>Warning</b>:  message in <b>file</b> on line <b>N</b>";
        # logged ones arrive on FastCGI stderr as "PHP message: PHP Warning:  message ...".
        text = re.sub(r'</?b>', '', (body + b'\n' + stderr).decode(errors='replace'))
        diagnostics = [re.sub(r'\s+', ' ', d).strip() for d in
                       re.findall(r'(?:Fatal error|Uncaught \w+|Warning|Deprecated|Parse error)[^<\n]*', text)]
        manifest['cases'].append({**case, 'file': filename, 'bytes': len(body),
                                  'sha256': digest(body), 'headers': headers,
                                  'diagnostics': diagnostics})
        if case['script'] == 'index.php':
            tag = 'parallel' if not case['query'] else 'latin'
            generated = ['b_lo.xml' if case['query'] else 'b.xml', 'content.xml', 'styles.xml']
            for filename in generated:
                path = args.source / 'b/output' / filename
                data = path.read_bytes()
                key = f'{tag}/{path.name}'
                dest = args.destination / 'artifacts' / key
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                manifest['artifacts'][key] = {'sha256': digest(data), 'bytes': len(data)}
            with zipfile.ZipFile(args.source / 'b/output/b.odt') as archive:
                for name in archive.namelist():
                    data = archive.read(name)
                    key = f'{tag}/odt/{name}'
                    dest = args.destination / 'artifacts' / key
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(data)
                    manifest['artifacts'][key] = {'sha256': digest(data), 'bytes': len(data)}
        if i % 25 == 0 or i == len(requests) - 1:
            print(f'{i + 1}/{len(requests)} {case["name"]}: {len(body)} bytes', flush=True)
    (args.destination / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    print(f'Captured {len(requests)} responses and {len(manifest["artifacts"])} artifacts.', flush=True)


def compare(args):
    before = json.loads((args.before / 'manifest.json').read_text())
    after = json.loads((args.after / 'manifest.json').read_text())
    if before.get('hide_diagnostics', False) != after.get('hide_diagnostics', False):
        raise RuntimeError('Cannot compare captures with different diagnostic settings')
    if [x['name'] for x in before['cases']] != [x['name'] for x in after['cases']]:
        raise RuntimeError('Request manifests differ; comparisons require identical cases')
    result = {'responses': len(before['cases']), 'identical_responses': 0,
              'responses_matching_after_generated_id_normalization': 0,
              'changed_responses': [], 'changed_artifacts': [], 'baseline_diagnostics': [],
              'candidate_diagnostics': []}
    diff_dir = args.after / 'diffs'
    diff_dir.mkdir(exist_ok=True)
    for old, new in zip(before['cases'], after['cases']):
        if old['diagnostics']:
            result['baseline_diagnostics'].append({'name': old['name'], 'diagnostics': old['diagnostics']})
        if new['diagnostics']:
            result['candidate_diagnostics'].append({'name': new['name'], 'diagnostics': new['diagnostics']})
        old_data = (args.before / old['file']).read_bytes()
        new_data = (args.after / new['file']).read_bytes()
        if old_data == new_data and old['headers'] == new['headers']:
            result['identical_responses'] += 1
        elif (normalize_generated_ids(old_data, old) == normalize_generated_ids(new_data, new)
              and old['headers'] == new['headers']):
            result['responses_matching_after_generated_id_normalization'] += 1
        else:
            result['changed_responses'].append({'name': old['name'], 'before_bytes': old['bytes'],
                                                'after_bytes': new['bytes']})
            old_text = (args.before / old['file']).read_text(errors='replace').splitlines(True)
            new_text = (args.after / new['file']).read_text(errors='replace').splitlines(True)
            (diff_dir / (new['file'] + '.diff')).write_text(''.join(difflib.unified_diff(
                old_text, new_text, fromfile=str(args.before / old['file']), tofile=str(args.after / new['file']))))
    for key in sorted(before['artifacts'].keys() | after['artifacts'].keys()):
        if before['artifacts'].get(key) != after['artifacts'].get(key):
            result['changed_artifacts'].append(key)
    (args.after / 'comparison.json').write_text(json.dumps(result, indent=2))
    print(json.dumps({k: v for k, v in result.items() if not k.endswith('diagnostics')}, indent=2))
    print('Cases with diagnostics:', len(result['baseline_diagnostics']), 'before,',
          len(result['candidate_diagnostics']), 'after')
    return bool(result['changed_responses'] or result['changed_artifacts'])


def run_upgrade_check(args):
    """Prepare isolated sources, run both kinds of comparison, clean containers."""
    source = Path(__file__).resolve().parent.parent
    timestamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    root = Path(tempfile.mkdtemp(prefix=timestamp + '-', dir=args.state_dir))
    before_info = json.loads(subprocess.check_output(['docker', 'inspect', args.container]))[0]
    before_image = before_info['Image']
    candidate_image = subprocess.check_output(
        ['docker', 'image', 'inspect', '--format', '{{.Id}}', args.candidate], text=True).strip()
    rollback = f'localhost/brevrom:rollback-{timestamp}'
    subprocess.run(['docker', 'tag', before_image, rollback], check=True)
    (root / 'container-before.json').write_text(json.dumps(before_info, indent=2))
    (root / 'images.json').write_text(json.dumps(
        {'before': before_image, 'candidate': candidate_image, 'rollback': rollback}, indent=2))
    shutil.copy2(source / 'b/output/b.xml', root / 'original-b.xml')
    containers = []
    try:
        for label, image in [('before', before_image), ('after', candidate_image)]:
            snapshot = root / label / 'brevrom'
            shutil.copytree(source, snapshot, symlinks=True,
                            ignore=shutil.ignore_patterns('.git', '.hyph-cache', '__pycache__', '*.pyc'))
            name = f'brevrom-check-{timestamp}-{label}'
            # Let the runtime allocate an unused host port, explicitly on loopback.
            subprocess.run(['docker', 'run', '-d', '--name', name,
                            '--userns=keep-id:uid=82,gid=82', '--user', '0:0',
                            '-v', f'{snapshot.parent}:/var/www/html',
                            '-p', '127.0.0.1::9000', image], check=True)
            containers.append(name)
            info = json.loads(subprocess.check_output(['docker', 'inspect', name]))[0]
            port = int(info['NetworkSettings']['Ports']['9000/tcp'][0]['HostPort'])
            for kind, hidden in [('raw', False), ('content', True)]:
                capture(argparse.Namespace(port=port, source=snapshot,
                                           destination=root / f'{label}-{kind}', hide_diagnostics=hidden))
        changed = compare(argparse.Namespace(before=root / 'before-content', after=root / 'after-content'))
        before_raw = json.loads((root / 'before-raw/manifest.json').read_text())
        after_raw = json.loads((root / 'after-raw/manifest.json').read_text())
        diagnostic_changes = [a['name'] for a, b in zip(before_raw['cases'], after_raw['cases'])
                              if a['diagnostics'] != b['diagnostics']]
        summary = {
            'content_or_artifacts_changed': changed,
            'diagnostic_changes': diagnostic_changes,
            'existing_b_xml_matches_regenerated_baseline': digest((root / 'original-b.xml').read_bytes()) ==
                before_raw['artifacts']['parallel/b.xml']['sha256'],
            'rollback_image': rollback, 'candidate_image': candidate_image,
        }
        (root / 'summary.json').write_text(json.dumps(summary, indent=2))
        print(json.dumps(summary, indent=2))
        return int(changed or bool(diagnostic_changes))
    finally:
        for name in containers:
            subprocess.run(['docker', 'rm', '-f', name], check=False, stdout=subprocess.DEVNULL)
        print(f'Validation artifacts: {root}', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    cap = sub.add_parser('capture')
    cap.add_argument('--port', type=int, required=True)
    cap.add_argument('--source', type=Path, required=True, help='Isolated repository copy mounted in FPM')
    cap.add_argument('--destination', type=Path, required=True)
    cap.add_argument('--hide-diagnostics', action='store_true',
                     help='Log warnings to stderr to compare content without Xdebug stack metrics')
    comp = sub.add_parser('compare')
    comp.add_argument('before', type=Path)
    comp.add_argument('after', type=Path)
    run = sub.add_parser('run', help='Validate a candidate image against the live image using isolated copies')
    run.add_argument('--candidate', required=True)
    run.add_argument('--container', default='brevrom')
    run.add_argument('--state-dir', type=Path,
                     default=Path.home() / '.local/state/brevrom-php-upgrade')
    args = parser.parse_args()
    if args.command == 'capture':
        capture(args)
        return 0
    if args.command == 'run':
        args.state_dir.mkdir(parents=True, exist_ok=True)
        return run_upgrade_check(args)
    return int(compare(args))


if __name__ == '__main__':
    raise SystemExit(main())
