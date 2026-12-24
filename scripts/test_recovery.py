"""Offline recovery checks. No credentials or external services required."""
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("recovery.py")


class RecoveryChecks(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.db = self.root / "live.db"
        conn = sqlite3.connect(self.db)
        self.addCleanup(conn.close)
        conn.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE users(id INTEGER, balance_units INTEGER);
            CREATE TABLE wallet_movements(id INTEGER,user_id INTEGER,previous_units INTEGER,balance_units INTEGER);
            CREATE TABLE enterprise_organizations(name TEXT,used_units INTEGER);
            CREATE TABLE enterprise_charges(organization TEXT,amount_units INTEGER);
            CREATE TABLE recharge_orders(credited_cents INTEGER,reversed_cents INTEGER,refunded_cents INTEGER);
            CREATE TABLE billing_usage_journal(billing_id TEXT);
            CREATE TABLE billing_reservations(billing_id TEXT);
            CREATE TABLE billing_settlements(billing_id TEXT);
            INSERT INTO users VALUES(1,90);
            INSERT INTO wallet_movements VALUES(1,1,0,100),(2,1,100,90);
            INSERT INTO enterprise_organizations VALUES('A',10);
            INSERT INTO enterprise_charges VALUES('A',10);
        """)
        self.conn = conn

    def invoke(self, *args, failure=None):
        result = subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True)
        if failure:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(failure, result.stderr)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_standalone_copy_and_integrity(self):
        self.invoke("--sqlite", self.db, "--directory", self.root)
        copy, = self.root.glob("*.sqlite")
        self.invoke("--verify", copy)
        sidecar = Path(str(copy) + "-wal")
        sidecar.write_bytes(b"unverified")
        self.invoke("--verify", copy, failure="unexpected sidecar")
        sidecar.unlink()
        with copy.open("ab") as stream:
            stream.write(b"changed")
        self.invoke("--verify", copy, failure="checksum mismatch")

    def test_drift_prevents_publication(self):
        for statement, undo in (
            ("UPDATE users SET balance_units=91", "UPDATE users SET balance_units=90"),
            ("UPDATE wallet_movements SET previous_units=0 WHERE id=2", "UPDATE wallet_movements SET previous_units=100 WHERE id=2"),
            ("UPDATE enterprise_charges SET amount_units=9", "UPDATE enterprise_charges SET amount_units=10"),
            ("INSERT INTO recharge_orders VALUES(5,6,0)", "DELETE FROM recharge_orders"),
            ("INSERT INTO billing_usage_journal VALUES('missing')", "DELETE FROM billing_usage_journal"),
        ):
            with self.subTest(statement=statement):
                self.conn.execute(statement)
                self.conn.commit()
                self.invoke("--sqlite", self.db, "--directory", self.root,
                            failure="financial consistency check failed")
                self.assertFalse(list(self.root.glob("*.sqlite")))
                self.conn.execute(undo)
                self.conn.commit()


if __name__ == "__main__":
    unittest.main()
