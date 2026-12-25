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
        self.db.executescript((ROOT / "migrations/0003_answer_cache.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations/0004_groq_usage_windows.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations/0005_qa_datasets.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations/0006_openjarvis_learning.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations/0007_adaptive_learning.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations/0008_codex_and_connectors.sql").read_text(encoding="utf-8"))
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
            "alfred_answer_cache", "alfred_groq_usage_windows", "alfred_learning_traces",
            "alfred_model_quality", "qa_examples", "alfred_codex_sessions",
            "gmail_connections", "gmail_oauth_states",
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

    def test_groq_quota_windows_are_global_and_model_scoped(self):
        self.db.execute(
            "INSERT INTO alfred_groq_usage_windows (model_id,window_type,window_start,requests,tokens,updated_at) VALUES (?,?,?,?,?,?)",
            ("openai/gpt-oss-20b","minute",1795363200,1,2000,"2026-11-22T00:00:00Z"),
        )
        row = self.db.execute(
            "SELECT requests,tokens FROM alfred_groq_usage_windows WHERE model_id=? AND window_type=?",
            ("openai/gpt-oss-20b","minute"),
        ).fetchone()
        self.assertEqual(row, (1,2000))
        # O contador não tem user_id: todos os usuários compartilham a mesma cota organizacional.
        columns = {r[1] for r in self.db.execute("PRAGMA table_info(alfred_groq_usage_windows)")}
        self.assertNotIn("user_id", columns)

    def test_codex_sessions_are_user_scoped_and_cascade(self):
        self.db.execute(
            "INSERT INTO alfred_codex_sessions (id,user_id,repository,branch,history_json,files_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
            ("c1","u1","Tsukisz369/ALFRED","feature/test","[]","[]","2026-12-20T00:00:00Z","2026-12-20T00:00:00Z"),
        )
        one = self.db.execute("SELECT repository FROM alfred_codex_sessions WHERE user_id=?",("u1",)).fetchall()
        two = self.db.execute("SELECT repository FROM alfred_codex_sessions WHERE user_id=?",("u2",)).fetchall()
        self.assertEqual(one, [("Tsukisz369/ALFRED",)])
        self.assertEqual(two, [])
        self.db.execute("DELETE FROM users WHERE id='u1'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM alfred_codex_sessions WHERE user_id='u1'").fetchone()[0], 0)

    def test_gmail_oauth_state_is_bound_to_user(self):
        self.db.execute(
            "INSERT INTO gmail_oauth_states (state,user_id,expires_at) VALUES (?,?,?)",
            ("one-time-state","u1","2027-01-01T00:00:00Z"),
        )
        self.assertEqual(self.db.execute("SELECT user_id FROM gmail_oauth_states WHERE state=?",("one-time-state",)).fetchone(),("u1",))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM gmail_oauth_states WHERE state=? AND user_id=?",("one-time-state","u2")).fetchone()[0],0)

    def test_scheduled_tasks_are_per_user(self):
        self.db.execute(
            "INSERT INTO alfred_tasks (id,user_id,task_type,title,cadence,next_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
            ("t1","u1","weekly_review","Weekly review","weekly","2026-11-28T12:00:00Z","2026-11-21T12:00:00Z","2026-11-21T12:00:00Z"),
        )
        rows = self.db.execute("SELECT title FROM alfred_tasks WHERE user_id=?",("u2",)).fetchall()
        self.assertEqual(rows, [])

if __name__ == "__main__":
    unittest.main(verbosity=2)
