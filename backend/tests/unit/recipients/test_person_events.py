"""Every occasion of each person in the People table: their own events and those they take part in."""
from src.modules.recipients.service import person_events


def test_own_and_joined_events_are_listed_by_date():
    events = [
        {"id": "e1", "recipient_id": "a", "event_name": "Diwali", "event_date": "2027-10-29"},
        {"id": "e2", "recipient_id": "b", "event_name": "Promotion", "event_date": "2027-01-05"},
    ]

    class Query:
        def __init__(self, table):
            self.table, self.filter = table, None

        def __getattr__(self, _):
            return lambda *a: self

        def in_(self, column, values):
            self.filter = (column, set(values))
            return self

        def execute(self):
            if self.table == "event_participants":
                data = [{"event_id": "e2", "recipient_id": "a"}]
            else:
                data = [e for e in events if e[self.filter[0]] in self.filter[1]]
            return type("R", (), {"data": data})()

    database = type("Db", (), {"table": lambda self, name: Query(name)})()
    found = person_events(database, "t", ["a"])
    assert [o.name for o in found["a"]] == ["Promotion", "Diwali"] and "b" not in found
