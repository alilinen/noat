"""Run a disposable production image with no provider credentials or host mounts."""
import json
import subprocess
import sys
import time
import urllib.request
import urllib.error
import uuid

image = sys.argv[1]
name = 'noat-release-' + uuid.uuid4().hex[:12]
volume = name + '-data'
def docker(*args):
    return subprocess.check_output(['docker', *args], text=True).strip()
try:
    docker('volume', 'create', volume)
    docker('run', '--detach', '--name', name, '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
           '--memory=512m', '--cpus=1', '--pids-limit=128', '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m',
           '--mount', f'type=volume,source={volume},target=/data', '--publish', '127.0.0.1::3000',
           '--env', 'NOAT_DISABLE_INGEST=true', '--env', 'ORIGIN=http://localhost:3000', image)
    info = json.loads(docker('inspect', name))[0]
    assert info['Config']['User'] not in ('', 'root', '0')
    port = info['NetworkSettings']['Ports']['3000/tcp'][0]['HostPort']
    base = 'http://127.0.0.1:' + port
    for attempt in range(60):
        try:
            with urllib.request.urlopen(base + '/api/health', timeout=2) as response:
                if response.status == 200:
                    break
        except (OSError, urllib.error.HTTPError):
            pass
        time.sleep(1)
    else:
        raise RuntimeError('Production container failed to become healthy')
    for path, expected in [('/', 200), ('/privacy', 200), ('/licenses/dependencies.txt', 200),
                           ('/.env', 404), ('/.git/config', 404), ('/data/rates.sqlite', 404), ('/api/account', 404)]:
        try:
            response = urllib.request.urlopen(base + path, timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            assert response.status == expected, (path, response.status)
            assert response.headers.get('X-Content-Type-Options') == 'nosniff', path
    print('Non-root, read-only production smoke checks passed')
finally:
    subprocess.run(['docker', 'rm', '--force', name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(['docker', 'volume', 'rm', volume], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
