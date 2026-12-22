"""Disposable experiment. Synthetic records, no files, network or project imports."""
import sqlite3
import unittest


def connect():
    db = sqlite3.connect(":memory:")
    db.executescript("""
        PRAGMA foreign_keys = ON;
        CREATE TABLE student(id TEXT PRIMARY KEY, name TEXT, phone TEXT);
        CREATE TABLE enrollment(id TEXT PRIMARY KEY, student_id TEXT REFERENCES student,
                                course TEXT, state TEXT);
        CREATE TABLE run(id TEXT PRIMARY KEY, enrollment_id TEXT REFERENCES enrollment,
                         kind TEXT, version INTEGER, UNIQUE(enrollment_id,kind));
        CREATE TABLE event(id TEXT PRIMARY KEY, run_id TEXT REFERENCES run);
        INSERT INTO student VALUES ('017','Lan','218'),('018','Anh','218');
    """)
    return db


def admit(db, row):
    key, person, course = row
    if not person:
        return "review"
    with db:
        old = db.execute("SELECT student_id, course FROM enrollment WHERE id=?", (key,)).fetchone()
        if old:
            return "unchanged" if old == (person, course) else "conflict"
        db.execute("INSERT INTO enrollment VALUES (?,?,?,'historical')", row)
    return "added"


def merge(old, new, overrides):
    """Stable field keys. Conflicts block publication instead of losing a custom edit."""
    result = {key: dict(field) for key, field in new.items()}
    for key, values in overrides.items():
        if key not in new or key not in old or old[key]["type"] != new[key]["type"]:
            raise ValueError(key)
        for prop, value in values.items():
            if prop not in {"label", "order"}:
                raise ValueError(prop)
            if old[key].get(prop) != new[key].get(prop) and new[key].get(prop) != value:
                raise ValueError(prop)
            result[key][prop] = value
    return result


class Experiment(unittest.TestCase):
    def setUp(self):
        self.db = connect()
        self.addCleanup(self.db.close)
        self.old = {"class": {"type": "text", "label": "Class", "order": 2}}
        self.custom = {"class": {"order": 1}}

    def rows(self, sql):
        return self.db.execute(sql).fetchall()

    def test_shared_phone_is_not_identity(self):
        self.assertEqual(len(self.rows("SELECT id FROM student WHERE phone='218'")), 2)
        self.assertEqual(admit(self.db, ("011", None, "A1")), "review")
        self.assertFalse(self.rows("SELECT * FROM enrollment"))

    def test_reimport_and_changed_owner(self):
        data = [("001", "017", "A1"), ("001", "017", "A1"), ("001", "018", "A1")]
        self.assertEqual([admit(self.db, row) for row in data], ["added", "unchanged", "conflict"])
        self.assertEqual(self.rows("SELECT student_id FROM enrollment"), [("017",)])
        self.assertFalse(self.rows("SELECT * FROM run"))
        self.assertFalse(self.rows("SELECT * FROM event"))

    def test_repeat_course_multiple_processes_and_cancel(self):
        for key in ("001", "002"):
            admit(self.db, (key, "017", "A1"))
        self.db.executescript("""
            INSERT INTO run VALUES ('r1','002','payment',1),('r2','002','placement',2);
            UPDATE enrollment SET state='cancelled' WHERE id='002';
        """)
        self.assertEqual(self.rows("SELECT state FROM enrollment ORDER BY id"), [("historical",), ("cancelled",)])
        self.assertEqual(self.rows("SELECT version FROM run ORDER BY id"), [(1,), (2,)])
        self.assertEqual(len(self.rows("SELECT * FROM student")), 2)

    def test_atomic_failure(self):
        with self.assertRaises(sqlite3.IntegrityError), self.db:
            self.db.execute("INSERT INTO enrollment VALUES ('002','017','A2','new')")
            self.db.execute("INSERT INTO event VALUES ('e','missing')")
        self.assertFalse(self.rows("SELECT * FROM enrollment"))

    def test_rename_preserves_order(self):
        new = {"class": {"type": "text", "label": "Group", "order": 2}}
        self.assertEqual(merge(self.old, new, self.custom)["class"],
                         {"type": "text", "label": "Group", "order": 1})
        self.assertEqual(new["class"]["order"], 2)

    def test_deletion_type_change_and_competing_edit(self):
        for new in ({}, {"class": {"type": "date"}}, {"class": {"type": "text", "order": 3}}):
            with self.assertRaises(ValueError):
                merge(self.old, new, self.custom)

    def test_cannot_override_permissions_in_layout(self):
        with self.assertRaises(ValueError):
            merge(self.old, self.old, {"class": {"canRead": True}})


if __name__ == "__main__":
    unittest.main(verbosity=2)
