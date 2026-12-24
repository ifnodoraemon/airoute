"""Snapshot an Airoute database and rehearse recovery away from the source."""
import argparse
import hashlib
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import tempfile
import time

CHECKS = {
    "wallet": """WITH latest AS (SELECT user_id,MAX(id) AS id FROM wallet_movements GROUP BY user_id)
    SELECT COUNT(*) FROM latest l JOIN wallet_movements m ON m.id=l.id
    LEFT JOIN users u ON u.id=m.user_id WHERE u.id IS NULL OR COALESCE(u.balance_units,0)<>m.balance_units""",
    "sequence": """SELECT COUNT(*) FROM (SELECT previous_units,LAG(balance_units) OVER
    (PARTITION BY user_id ORDER BY id) AS prior FROM wallet_movements) w WHERE w.previous_units<>w.prior""",
    "organization": """SELECT COUNT(*) FROM enterprise_organizations o WHERE used_units<>
    COALESCE((SELECT SUM(amount_units) FROM enterprise_charges c WHERE c.organization=o.name),0)""",
    "payment": """SELECT COUNT(*) FROM recharge_orders WHERE credited_cents<0 OR reversed_cents<0
    OR reversed_cents>credited_cents OR refunded_cents>credited_cents""",
    "journal": """SELECT COUNT(*) FROM billing_usage_journal j WHERE NOT EXISTS
    (SELECT 1 FROM billing_reservations r WHERE r.billing_id=j.billing_id) AND NOT EXISTS
    (SELECT 1 FROM billing_settlements s WHERE s.billing_id=j.billing_id)""",
}


def sqlite_check(path):
    # A snapshot is a standalone file. A separate WAL or hot journal would
    # change the visible records without changing the snapshot checksum.
    for suffix in ('-wal', '-journal'):
        sidecar = Path(str(path) + suffix)
        if sidecar.exists() and sidecar.stat().st_size:
            raise RuntimeError('snapshot has an unexpected sidecar')
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        if db.execute("PRAGMA integrity_check").fetchall() != [('ok',)]:
            raise RuntimeError("SQLite integrity check failed")
        return [db.execute(sql).fetchone()[0] for sql in CHECKS.values()]
    finally:
        db.close()


def docker(*args, **options):
    return subprocess.run(['docker', *args], check=True, **options)


def postgres_check(path, image):
    # The drill runs a fresh local container with no published ports or volumes.
    cid = docker('run', '-d', '--rm', '--network=none', '--pull=never',
                 '--tmpfs', '/var/lib/postgresql/data', '-e',
                 'POSTGRES_PASSWORD=' + secrets.token_hex(24), image,
                 stdout=subprocess.PIPE, text=True).stdout.strip()
    try:
        for _ in range(60):
            try:
                docker('exec', cid, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres',
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                break
            except subprocess.CalledProcessError:
                time.sleep(0.5)
        with path.open('rb') as stream:
            docker('exec', '-i', cid, 'pg_restore', '--exit-on-error', '--no-owner',
                   '--no-acl', '-U', 'postgres', '-d', 'postgres', stdin=stream)
        sql = ';'.join(CHECKS.values())
        result = docker('exec', cid, 'psql', '-XAt', '-v', 'ON_ERROR_STOP=1',
                        '-U', 'postgres', '-c', sql, stdout=subprocess.PIPE, text=True)
        return [int(n) for n in result.stdout.splitlines()]
    finally:
        docker('stop', '-t', '2', cid, stdout=subprocess.DEVNULL)


def verify(path, image):
    if path.suffix not in ('.sqlite', '.dump'):
        raise ValueError("expected .sqlite or .dump")
    result = sqlite_check(path) if path.suffix == '.sqlite' else postgres_check(path, image)
    print(dict(zip(CHECKS, result, strict=True)))
    if any(result):
        raise RuntimeError("financial consistency check failed")


def snapshot(args):
    dest = Path(args.directory).resolve()
    dest.mkdir(mode=0o700, parents=True, exist_ok=True)
    suffix = '.sqlite' if args.sqlite else '.dump'
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        path = Path(tmp) / ('snapshot' + suffix)
        if args.sqlite:
            db = sqlite3.connect(Path(args.sqlite).resolve().as_uri() + '?mode=ro', uri=True)
            out = sqlite3.connect(path)
            try:
                db.backup(out)
                out.execute("PRAGMA journal_mode=DELETE").fetchone()
            finally:
                out.close()
                db.close()
        else:
            with path.open('xb') as stream:
                docker('exec', args.postgres, 'pg_dump', '-Fc', '-U', args.user,
                       '-d', args.database, stdout=stream)
        verify(path, args.image)
        name = time.strftime('airoute-%Y%m%dT%H%M%SZ-', time.gmtime()) + secrets.token_hex(5)
        final = dest / (name + suffix)
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        os.link(path, final)
        final.with_suffix(suffix + '.sha256').write_text(digest + '  ' + final.name + '\n')
        print(final)


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--sqlite')
    source.add_argument('--postgres', help='source PostgreSQL container name')
    source.add_argument('--verify', type=Path, help='previous snapshot with adjacent checksum')
    parser.add_argument('--image', default='postgres:17-alpine')
    parser.add_argument('--database', default='airoute')
    parser.add_argument('--user', default='airoute')
    parser.add_argument('--directory')
    args = parser.parse_args()
    if args.verify:
        with args.verify.open('rb') as stream:
            actual = hashlib.file_digest(stream, 'sha256').hexdigest()
        if actual != Path(str(args.verify) + '.sha256').read_text().split()[0]:
            raise RuntimeError('snapshot checksum mismatch')
        verify(args.verify, args.image)
    elif args.directory:
        snapshot(args)
    else:
        parser.error('specify --directory for new snapshots')
