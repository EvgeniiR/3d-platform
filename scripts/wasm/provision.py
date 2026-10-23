"""Acquire the fixed portable compiler into an explicit task-local directory."""

import hashlib
import json
from pathlib import Path
import shutil
import sys
import tarfile
import urllib.request


def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as source:
        while block := source.read(1024 * 1024):
            value.update(block)
    return value.hexdigest()


def extract(archive, target, maximum):
    total = 0
    temporary = target.with_name('sdk-extracting')
    temporary.mkdir()
    try:
        with tarfile.open(archive, 'r|xz') as source:
            for member in source:
                # The data filter rejects escaping symlinks and special files.
                total += member.size
                if total > maximum:
                    raise RuntimeError('Portable compiler exceeds its cache cap')
                source.extract(member, temporary, filter='data')
        temporary.rename(target)
    finally:
        if temporary.exists():
            shutil.rmtree(temporary)


def main():
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 scripts/wasm/provision.py TASK_LOCAL_CACHE')
    pin = json.loads(Path(__file__).with_name('pins.json').read_text())['toolchain']
    cache = Path(sys.argv[1]).resolve()
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / 'wasm-binaries.tar.xz'
    if not archive.exists():
        if shutil.disk_usage(cache).free < pin['cacheBytes']:
            raise RuntimeError('Insufficient free space for the bounded compiler cache')
        temporary = cache / 'wasm-binaries.part'
        try:
            with urllib.request.urlopen(pin['url'], timeout=180) as source, temporary.open('xb') as target:
                received = 0
                while block := source.read(1024 * 1024):
                    received += len(block)
                    if received > pin['bytes']:
                        raise RuntimeError('Portable compiler exceeds its pinned size')
                    target.write(block)
            temporary.rename(archive)
        finally:
            if temporary.exists():
                temporary.unlink()
    if archive.stat().st_size != pin['bytes'] or digest(archive) != pin['sha256']:
        raise RuntimeError('Portable compiler archive does not match its pin')
    sdk = cache / 'sdk'
    if not sdk.exists():
        if shutil.disk_usage(cache).free < pin['cacheBytes'] - pin['bytes']:
            raise RuntimeError('Insufficient free space for compiler extraction')
        extract(archive, sdk, pin['cacheBytes'] - pin['bytes'])
    version = sdk / 'install/emscripten/emscripten-version.txt'
    if version.read_text().strip() != pin['versionFile']:
        raise RuntimeError('Portable compiler version does not match its pin')
    print(str(sdk / 'install'))


if __name__ == '__main__':
    main()
