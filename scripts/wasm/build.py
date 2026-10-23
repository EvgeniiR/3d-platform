"""Build the two browser modules with the pinned portable compiler and sources."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import time


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as source:
        while block := source.read(1024 * 1024):
            value.update(block)
    return value.hexdigest()


def authenticate(archive, target, mode, tree, repair_receipt=None):
    """Do not execute a modified extracted cache under an unchanged archive pin."""
    admitted = set()
    restored = {}
    with tarfile.open(archive, mode) as source:
        for member in source:
            path = target / member.name
            admitted.add(path)
            if member.isfile():
                expected = hashlib.sha256()
                stream = source.extractfile(member)
                restore = repair_receipt is not None and path.parent.name == '__pycache__' and path.suffix == '.pyc' and not path.exists()
                output = path.open('xb') if restore else None
                while block := stream.read(1024 * 1024):
                    expected.update(block)
                    if output:
                        output.write(block)
                if output:
                    output.close()
                    restored[member.name] = expected.hexdigest()
                if not path.is_file() or path.is_symlink() or sha(path) != expected.hexdigest():
                    raise RuntimeError('Modified extracted input: ' + member.name)
            elif member.issym():
                if not path.is_symlink() or os.readlink(path) != member.linkname:
                    raise RuntimeError('Modified extracted link: ' + member.name)
            elif member.islnk():
                if not path.is_file() or sha(path) != sha(target / member.linkname):
                    raise RuntimeError('Modified extracted hard link: ' + member.name)
            elif member.isdir() and (not path.is_dir() or path.is_symlink()):
                raise RuntimeError('Modified extracted directory: ' + member.name)
    removed = {}
    for path in tree.rglob('*'):
        if (path.is_file() or path.is_symlink()) and path not in admitted:
            if repair_receipt is None or path.parent.name != '__pycache__' or path.suffix != '.pyc' or path.is_symlink():
                raise RuntimeError('Unexpected extracted input: ' + str(path))
            removed[str(path.relative_to(target))] = sha(path)
    repairs = {'restoredPinnedBytecode': restored, 'removedDerivedBytecode': removed}
    if repair_receipt is not None:
        # Record before unlinking. Official bytecode remains authenticated input;
        # only extra interpreter-generated cache entries are removed.
        repair_receipt.write_text(json.dumps(repairs, indent=2, sort_keys=True) + '\n')
        for name in removed:
            (target / name).unlink()
    return repairs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--build', type=Path, required=True)
    parser.add_argument('--timeout-seconds', type=int, default=360)
    args = parser.parse_args()
    if not 1 <= args.timeout_seconds <= 360:
        parser.error('Build deadline must be between 1 and 360 seconds')
    start = time.monotonic()
    scripts = Path(__file__).resolve().parent
    repo = scripts.parent.parent
    pins = json.loads((scripts / 'pins.json').read_text())
    cache = args.cache.resolve()
    build = args.build.resolve()
    build.mkdir(parents=True, exist_ok=True)
    install = cache / 'sdk/install'
    emscripten = install / 'emscripten'
    if (emscripten / 'emscripten-version.txt').read_text().strip() != pins['toolchain']['versionFile']:
        raise RuntimeError('The compiler version does not match the pin')
    if sha(cache / 'wasm-binaries.tar.xz') != pins['toolchain']['sha256']:
        raise RuntimeError('The compiler archive does not match the pin')
    if shutil.disk_usage(cache).free < pins['toolchain']['cacheBytes']:
        raise RuntimeError('Insufficient free space for the bounded compiler build')
    sdk_repairs = authenticate(cache / 'wasm-binaries.tar.xz', cache / 'sdk', 'r|xz', cache / 'sdk', build / 'sdk-cache-repairs.json')
    archive = scripts / pins['solver']['archive']
    if sha(archive) != pins['solver']['sha256']:
        raise RuntimeError('The solver source archive does not match the pin')
    source = build / ('cadical-' + pins['solver']['commit'])
    if not source.exists():
        with tarfile.open(archive, 'r:gz') as tar:
            tar.extractall(build, filter='data')
    authenticate(archive, build, 'r:gz', source)
    checker = source / pins['checker']['source']
    if sha(checker) != pins['checker']['sha256'] or sha(source / 'LICENSE') != pins['solver']['licenseSha256']:
        raise RuntimeError('The checker or license does not match its independent pin')
    # All compiler configuration/cache writes remain inside the task cache.
    config = cache / 'emscripten-config.py'
    config.write_text('\n'.join([
        'LLVM_ROOT = ' + repr(str(install / 'bin')),
        'BINARYEN_ROOT = ' + repr(str(install)),
        'NODE_JS = ' + repr([shutil.which('node')]),
        'CACHE = ' + repr(str(cache / 'system-cache')),
    ]) + '\n')
    env = {key: os.environ[key] for key in ['PATH', 'HOME', 'USER', 'TMPDIR'] if key in os.environ}
    env.update({'LANG': 'C', 'LC_ALL': 'C', 'EM_CONFIG': str(config), 'EM_CACHE': str(cache / 'system-cache'),
                'EMCC_CORES': '2', 'SOURCE_DATE_EPOCH': '0', 'PYTHONDONTWRITEBYTECODE': '1'})

    def run(command, capture=False):
        left = args.timeout_seconds - (time.monotonic() - start)
        if left <= 0:
            raise RuntimeError('Build deadline exceeded')
        command = [str(x) for x in command]
        if command[0] in [str(emscripten / 'emcc'), str(emscripten / 'em++')]:
            command = [sys.executable, '-E', '-B', command[0] + '.py', *command[1:]]
        return subprocess.run(command, env=env, check=True, timeout=left,
                              stdout=subprocess.PIPE if capture else None, text=capture)

    emcc = emscripten / 'emcc'
    emxx = emscripten / 'em++'
    compiler_version = run([emcc, '--version'], True).stdout.splitlines()[0]
    node_version = run([shutil.which('node'), '--version'], True).stdout.strip()
    shared = ['-Oz', '-flto', '-DNDEBUG', '-DNBUILD', '-DQUIET', '-DNUNLOCKED', '-DNTRACING', '-DNCONTRIB', '-DNCLOSEFROM',
              '-DDATE="pinned-wasm"', '-DIDENTIFIER="' + pins['solver']['commit'] + '"',
              '-ffile-prefix-map=' + str(source) + '=cadical',
              '-ffile-prefix-map=' + str(repo) + '=platform']
    output = repo / 'src/solve/runtime/wasm'
    output.mkdir(parents=True, exist_ok=True)
    module = ['--no-entry', '-sMODULARIZE=1', '-sEXPORT_ES6=1', '-sENVIRONMENT=web,worker',
              '-sIMPORTED_MEMORY=1', '-sALLOW_MEMORY_GROWTH=1', '-sINITIAL_MEMORY=16777216',
              '-sMAXIMUM_MEMORY=134217728', '-sSTACK_SIZE=1048576', '-sSTACK_OVERFLOW_CHECK=2',
              '-sASSERTIONS=0', '-sFILESYSTEM=1', '-sDYNAMIC_EXECUTION=0',
              '-sINCOMING_MODULE_JS_API=["wasmMemory","instantiateWasm","print","printErr","onAbort"]']
    objects = build / 'objects'
    objects.mkdir(exist_ok=True)
    sources = sorted(path for path in (source / 'src').glob('*.cpp')
                     if path.name not in ['cadical.cpp', 'mobical.cpp', 'ccadical.cpp', 'ipasir.cpp'])

    def compile_one(path):
        target = objects / (path.stem + '.o')
        run([emxx, '-std=c++11', *shared, '-I' + str(source / 'src'), '-c', path, '-o', target])
        return target

    with ThreadPoolExecutor(max_workers=2) as pool:
        compiled = list(pool.map(compile_one, sources))
    run([emxx, '-std=c++11', *shared, *module, '-I' + str(source / 'src'),
         scripts / 'cadical.cpp', *compiled,
         '-sEXPORTED_FUNCTIONS=["_p0_init","_p0_load","_p0_solve","_p0_value","_p0_finish","_p0_release"]',
         '-o', output / 'cadical.mjs'])
    run([emcc, '-std=c99', *shared, *module, '-I' + str(checker.parent), scripts / 'lrat.c',
         '-sEXIT_RUNTIME=1', '-sEXPORTED_FUNCTIONS=["_p0_check"]', '-o', output / 'lrat.mjs'])

    assets = {}
    for name in ['cadical.mjs', 'cadical.wasm', 'lrat.mjs', 'lrat.wasm']:
        path = output / name
        size = path.stat().st_size
        if size > pins['runtime']['maximumAssetBytes']:
            raise RuntimeError(name + ' exceeds the hosting asset limit')
        assets[name] = {'bytes': size, 'sha256': sha(path)}
    runtime_pins = output / 'runtimePins.ts'
    runtime_pins.write_text('// Generated by scripts/wasm/build.py. Module-owned immutable asset identities.\n' +
        'export const CADICAL_WASM = Object.freeze(' + json.dumps({**assets['cadical.wasm'], 'source': pins['solver']['commit']}, sort_keys=True) + ');\n' +
        'export const LRAT_WASM = Object.freeze(' + json.dumps({**assets['lrat.wasm'], 'source': pins['checker']['sha256']}, sort_keys=True) + ');\n')
    licenses = {
        'CADICAL-LICENSE.txt': source / 'LICENSE',
        'EMSCRIPTEN-LICENSE.txt': emscripten / 'LICENSE',
        'MUSL-COPYRIGHT.txt': emscripten / 'system/lib/libc/musl/COPYRIGHT',
        'LIBCXX-LICENSE.txt': emscripten / 'system/lib/libcxx/LICENSE.TXT',
        'LIBCXXABI-LICENSE.txt': emscripten / 'system/lib/libcxxabi/LICENSE.TXT',
        'COMPILER-RT-LICENSE.txt': emscripten / 'system/lib/compiler-rt/LICENSE.TXT',
    }
    for name, path in licenses.items():
        shutil.copyfile(path, output / name)
    declaration = ('export default function createModule(options: Record<string, unknown>): '
                   'Promise<Record<string, unknown>>;\n')
    for name in ['cadical', 'lrat']:
        (output / (name + '.d.mts')).write_text(declaration)
    recorded_flags = [flag.replace(str(source), '$SOURCE').replace(str(repo), '$REPO') for flag in shared]
    manifest = {'format': 'browser-sat-wasm-v1', 'pins': pins, 'assets': assets,
                'inputs': {name: sha(scripts / name) for name in ['build.py', 'cadical.cpp', 'lrat.c', 'pins.json']},
                'compile': recorded_flags, 'module': module,
                'licenses': {name: sha(output / name) for name in licenses}}
    manifest['compilerFiles'] = {name: sha(install / name) for name in [
        'bin/clang', 'bin/wasm-ld', 'bin/wasm-opt', 'emscripten/emcc.py', 'emscripten/src/settings.js']}
    manifest['compilerVersion'] = compiler_version
    manifest['nodeVersion'] = node_version
    manifest['pythonVersion'] = platform.python_version()
    selected = {str(path.relative_to(source)): sha(path) for path in sources}
    manifest['selectedSourceDigest'] = hashlib.sha256(json.dumps(selected, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    manifest['selectedSources'] = sorted(selected)
    manifest['secondBuildComparison'] = 'not-measured-by-this-invocation'
    manifest['sdkCacheRepairs'] = sdk_repairs
    manifest['runtimePinsSha256'] = sha(runtime_pins)
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2, sort_keys=True) + '\n')
    print(json.dumps({'assets': assets, 'wallSeconds': time.monotonic() - start,
                      'cacheBytes': sum(p.lstat().st_size for p in cache.rglob('*') if p.is_file() or p.is_symlink())}))


if __name__ == '__main__':
    main()
