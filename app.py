import json
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from flask import Flask, request, session
from planner import LIMITS, Templates, apply, check

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.getenv("SECRET_KEY") or secrets.token_hex(32),
    DATABASE=os.getenv("DATABASE", "/tmp/planner.db" if os.getenv("VERCEL") else "planner.db"),
    MAX_CONTENT_LENGTH=65536,
    SESSION_COOKIE_SAMESITE="Lax",
)
generator = Templates()


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.post("/demo/<role>")
def login(role):
    if role not in ("marketing", "advisor") or not request.is_json:
        return {"error": "Unknown demo account"}, 403
    session.setdefault("workspace", secrets.token_hex(16))
    session["role"] = role
    return {"role": role}


@app.get("/identity")
def identity():
    return {"role": session.get("role")}


@app.route("/api", methods=["GET", "POST"])
def api():
    if session.get("role") != "marketing":
        return {"error": "Marketing access required."}, 403
    key = session["workspace"]
    with closing(sqlite3.connect(app.config["DATABASE"])) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS plans (id TEXT PRIMARY KEY, data TEXT)")
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT data FROM plans WHERE id=?", (key,)).fetchone()
        state = json.loads(row[0]) if row else dict(stage="brief", log=[], revision=0)
        if request.method == "POST":
            data = request.get_json()
            if not isinstance(data, dict) or data.get("revision") != state["revision"]:
                return {
                    "error": "Plan changed. Reload to review the latest version."
                }, 409
            try:
                action = apply(state, data.get("action"), data, generator)
            except ValueError as error:
                return {"error": str(error)}, 422
            state["revision"] += 1
            state["log"].append(
                dict(
                    user="marketing@example.edu",
                    action=action,
                    time=datetime.now(timezone.utc).isoformat(),
                )
            )
            db.execute(
                "INSERT OR REPLACE INTO plans VALUES (?,?)", (key, json.dumps(state))
            )
        for asset in state.get("assets", []):
            asset.update(errors=check(asset), limits=LIMITS[asset["name"]])
        return state


if __name__ == "__main__":
    app.run(port=5050)
