"""Campaign rules. All monetary values are whole US dollars."""

import re
import unicodedata
from datetime import datetime
from typing import Protocol

CHANNELS = [
    (
        "Google Search",
        32,
        35,
        "People searching for {program}",
        "Reach students actively comparing programs.",
    ),
    ("Meta", 20, 30, "{audience}", "Introduce the event in social feeds."),
    (
        "LinkedIn",
        50,
        20,
        "Professionals interested in {program}",
        "Reach working learners by career interest.",
    ),
    (
        "Retargeting",
        16,
        10,
        "Recent {program} page visitors",
        "Remind visitors who left before registering.",
    ),
    (
        "Email",
        5,
        5,
        "Opted-in contacts among {audience}",
        "Invite existing inquiries at low delivery cost.",
    ),
]
LIMITS = {
    "Google Search": (30, 90),
    "Meta": (40, 125),
    "LinkedIn": (70, 150),
    "Retargeting": (50, 125),
    "Email": (70, 500),
    "Landing page": (120, 1000),
    "Registration form": (120, 300),
}
FORM = "Registration form"
CLAIM = re.compile(
    r"\b(guarantee\w*|guaranty|assured|assure|promise\w*|automatic admission|"
    r"certain admission|sure admission|100\s*(?:%|percent)|secure your (?:admission|degree|job)|"
    r"(?:will|you ll|you re|you are|always|everyone|definitely|certain to) "
    r"(?:be |get |receive |land |earn |gain |find |secure |a |an |your )*"
    r"(?:admit\w*|admission|accepted|acceptance|job|hired|salary|raise|promotion|scholarship|degree|graduate\w*|employment|pass|succeed|career|placed|placement|income)\b|"
    r"get (?:admitted|accepted)|no rejection|job awaits)"
)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def clean(data, key, size=120):
    value = data.get(key)
    require(isinstance(value, str) and 0 < len(value.strip()) <= size, f"Check {key}.")
    return value.strip()


def brief(data):
    b = {k: clean(data, k) for k in ("event", "program", "title", "date", "audience")}
    datetime.strptime(b["date"], "%Y-%m-%dT%H:%M")
    for key in ("goal", "budget"):
        n = data.get(key)
        require(type(n) is int and 0 < n <= 10000000, f"Invalid {key}.")
        b[key] = n
    return b


def recommend(b):
    rows = []
    remaining = b["budget"]
    for i, (name, cost, share, audience, reason) in enumerate(CHANNELS):
        amount = remaining if i == len(CHANNELS) - 1 else b["budget"] * share // 100
        remaining -= amount
        rows.append(
            dict(
                name=name,
                cost=cost,
                amount=amount,
                selected=amount > 0,
                audience=audience.format(**b),
                reason=reason,
            )
        )
    return rows


def allocate(rows, edits):
    require(isinstance(edits, list) and len(edits) == len(rows), "Missing channels.")
    for row, edit in zip(rows, edits):
        require(isinstance(edit, dict), "Invalid channel.")
        amount, selected = edit.get("amount"), edit.get("selected")
        require(
            type(amount) is int and 0 <= amount <= 10000000 and type(selected) is bool,
            "Use whole, nonnegative budgets.",
        )
        row.update(amount=amount, selected=selected)


def check(asset):
    errors = []
    for field, limit in zip(("headline", "body"), LIMITS[asset["name"]]):
        value = asset[field]
        if not value.strip() or len(value) > limit:
            errors.append(f"{field.title()} must contain 1–{limit} characters.")
        normalized = unicodedata.normalize("NFKC", value).lower()
        if CLAIM.search(re.sub(r"[^\w%]+", " ", normalized)):
            errors.append(f"Remove the promise of admission or results in the {field}.")
    if asset["name"] == FORM and asset["consent"] is not True:
        errors.append("Include the email consent checkbox.")
    return errors


class Generator(Protocol):
    def generate(self, name: str, b: dict, version: int) -> dict: ...


