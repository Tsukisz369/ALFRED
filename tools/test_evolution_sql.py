import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class EvolutionSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript((ROOT / "migrations/0001_initial.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations/0002_evolution.sql").read_text(encoding="utf-8"))
        self.db.executemany(
            "INSERT INTO users (id,email,name,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)",
            [
                ("u1","one@example.test","One","hash","salt","2026-01-01T00:00:00Z"),
                ("u2","two@example.test","Two","hash","salt","2026-01-01T00:00:00Z"),
            ],
        )

    def tearDown(self):
        self.db.close()

    def test_all_evolution_tables_exist(self):
        expected = {
            "alfred_memories", "alfred_events", "alfred_feedback",
            "alfred_social_preferences", "alfred_tasks", "alfred_eval_runs",
        }
        actual = {row[0] for row in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )}
        self.assertTrue(expected.issubset(actual))

    def test_memories_are_scoped_by_user(self):
        self.db.execute(
            "INSERT INTO alfred_memories (id,user_id,category,content,created_at,updated_at) VALUES (?,?,?,?,?,?)",
            ("m1","u1","project","Private project","2026-11-21T00:00:00Z","2026-11-21T00:00:00Z"),
        )
        one = self.db.execute("SELECT content FROM alfred_memories WHERE user_id=?",("u1",)).fetchall()
        two = self.db.execute("SELECT content FROM alfred_memories WHERE user_id=?",("u2",)).fetchall()
        self.assertEqual(one, [("Private project",)])
        self.assertEqual(two, [])

    def test_user_deletion_cascades_private_memories(self):
        self.db.execute(
            "INSERT INTO alfred_memories (id,user_id,category,content,created_at,updated_at) VALUES (?,?,?,?,?,?)",
            ("m1","u1","fact","Private fact","2026-11-21T00:00:00Z","2026-11-21T00:00:00Z"),
        )
        self.db.execute("DELETE FROM users WHERE id='u1'")
        count = self.db.execute("SELECT COUNT(*) FROM alfred_memories WHERE user_id='u1'").fetchone()[0]
        self.assertEqual(count, 0)

    def test_feedback_and_timeline_are_distinct(self):
        self.db.execute(
            "INSERT INTO alfred_feedback (id,user_id,rating,correction,created_at) VALUES (?,?,?,?,?)",
            ("f1","u1","correction","Use the official source","2026-11-21T00:00:00Z"),
        )
        self.db.execute(
            "INSERT INTO alfred_events (id,user_id,event_type,title,detail,created_at) VALUES (?,?,?,?,?,?)",
            ("e1","u1","interaction","Conversation finished","No transcript stored","2026-11-21T00:00:00Z"),
        )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM alfred_feedback").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT detail FROM alfred_events").fetchone()[0],"No transcript stored")

    def test_scheduled_tasks_are_per_user(self):
        self.db.execute(
            "INSERT INTO alfred_tasks (id,user_id,task_type,title,cadence,next_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
            ("t1","u1","weekly_review","Weekly review","weekly","2026-11-28T12:00:00Z","2026-11-21T12:00:00Z","2026-11-21T12:00:00Z"),
        )
        rows = self.db.execute("SELECT title FROM alfred_tasks WHERE user_id=?",("u2",)).fetchall()
        self.assertEqual(rows, [])

if __name__ == "__main__":
    unittest.main(verbosity=2)
