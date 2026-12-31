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
        "Searches for “{program}”",
        "Show the event when students compare programs.",
    ),
    ("Meta", 20, 30, "{audience}", "Promote the event on Facebook and Instagram."),
    (
        "LinkedIn",
        50,
        20,
        "Professionals exploring {program} programs",
        "Use job titles to reach people in relevant roles.",
    ),
    (
        "Retargeting",
        16,
        10,
        "Recent {program} page visitors",
        "Follow up with visitors who haven’t registered.",
    ),
    (
        "Email",
        5,
        5,
        "{program} mailing list",
        "Invite students who opted in to email updates.",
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
            "Enter a whole dollar amount of zero or more.",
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
            errors.append(
                f"Remove the promise of admission or a specific outcome from the {field}."
            )
    if asset["name"] == FORM and asset["consent"] is not True:
        errors.append("Include the email consent checkbox.")
    return errors


class Generator(Protocol):
    def generate(self, name: str, b: dict, version: int) -> dict: ...


class Templates:
    def generate(self, name, b, version):
        start = datetime.fromisoformat(b["date"])
        date = f"{start:%b} {start.day}, {start.year} at {start.hour % 12 or 12}:{start:%M %p} ET"
        program, event, title = b["program"], b["event"], b["title"]
        variant = version % 3
        cta = ["Register now.", "Reserve a spot.", "Sign up."][variant]
        question = [
            "How do classes fit around work?",
            "What does the application involve?",
            "Which courses would you take first?",
        ][variant]
        if name == "Google Search":
            headline = [f"{program} {event}", title, f"{program} admissions"][variant]
            body = f"Meet the admissions team on {date}. {cta}"
        elif name == "Meta":
            headline = [
                title,
                f"Join our {event.lower()}",
                f"Study options for {program}",
            ][variant]
            body = f"{question} Ask the {program} team on {date}. {cta}"
        elif name == "LinkedIn":
            headline = [
                f"{program} for working professionals",
                title,
                f"{program} admissions",
            ][variant]
            if "work" not in b["audience"].lower() and variant == 0:
                headline = f"{program} at Connected University"
            body = f"Compare course schedules and ask what to prepare before you apply. Join our {event.lower()} on {date}. {cta}"
        elif name == "Retargeting":
            headline = [
                f"Still weighing your options?",
                title,
                f"Questions about {program}?",
            ][variant]
            body = f"Join the {program} team on {date}. {cta}"
        elif name == "Email":
            headline = [
                f"Invitation to {title}",
                f"{title} on {start:%b} {start.day}",
                f"Your {program} questions",
            ][variant]
            body = (
                f"Hello,\n\nWe're hosting {title} on {date}. "
                f"Our admissions team will cover course schedules and how to apply.\n\n"
                f"{question} Bring your questions to the {event.lower()}. {cta}\n\n"
                "Admissions team\nConnected University"
            )
        elif name == "Landing page":
            headline = [title, f"Meet the {program} team", f"{program} admissions"][
                variant
            ]
            body = (
                f"{event} on {date}\n\n{question} "
                f"Join the {program} team to review course schedules, application steps and deadlines. "
                f"There will be time for questions.\n\nWho should attend? {b['audience']}.\n\n{cta}"
            )
        else:
            headline = [
                f"Register for {title}",
                f"Attend {title}",
                f"Sign up for {title}",
            ][variant]
            prompt = [
                "Enter your name and email below.",
                "Use your preferred email address.",
                "Complete both fields to register.",
            ][variant]
            body = f"{date}\n{prompt}"

        # Keep the date and a clear next step even when a long event name won't fit.
        max_title, max_body = LIMITS[name]
        if len(headline) > max_title:
            headline = ["Meet admissions", "Talk with our team", "Admissions event"][
                variant
            ]
        if len(body) > max_body:
            body = f"Join Connected University on {date}. {cta}"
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
