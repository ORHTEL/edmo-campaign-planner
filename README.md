# EDMO 360 | Connected University

[Open the live demo](https://edmo-campaign-planner-szfb.onrender.com) · [Review walkthrough](#a-90-second-review) · [Automated checks](https://github.com/ORHTEL/edmo-campaign-planner/actions/workflows/tests.yml)

The free demo can take about a minute to wake up. Start with the prefilled Online MBA webinar and select **Recommend channels**. Each browser gets a separate workspace.

Connected University’s marketing team can plan an admissions event, compare channel budgets and approve the copy for each placement. All data is fictional. Launching records a simulation without purchasing ads or emailing anyone.

![Five channels and a live registration forecast](mix.png)

## Run locally

Use Python 3.11+ from the repository root on macOS or Linux.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest -v
python app.py
```

Open http://localhost:5050. On Windows use .venv\Scripts\activate instead of source. To host on Render, create a Blueprint from this repository using render.yaml. Free hosting can sleep and reset its local disk. Use a persistent volume and set DATABASE to its SQLite path for longer retention. Set a stable random SECRET_KEY via the host for session continuity across restarts.

## A 90-second review

1. Submit the sample webinar. The $4,000 plan predicts 184 registrations against a goal of 180. Remove LinkedIn to see the trade-off, then restore it.
2. Approve the mix. Change the Google headline to “Guaranteed admission” and save. Approval is blocked even though it fits the character limit. Regenerate and approve.
3. Approve the remaining assets. On the registration form remove the consent field and save. Restore it, save and approve.
4. Revisit Google and regenerate. Launch becomes unavailable until the new copy is approved. Confirm launch and refresh to see the stored result. Open **Activity log** in the header.
5. Switch to Admissions advisor. Requests to /api now return 403, including requests with a forged marketing role in the body.

## Architecture

```text
HTML + CSS + JS  →  Flask /api  →  planner.apply  →  Generator protocol
                         │             │                 └─ Templates
                    signed session     └─ validation and approval rules
                         └─ SQLite transaction (state + audit)
```

Each browser gets an isolated workspace ID in its signed session. The demo account selector simulates signing into two identities. Anyone can choose either demo account. Production needs university SSO and server-managed account assignments. Only the marketing session can view or change the plan. The activity log records changes under marketing@example.edu.

SQLite stores one plans row per workspace. Its JSON holds a revision, workflow stage, event brief, channel rows, assets and chronological activity log. Each asset has a channel, headline, body, consent flag, generation version and approval flag. A new brief replaces the current plan while keeping its log. A transaction checks the submitted revision before changing anything, so an older tab cannot approve unseen changes. Save mix and Save & check persist edits. Unsaved typing stays in the browser.

## Decisions and limits

- Forecasts sum the floor of each selected budget divided by its assumed cost per registration. Search, Meta, LinkedIn, retargeting and email use $32, $20, $50, $16 and $5 respectively. These are illustrative costs, including delivery for email. A shortfall is visible, while overspending blocks approval. The model assumes distinct audiences and unlimited reach.
- Google uses 30 and 90 characters. Other limits are internal demo choices. A pattern check flags common outcome promises. Wording can slip through or trigger false positives, so human review remains required. The consent check verifies field presence, never preselects consent and collects no addresses.
- The template generator runs offline. Regeneration rotates through three variants. The optional LLM and chat features are omitted. Next steps would be historical channel estimates adjusted for audience overlap, durable multi-event history, institutional sign-in and an evaluated second generator behind the same interface.
- The 14 API tests cover authorization, stale writes, budget constraints, copy boundaries, promises, consent, approval invalidation and launch confirmation. GitHub Actions runs them on pushes and pull requests.

## Optional browser test

With the server running, open a second terminal in the same environment and run the following commands. Playwright is a development-only dependency.

```sh
python -m pip install playwright
python -m playwright install chromium
python walkthrough.py
```

The walkthrough runs in Chromium at 1280px and 390px. It checks the calendar on desktop, changes the channel mix, corrects a claim, restores consent, cancels and confirms launch, opens the log and verifies that the advisor cannot access the plan. Set `DEMO_URL` to test a deployed instance.

## Development notes

- Public Sans is bundled locally under the [SIL Open Font License](static/fonts/LICENSE.txt).
- OpenAI Codex helped interpret the brief, wrote the application, tests and documentation, and ran the checks and deployment. The planner uses offline templates for campaign copy.
