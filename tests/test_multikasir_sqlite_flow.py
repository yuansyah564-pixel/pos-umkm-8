"""Model-level concurrency checks for the POS Mini Server SQLite rules.

These tests exercise the SQL transaction/uniqueness contract implemented in the
native Server plugin. They do not replace an Android build or a two-device test.
"""
import os
import sqlite3
import tempfile
import threading
import unittest


class ServerConcurrencyTests(unittest.TestCase):
    def setUp(self):
        fd, self.path = tempfile.mkstemp(prefix="posmini-test-", suffix=".db")
        os.close(fd)
        con = sqlite3.connect(self.path)
        con.executescript("""
          PRAGMA journal_mode=WAL;
          CREATE TABLE cashier_sessions(nik TEXT PRIMARY KEY, device_id TEXT NOT NULL, token TEXT NOT NULL);
          CREATE TABLE products(id TEXT PRIMARY KEY, stock INTEGER NOT NULL CHECK(stock >= 0));
          CREATE TABLE stock_ops(op_id TEXT PRIMARY KEY, product_id TEXT, delta INTEGER);
          CREATE TABLE shifts(id TEXT PRIMARY KEY, nik TEXT, device_id TEXT, status TEXT);
          CREATE TABLE transactions(client_id TEXT PRIMARY KEY, nik TEXT, device_id TEXT, qty INTEGER);
          INSERT INTO products VALUES('P1', 5);
          INSERT INTO shifts VALUES('S1','NIK1','HP1','open');
          INSERT INTO shifts VALUES('S2','NIK2','HP2','open');
        """)
        con.commit()
        con.close()

    def tearDown(self):
        try:
            os.remove(self.path)
        except FileNotFoundError:
            pass

    def connect(self):
        return sqlite3.connect(self.path, timeout=5, isolation_level=None)

    def login(self, nik, device):
        con = self.connect()
        try:
            con.execute("BEGIN IMMEDIATE")
            row = con.execute("SELECT device_id FROM cashier_sessions WHERE nik=?", (nik,)).fetchone()
            if row and row[0] != device:
                con.execute("ROLLBACK")
                return False
            con.execute("INSERT OR REPLACE INTO cashier_sessions VALUES(?,?,?)", (nik, device, device + "-token"))
            con.execute("COMMIT")
            return True
        finally:
            con.close()

    def checkout(self, client_id, nik, device, shift, qty):
        con = self.connect()
        try:
            con.execute("BEGIN IMMEDIATE")
            prior = con.execute("SELECT nik,device_id,qty FROM transactions WHERE client_id=?", (client_id,)).fetchone()
            if prior:
                con.execute("COMMIT")
                return prior[0] == nik and prior[1] == device, "duplicate"
            session = con.execute("SELECT 1 FROM cashier_sessions WHERE nik=? AND device_id=?", (nik, device)).fetchone()
            active = con.execute("SELECT 1 FROM shifts WHERE id=? AND nik=? AND device_id=? AND status='open'", (shift, nik, device)).fetchone()
            if not session or not active:
                con.execute("ROLLBACK")
                return False, "unauthorized"
            stock = con.execute("SELECT stock FROM products WHERE id='P1'").fetchone()[0]
            if stock < qty:
                con.execute("ROLLBACK")
                return False, "insufficient"
            con.execute("UPDATE products SET stock=stock-? WHERE id='P1'", (qty,))
            con.execute("INSERT INTO transactions VALUES(?,?,?,?)", (client_id, nik, device, qty))
            con.execute("COMMIT")
            return True, "accepted"
        except Exception:
            try:
                con.execute("ROLLBACK")
            except Exception:
                pass
            raise
        finally:
            con.close()

    def test_one_nik_cannot_login_on_two_devices_concurrently(self):
        barrier = threading.Barrier(2)
        outcomes = []
        def worker(device):
            barrier.wait()
            outcomes.append(self.login("NIK1", device))
        t1 = threading.Thread(target=worker, args=("HP1",))
        t2 = threading.Thread(target=worker, args=("HP2",))
        t1.start(); t2.start(); t1.join(); t2.join()
        self.assertEqual(sum(outcomes), 1)
        con = self.connect()
        self.assertEqual(con.execute("SELECT COUNT(*) FROM cashier_sessions WHERE nik='NIK1'").fetchone()[0], 1)
        con.close()

    def test_logout_releases_nik_for_another_device(self):
        self.assertTrue(self.login("NIK1", "HP1"))
        con = self.connect(); con.execute("DELETE FROM cashier_sessions WHERE nik=? AND device_id=?", ("NIK1", "HP1")); con.close()
        self.assertTrue(self.login("NIK1", "HP2"))

    def test_concurrent_sales_cannot_oversell_stock(self):
        self.assertTrue(self.login("NIK1", "HP1"))
        self.assertTrue(self.login("NIK2", "HP2"))
        barrier = threading.Barrier(2)
        results = []
        def worker(tx, nik, device, shift):
            barrier.wait()
            results.append(self.checkout(tx, nik, device, shift, 4))
        t1 = threading.Thread(target=worker, args=("TX1", "NIK1", "HP1", "S1"))
        t2 = threading.Thread(target=worker, args=("TX2", "NIK2", "HP2", "S2"))
        t1.start(); t2.start(); t1.join(); t2.join()
        self.assertEqual(sum(1 for ok, status in results if ok and status == "accepted"), 1)
        con = self.connect(); self.assertEqual(con.execute("SELECT stock FROM products WHERE id='P1'").fetchone()[0], 1); con.close()


    def publish_master_stock(self, product_id, incoming_snapshot_stock, deltas):
        """Model setMasterData: merge latest Server stock and apply unique local deltas."""
        con = self.connect()
        try:
            con.execute("BEGIN IMMEDIATE")
            current = con.execute("SELECT stock FROM products WHERE id=?", (product_id,)).fetchone()
            stock = incoming_snapshot_stock if current is None else current[0]
            if current is not None:
                for op_id, delta in deltas:
                    done = con.execute("SELECT 1 FROM stock_ops WHERE op_id=?", (op_id,)).fetchone()
                    if done:
                        continue
                    stock += delta
                    con.execute("INSERT INTO stock_ops VALUES(?,?,?)", (op_id, product_id, delta))
            con.execute("INSERT OR REPLACE INTO products VALUES(?,?)", (product_id, stock))
            con.execute("COMMIT")
            return stock
        finally:
            con.close()

    def test_stale_master_publish_cannot_overwrite_kasir_sale(self):
        con = self.connect(); con.execute("UPDATE products SET stock=stock-3 WHERE id='P1'"); con.close()
        # Local Server copy started at 5, then a purchase added 2 while Kasir had already sold 3.
        # Native merge must start from current Server stock 2 and apply the +2 purchase delta.
        result = self.publish_master_stock('P1', incoming_snapshot_stock=7, deltas=[('OP-PURCHASE-1', 2)])
        self.assertEqual(result, 4)

    def test_stock_delta_is_applied_only_once(self):
        first = self.publish_master_stock('P1', incoming_snapshot_stock=6, deltas=[('OP-1', 1)])
        second = self.publish_master_stock('P1', incoming_snapshot_stock=6, deltas=[('OP-1', 1)])
        self.assertEqual(first, 6)
        self.assertEqual(second, 6)

    def test_retry_of_committed_transaction_does_not_deduct_stock_twice(self):
        self.assertTrue(self.login("NIK1", "HP1"))
        self.assertEqual(self.checkout("TX1", "NIK1", "HP1", "S1", 3), (True, "accepted"))
        # Duplicate resolution is checked before the shift-active check, supporting lost HTTP replies.
        con = self.connect(); con.execute("UPDATE shifts SET status='closed' WHERE id='S1'"); con.close()
        self.assertEqual(self.checkout("TX1", "NIK1", "HP1", "S1", 3), (True, "duplicate"))
        con = self.connect(); self.assertEqual(con.execute("SELECT stock FROM products WHERE id='P1'").fetchone()[0], 2); con.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
