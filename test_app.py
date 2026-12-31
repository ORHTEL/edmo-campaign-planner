import tempfile
import unittest
from app import app

BRIEF = dict(
    title="Explore the MBA",
    program="MBA",
    event="Webinar",
    date="2030-02-01T12:00",
    audience="Graduates",
    budget=4000,
    goal=180,
)


class CampaignTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        app.config.update(TESTING=True, DATABASE=directory.name + "/test.db")
        self.client = app.test_client()
        self.client.post("/demo/marketing", json={})
        self.state = {"revision": 0}
        self.post("brief", **BRIEF)

    def post(self, action, status=200, **data):
        response = self.client.post(
            "/api", json=dict(action=action, revision=self.state["revision"], **data)
        )
        self.assertEqual(response.status_code, status, response.json)
        if status == 200:
            self.state = response.json

    def draft(self):
        self.post("plan", rows=self.state["rows"])

    def approve_all(self):
        self.draft()
        for i in range(len(self.state["assets"])):
            self.post("approve", index=i)

    def test_advisor_cannot_read_or_write(self):
        self.client.post("/demo/advisor", json={})
        self.assertEqual(self.client.get("/api").status_code, 403)
        self.post("brief", 403, role="marketing", **BRIEF)

    def test_anonymous_forbidden(self):
        self.assertEqual(app.test_client().get("/api").status_code, 403)

    def test_stale_tab(self):
        response = self.client.post("/api", json={"revision": 0, "action": "launch"})
        self.assertEqual(response.status_code, 409)

    def test_no_skipping_plan(self):
        self.post("approve", 422, index=0)
        self.post("launch", 422, confirm=True)

    def test_over_budget(self):
        self.state["rows"][0]["amount"] += 1
        self.post("plan", 422, rows=self.state["rows"])

    def test_empty_mix(self):
        for row in self.state["rows"]:
            row["selected"] = False
        self.post("plan", 422, rows=self.state["rows"])

    def test_google_limits(self):
        self.draft()
        for h, b in [(31, 90), (30, 91), (30, 90)]:
            self.post("edit", index=0, headline="a" * h, body="b" * b)
            self.post("approve", 422 if h > 30 or b > 90 else 200, index=0)

    def test_promises(self):
        self.draft()
        for text in [
            "Guaranteed admission",
            "You will get a job",
            "100% placement",
            "You’ll be accepted",
        ]:
            self.post("edit", index=0, headline="MBA", body=text)
            self.post("approve", 422, index=0)

    def test_consent_required(self):
        self.draft()
        self.post("edit", index=6, headline="Register", body="Join us", consent=False)
        self.post("approve", 422, index=6)

    def test_edit_cancels_approval(self):
        self.approve_all()
        self.post("edit", index=0, headline="Explore", body="Welcome", approved=True)
        self.post("launch", 422, confirm=True)

    def test_regenerate_cancels_approval(self):
        self.approve_all()
        previous = self.state["assets"][0]["headline"]
        self.post("regenerate", index=0)
        self.assertNotEqual(previous, self.state["assets"][0]["headline"])
        self.post("launch", 422, confirm=True)

    def test_confirmation_and_audit(self):
        self.approve_all()
        self.post("launch", 422)
        self.post("launch", confirm=True)
        saved = self.client.get("/api").json
        self.assertEqual(saved["stage"], "live")
        self.assertEqual(len(saved["log"]), 10)
        self.assertTrue(
            all(x["user"] and x["time"] and x["action"] for x in saved["log"])
        )
        self.post("launch", 422, confirm=True)

    def test_channel_copy(self):
        self.draft()
        assets = self.state["assets"]
        self.assertEqual(len({a["body"] for a in assets}), len(assets))
        for asset in assets:
            self.assertFalse(asset["errors"])
            self.assertIn("Feb 1, 2030 at 12:00 PM ET", asset["body"])

    def test_long_names_still_fit(self):
        self.post(
            "brief",
            **{**BRIEF, "program": "P" * 120, "event": "E" * 120, "title": "T" * 120}
        )
        self.draft()
        for i in range(len(self.state["assets"])):
            for variant in range(3):
                with self.subTest(asset=i, variant=variant):
                    self.assertFalse(self.state["assets"][i]["errors"])
                    self.post("regenerate", index=i)