class Templates:
    def generate(self, name, b, version):
        date = datetime.fromisoformat(b["date"]).strftime("%b %d, %Y at %I:%M %p ET")
        program, event = b["program"], b["event"].lower()
        title = b["title"]
        hooks = {
            "Google Search": ("Explore", "Discover", "Study"),
            "Meta": ("Curious about", "Get to know", "Explore"),
            "LinkedIn": ("Make time for", "Explore", "Learn about"),
            "Retargeting": ("Still considering", "Revisit", "Explore"),
            "Email": ("Invitation to", "Join us for", "Coming up"),
            "Landing page": ("Explore", "Discover", "Inside"),
            FORM: ("Register for", "Sign up for", "Attend"),
        }
        headline = hooks[name][version % 3] + " " + program
        if len(headline) > LIMITS[name][0]:
            headline = ["Join our event", "Meet the team", "Program overview"][
                version % 3
            ]
        cta = ["Register now.", "Sign up today.", "Save a seat."][version % 3]
        body = f"{title} · {date}. {cta}"
        if name == "Landing page":
            body = (
                f'{title} • {date}\n\nJoin Connected University for a {event} for {b["audience"]}. '
                f"Explore {program}, review application steps and bring your questions. {cta}"
            )
        if name == FORM:
            body = (
                f"{title} • {date}. "
                + [
                    "Enter your details below.",
                    "Use your preferred email.",
                    "Complete both fields.",
                ][version % 3]
            )
        if name == "Email":
            body = f"Hello,\n\nJoin Connected University for our {event}, {body}\n\nAdmissions team"
        if len(body) > LIMITS[name][1]:
            body = f"Connected University • {date}. {cta}"
        return dict(
            name=name,
            headline=headline,
            body=body,
            consent=name == FORM,
            version=version,
            approved=False,
        )


def apply(state, action, data, generator: Generator):
    stage = state["stage"]
    if action == "brief":
        b = brief(data)
        state.update(brief=b, rows=recommend(b), assets=[], stage="plan")
        return "Created brief · " + b["title"]
    if action in ("allocate", "plan"):
        require(stage == "plan", "Plan is locked.")
        rows = state["rows"]
        allocate(rows, data.get("rows"))
        if action == "allocate":
            return "Edited channel allocation"
        chosen = [r for r in rows if r["selected"]]
        require(
            chosen and all(r["amount"] for r in chosen), "Fund each selected channel."
        )
        require(
            sum(r["amount"] for r in chosen) <= state["brief"]["budget"], "Over budget."
        )
        names = [r["name"] for r in chosen] + ["Landing page", FORM]
        state.update(
            stage="draft",
            assets=[generator.generate(n, state["brief"], 0) for n in names],
        )
        return "Approved plan · " + ", ".join(names[:-2])
    require(stage == "draft", "Approve the plan first. Live assets are locked.")
    assets = state["assets"]
    if action == "launch":
        require(data.get("confirm") is True, "Confirm launch.")
        require(
            assets and all(a["approved"] and not check(a) for a in assets),
            "Review all assets.",
        )
        state["stage"] = "live"
        return "Simulated launch · " + state["brief"]["title"]
    i = data.get("index")
    require(type(i) is int and 0 <= i < len(assets), "Unknown asset.")
    asset = assets[i]
    name = asset["name"]
    if action == "edit":
        for key in ("headline", "body"):
            value = data.get(key)
            require(isinstance(value, str) and len(value) <= 4000, "Invalid text.")
            asset[key] = value
        asset.update(
            consent=name == FORM and data.get("consent") is True, approved=False
        )
        return "Edited " + name
    if action == "regenerate":
        assets[i] = generator.generate(name, state["brief"], asset["version"] + 1)
        return "Regenerated " + name
    require(action == "approve" and not asset["approved"], "Invalid approval.")
    errors = check(asset)
    require(not errors, " ".join(errors))
    asset["approved"] = True
    return "Approved " + name
