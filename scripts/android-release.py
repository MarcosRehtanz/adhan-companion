"""Preparar APK oficiales firmados e índices compatibles con la actualización instalada."""
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

VERSION = json.loads(Path('package.json').read_text())['version']
PACKAGE = 'io.github.marcosrehtanz.adhancompanion.experimental'  # Identidad existente: conservar datos.


def version_code():
    major, minor, patch = map(int, VERSION.split('.'))
    if not (0 <= major < 1000 and 0 <= minor < 100 and 0 <= patch < 100):
        raise SystemExit('Versión fuera del esquema Android')
    return 1_000_000 + major * 1_000_000 + minor * 10_000 + patch * 100


def digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def _sign_apk(source_apk: Path, dest_apk: Path, tools: Path) -> str:
    """Firma un APK con la clave PKCS12 persistente y verifica su certificado."""
    for name in ('ANDROID_KEY_BASE64', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD'):
        if not os.environ.get(name):
            raise SystemExit(f'Missing required secret: {name}')
    with tempfile.TemporaryDirectory(prefix='adhan-signing-', dir=os.environ.get('RUNNER_TEMP')) as directory:
        key = Path(directory) / 'android.p12'
        key.write_bytes(base64.b64decode(''.join(os.environ['ANDROID_KEY_BASE64'].split()), validate=True))
        key.chmod(0o600)
        subprocess.run([str(tools / 'apksigner'), 'sign', '--ks', str(key), '--ks-type', 'PKCS12',
                        '--ks-key-alias', os.environ['ANDROID_KEY_ALIAS'], '--ks-pass', 'env:ANDROID_KEY_PASSWORD',
                        '--key-pass', 'env:ANDROID_KEY_PASSWORD', '--out', str(dest_apk), str(source_apk)], check=True)
        certificate = subprocess.check_output([str(tools / 'apksigner'), 'verify', '--verbose', '--print-certs', str(dest_apk)], text=True)
        assert "Signer #1 certificate SHA-256 digest: aa4f3f6e06cc884275761b73e63dbb7e51a7b8bef5cb448c92ed8dae40e9de72" in certificate, "Signing key differs from installed build 10018"
        print(certificate)
    for idsig in dest_apk.parent.glob('*.idsig'):
        idsig.unlink()
    return certificate


def prepare():
    arch, abi = os.environ['APK_ARCH'], os.environ['APK_ABI']
    assert (arch, abi) in [('arm64', 'arm64-v8a'), ('armv7', 'armeabi-v7a')]
    apks = list(Path('src-tauri/gen/android/app/build/outputs/apk').rglob('*.apk'))
    assert len(apks) == 1, f'Expected one release APK, found {apks}'
    original = apks[0]
    tools = Path(os.environ['ANDROID_HOME']) / 'build-tools/36.0.0'
    badging = subprocess.check_output([str(tools / 'aapt'), 'dump', 'badging', str(original)], text=True)
    for field in (f"name='{PACKAGE}'", f"versionCode='{version_code()}'", f"versionName='{VERSION}'", "sdkVersion:'24'"):
        assert field in badging, f'APK metadata mismatch: {field}'
    assert 'application-debuggable' not in badging, 'Official APK must not be debuggable'
    assert "application-label:'Adhan Companion'" in badging, "Android launcher must use official app name"
    with zipfile.ZipFile(original) as archive:
        native = {name.split('/')[1] for name in archive.namelist() if name.startswith('lib/') and name.endswith('.so')}
        assert native == {abi} and f'lib/{abi}/libadhan_companion_lib.so' in archive.namelist(), 'Incorrect ABI'
    destination = Path('android-official')
    destination.mkdir(exist_ok=True)
    apk = destination / f'Adhan-Companion_{VERSION}_android-{arch}.apk'
    certificate = _sign_apk(original, apk, tools)
    metadata = dict(schema=1, package_id=PACKAGE, tag=f'v{VERSION}', version_code=version_code(),
                    version_name=VERSION, min_sdk=24,
                    packages={abi: dict(name=apk.name, size=apk.stat().st_size, sha256=digest(apk))})
    (destination / f'android-update-{arch}.json').write_text(json.dumps(metadata, indent=2) + '\n')
    (destination / f'ANDROID-SIGNING-{arch}.txt').write_text(certificate)


def universal():
    """Ensambla y firma un APK universal (arm64-v8a + armeabi-v7a) a partir de los dos APK oficiales."""
    root = Path('release-assets')
    arm64 = next(root.rglob(f'Adhan-Companion_{VERSION}_android-arm64.apk'))
    armv7 = next(root.rglob(f'Adhan-Companion_{VERSION}_android-armv7.apk'))
    tools = Path(os.environ['ANDROID_HOME']) / 'build-tools/36.0.0'
    out = root / f'Adhan-Companion_{VERSION}_android-universal.apk'
    with tempfile.TemporaryDirectory(prefix='adhan-universal-', dir=os.environ.get('RUNNER_TEMP')) as directory:
        unsigned = Path(directory) / 'unsigned.apk'
        aligned = Path(directory) / 'aligned.apk'
        with zipfile.ZipFile(arm64, 'r') as src64, zipfile.ZipFile(armv7, 'r') as src32, zipfile.ZipFile(unsigned, 'w') as dst:
            for info in src64.infolist():
                if info.filename.startswith('META-INF/'):
                    continue
                new_info = zipfile.ZipInfo(info.filename, date_time=info.date_time)
                new_info.compress_type = info.compress_type
                new_info.external_attr = info.external_attr
                dst.writestr(new_info, src64.read(info.filename))
            for info in src32.infolist():
                if info.filename.startswith('lib/armeabi-v7a/') and info.filename.endswith('.so'):
                    new_info = zipfile.ZipInfo(info.filename, date_time=info.date_time)
                    new_info.compress_type = zipfile.ZIP_STORED
                    new_info.external_attr = info.external_attr
                    dst.writestr(new_info, src32.read(info.filename))
        subprocess.run([str(tools / 'zipalign'), '-p', '-f', '4', str(unsigned), str(aligned)], check=True)
        _sign_apk(aligned, out, tools)
    badging = subprocess.check_output([str(tools / 'aapt'), 'dump', 'badging', str(out)], text=True)
    for field in (f"name='{PACKAGE}'", f"versionCode='{version_code()}'", f"versionName='{VERSION}'", "'arm64-v8a'", "'armeabi-v7a'"):
        assert field in badging, f'Universal APK metadata mismatch: {field}'
    assert 'application-debuggable' not in badging, 'Universal APK must not be debuggable'
    print(f'Universal APK listo: {out.name} ({out.stat().st_size} bytes)')


def merge():
    root = Path('release-assets')
    indices = sorted(root.rglob('android-update-*.json'))
    assert len(indices) == 2, 'Expected two Android indices'
    merged = json.loads(indices[0].read_text())
    merged['packages'] = {}
    for path in indices:
        index = json.loads(path.read_text())
        for key in ('schema', 'package_id', 'tag', 'version_code', 'version_name', 'min_sdk'):
            assert index[key] == merged[key], f'Metadata differs: {key}'
        for abi, package in index['packages'].items():
            files = list(root.rglob(package['name']))
            assert len(files) == 1 and digest(files[0]) == package['sha256'] and files[0].stat().st_size == package['size']
            assert abi not in merged['packages'], 'Duplicate ABI'
            merged['packages'][abi] = package
        path.unlink()
    assert set(merged['packages']) == {'armeabi-v7a', 'arm64-v8a'}
    assert merged['tag'] == f'v{VERSION}' and merged['version_code'] == version_code()
    (root / 'android-update.json').write_text(json.dumps(merged, indent=2) + '\n')


def bridge():
    root = Path('release-assets')
    out = Path('android-bridge')
    out.mkdir(exist_ok=True)
    short = os.environ['GITHUB_SHA'][:7]
    index = json.loads((root / 'android-update.json').read_text())
    index['tag'] = f'android-experimental-{short}'
    for abi, package in index['packages'].items():
        arch = {'armeabi-v7a': 'armv7', 'arm64-v8a': 'arm64'}[abi]
        name = f'Adhan-Companion-android-experimental-{arch}-{short}.apk'
        source = next(root.rglob(package['name']))
        assert digest(source) == package['sha256']
        shutil.copyfile(source, out / name)
        package['name'] = name
    (out / 'android-update.json').write_text(json.dumps(index, indent=2) + '\n')
    (out / 'SHA256SUMS').write_text(''.join(f'{digest(p)}  {p.name}\n' for p in sorted(out.glob('*.apk'))))
    (out / 'notes.md').write_text(f'Puente de actualización a la versión oficial v{VERSION}.\n\n'
        f'Los APK son idénticos a los del [release oficial](https://github.com/MarcosRehtanz/adhan-companion/releases/tag/v{VERSION}), '
        'con nombres compatibles con la compilación 10018. Conservan identidad y firma persistente. '
        'Actualizar sobre la app existente; no desinstalar ni borrar datos.\n')


if __name__ == '__main__':
    action = sys.argv[1]
    if action == 'version-code':
        print(version_code())
    elif action == 'prepare':
        prepare()
    elif action == 'merge':
        merge()
    elif action == 'bridge':
        bridge()
    elif action == 'universal':
        universal()
    else:
        raise SystemExit('Unknown action')
