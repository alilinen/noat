"""Scan only explicitly supplied public artifacts/logs; print counts, never matching values."""
import json
from pathlib import Path
import re
import sys

patterns = [
    rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
    rb"postgres(?:ql)?://[^\s\"'<>]+:[^\s\"'<>]+@",
    rb"AIza[0-9A-Za-z_-]{35}",
    rb"ya29\.[0-9A-Za-z_-]{30,}",
    rb"(?:FINNHUB_API_KEY|OXR_APP_ID|GOOGLE_CLIENT_SECRET|BETTER_AUTH_SECRET|DATABASE_URL)\s*[:=]\s*[\"'][^\"']{12,}[\"']",
    rb"8327\d\d\.29",  # Browser audit's entered-amount sentinel.
]
assert re.search(patterns[0], b'-----BEGIN PRIVATE KEY-----')
assert re.search(patterns[1], b'postgres://user:example@host/db')
files = []
for argument in sys.argv[1:]:
    path = Path(argument)
    if not path.exists():
        raise SystemExit('Missing explicit scan path')
    files.extend(path.rglob('*') if path.is_dir() else [path])
files = [path for path in files if path.is_file()]
assert files, 'Supply public output paths and sanitized local logs'
findings = sum(any(re.search(pattern, path.read_bytes()) for pattern in patterns) for path in files)
print(json.dumps({'filesScanned': len(files), 'filesWithFindings': findings}))
raise SystemExit(bool(findings))
