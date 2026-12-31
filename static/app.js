import { calendar, eventTime } from "./calendar.js";

const $ = (id) => document.getElementById(id);
const escapeHTML = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const usd = (n) => "$" + n.toLocaleString("en-US");
const cents = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const tick =
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>';
const forward =
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';
let state,
  index = 0,
  dirty = false,
  pending = false,
  timeout;

function notice(text) {
  clearTimeout(timeout);
  $("notice").textContent = text;
  $("notice").hidden = false;
  timeout = setTimeout(() => ($("notice").hidden = true), 3000);
}

function modal(title, content, action, onConfirm) {
  const dialog = $("modal");
  $("dialog-title").textContent = title;
  $("dialog-body").innerHTML = content;
  $("dialog-actions").hidden = !action;
  $("confirm").textContent = action || "";
  $("confirm").onclick = () => {
    dialog.close();
    onConfirm();
  };
  dialog.showModal();
  if (action) $("cancel").focus();
}
$("close").onclick = $("cancel").onclick = () => $("modal").close();
$("history").onclick = () => {
  const list = state.log
    .slice()
    .reverse()
    .map(
      (item) => `<li>
    <b>${escapeHTML(item.action)}</b>
    <small>${escapeHTML(item.user)} · ${new Date(item.time).toLocaleString()}</small>
  </li>`,
    )
    .join("");
  modal(
    "Activity log",
    list ? `<ol class="log">${list}</ol>` : "<p>No changes yet.</p>",
  );
};

async function request(url, data) {
  const response = await fetch(
    url,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

function report(error) {
  modal(
    "Could not complete this step",
    `<p>${escapeHTML(error.message)}</p>`,
    "Reload",
    () => location.reload(),
  );
}

async function start() {
  let { role } = await request("/identity");
  if (!role) role = (await request("/demo/marketing", {})).role;
  $("role").value = role;
  $("role").disabled = false;
  if (role === "advisor") {
    $("app").innerHTML =
      '<h1>Admissions advisor</h1><section class="sheet pad">Campaign planning is limited to Marketing. Choose Marketing in the account menu to try the planner.</section>';
    return;
  }
  state = await request("/api");
  $("history").hidden = false;
  index = Math.max(0, state.assets?.findIndex((a) => !a.approved) ?? 0);
  render();
}

$("role").onchange = async () => {
  try {
    await request("/demo/" + $("role").value, {});
    location.reload();
  } catch (error) {
    report(error);
  }
};

async function send(action, data = {}) {
  if (pending) return;
  pending = true;
  $("app").inert = true;
  $("role").disabled = true;
  $("app").setAttribute("aria-busy", "true");
  try {
    state = await request("/api", {
      action,
      revision: state.revision,
      ...data,
    });
    if (action === "approve") {
      const next = state.assets.findIndex((a) => !a.approved);
      if (next >= 0) index = next;
    }
    if (action === "plan" || action === "brief") index = 0;
    render();
    if (["plan", "brief", "launch"].includes(action)) window.scrollTo(0, 0);
    if (action === "approve" && window.innerWidth <= 800) {
      if (state.assets.every((a) => a.approved))
        $("launch").scrollIntoView({ block: "center" });
      else window.scrollTo(0, 0);
    }
    if (action === "allocate") notice("Channel budgets saved");
    if (action === "edit") notice("Draft saved");
  } catch (error) {
    report(error);
  } finally {
    pending = false;
    $("app").inert = false;
    $("role").disabled = false;
    $("app").removeAttribute("aria-busy");
  }
}

function render(stage = state.stage) {
  dirty = false;
  const current = ["brief", "plan", "draft", "live"].indexOf(stage);
  const steps = ["Brief", "Channels", "Review", "Launch"]
    .map(
      (label, i) => `
    <li ${i === current ? 'aria-current="step"' : ""} class="${i < current ? "done" : ""}">
      <span>${i < current ? tick : i + 1}</span>${label}
    </li>`,
    )
    .join("");
  $("app").innerHTML =
    `<div class="heading"><h1>Campaign planner</h1><ol class="steps" aria-label="Progress">${steps}</ol></div>
    <div id="view" class="sheet"></div>`;
  const screens = { brief, plan, draft, live };
  screens[stage]();
}

const sample = {
  event: "Webinar",
  program: "Online MBA",
  title: "Inside the Online MBA",
  date: new Date().getFullYear() + 1 + "-01-14T18:00",
  audience: "Working professionals",
  goal: 180,
  budget: 4000,
};

function brief() {
  const b = state.brief || sample;
  const [date, time] = b.date.split("T");
  $("view").innerHTML = `
    <form id="brief">
      <div class="split">
        <section class="pad">
          <div class="row section-title"><h2>Event details</h2><button type="button" class="link" id="clearBrief">Clear form</button></div>
          <div class="fields">
            <label class="wide">Event title<input name="title" required maxlength="120" value="${escapeHTML(b.title)}"></label>
            <label>Event type<input name="event" list="types" required maxlength="120" value="${escapeHTML(b.event)}"></label>
            <datalist id="types"><option>Webinar</option><option>Open house</option><option>Campus tour</option><option>Information session</option><option>Student panel</option></datalist>
            <label>Program<input name="program" required maxlength="120" value="${escapeHTML(b.program)}"></label>
            <label>Event date<input name="date" type="date" required max="9999-12-31" value="${date}"></label>
            <label>Start time (ET)<input name="time" type="time" required value="${time}"></label>
            <label class="wide">Target audience<input name="audience" required maxlength="120" value="${escapeHTML(b.audience)}"></label>
            <label>Registration goal<input name="goal" type="number" required min="1" max="10000000" value="${b.goal}"></label>
            <label>Paid budget<span class="money">$<input name="budget" type="number" required min="1" max="10000000" value="${b.budget}"><small>USD</small></span></label>
          </div>
        </section>
        <aside class="pad schedule">
          <div id="calendar"></div>
          <div class="appointment"><b id="eventName"></b><small id="eventTime"></small></div>
          <div class="row target"><span>Target cost per registration</span><b id="cost"></b></div>
        </aside>
      </div>
      <footer>
        ${state.brief ? '<button type="button" id="back">Cancel</button>' : "<small>Simulation only. No ads or emails will be sent.</small>"}
        <button type="submit" class="primary">Recommend channels ${forward}</button>
      </footer>
    </form>`;
  const form = $("brief"),
    fields = form.elements;
  calendar($("calendar"), fields.date);
  function update() {
    $("eventName").textContent = fields.title.value.trim() || "Untitled event";
    $("eventTime").textContent = eventTime(
      fields.date.value + "T" + fields.time.value,
    );
    $("cost").textContent =
      fields.goal.value > 0 && fields.budget.value > 0
        ? cents(fields.budget.value / fields.goal.value)
        : "—";
  }
  form.oninput = update;
  update();
  if (state.brief) $("back").onclick = () => render();
  $("clearBrief").onclick = () => {
    if ($("clearBrief").textContent === "Clear form") {
      for (const input of form.querySelectorAll("input")) input.value = "";
      $("clearBrief").textContent = state.brief
        ? "Restore values"
        : "Use sample";
      fields.title.focus();
    } else {
      form.reset();
      $("clearBrief").textContent = "Clear form";
    }
    fields.date.dispatchEvent(new Event("input", { bubbles: true }));
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    data.date += "T" + data.time;
    delete data.time;
    data.goal = Number(data.goal);
    data.budget = Number(data.budget);
    if (!state.brief) return send("brief", data);
    modal(
      "Replace the current plan?",
      "<p>This will reset channel budgets, drafts and approvals. The activity log will stay available.</p>",
      "Replace plan",
      () => send("brief", data),
    );
  };
}

function campaignTitle(action) {
  return `<div class="row section-title">
    <div><h2>${escapeHTML(state.brief.title)}</h2><small>${eventTime(state.brief.date)}</small></div>
    <button id="revise" class="link">${action}</button>
  </div>`;
}

function plan() {
  $("view").innerHTML = `
    <div class="split mix">
      <section class="pad">
        ${campaignTitle("Edit brief")}
        <div class="columns" aria-hidden="true">
          <span>Channel and audience</span><span>Cost / reg.</span><span>Budget</span><span>Est. reg.</span>
        </div>
        <div id="mix">
        ${state.rows
          .map(
            (r, i) => `<article class="columns">
          <div class="channel"><label><input type="checkbox" ${r.selected ? "checked" : ""}>${r.name}</label>
            <small>${escapeHTML(r.audience)}</small><small>${escapeHTML(r.reason)}</small></div>
          <span class="rate">${usd(r.cost)}</span>
          <span class="money">$<input type="number" aria-label="${r.name} budget" min="0" max="10000000" value="${r.amount}"></span>
          <b class="estimate" id="est${i}"></b>
        </article>`,
          )
          .join("")}
        </div>
      </section>
      <aside class="pad totals">
        <h2>Plan forecast</h2>
        <small>Estimated registrations / goal</small>
        <strong id="forecast"></strong>
        <progress id="meter" aria-label="Registration goal"></progress>
        <p id="gap" aria-live="polite"></p>
        <div class="line"><span>Budget</span><b>${usd(state.brief.budget)}</b></div>
        <div class="line"><span>Allocated</span><b id="spent"></b></div>
        <div class="line"><span>Remaining</span><b id="remaining"></b></div>
        <div class="line"><span>Cost per registration</span><b id="average"></b></div>
        <p id="budgetError" role="alert"></p>
        <small>Estimates use sample rates. We divide each budget by its rate and round down.</small>
      </aside>
    </div>
    <footer>
      <button id="allocate">Save mix</button>
      <button class="primary" id="approve">Approve plan ${forward}</button>
    </footer>`;
  $("mix").oninput = forecast;
  $("revise").onclick = () => render("brief");
  $("allocate").onclick = () => send("allocate", { rows: readMix() });
  $("approve").onclick = () => send("plan", { rows: readMix() });
  forecast();
}

function readMix() {
  return [...document.querySelectorAll("#mix article")].map((el) => ({
    selected: el.querySelector("[type=checkbox]").checked,
    amount: Number(el.querySelector("[type=number]").value),
  }));
}

function forecast() {
  let total = 0,
    spend = 0,
    valid = true;
  const { goal, budget } = state.brief;
  const rows = readMix();
  rows.forEach(({ selected, amount }, i) => {
    const ok = Number.isInteger(amount) && amount >= 0 && amount <= 10000000;
    if (!ok || (selected && !amount)) valid = false;
    const n = selected && ok ? Math.floor(amount / state.rows[i].cost) : 0;
    $("est" + i).textContent = selected ? n : "—";
    total += n;
    if (selected && ok) spend += amount;
  });
  $("forecast").textContent = total + " / " + goal;
  $("gap").textContent =
    total === goal
      ? "On target"
      : total < goal
        ? goal - total + " below goal"
        : total - goal + " above goal";
  $("meter").value = Math.min(1, total / goal);
  $("spent").textContent = usd(spend);
  $("remaining").textContent =
    spend > budget ? "−" + usd(spend - budget) : usd(budget - spend);
  $("average").textContent = total ? cents(spend / total) : "—";
  $("budgetError").textContent = !valid
    ? "Enter a whole dollar amount for each selected channel."
    : !spend
      ? "Choose at least one channel."
      : spend > budget
        ? "Reduce spending by " + usd(spend - budget) + " to approve the plan."
        : "";
  $("approve").disabled = !valid || !spend || spend > budget;
}

function discardChanges(callback) {
  if (!dirty) return callback();
  modal(
    "Discard unsaved changes?",
    "<p>Your last saved draft will be kept.</p>",
    "Discard changes",
    callback,
  );
}

function assetPreview(asset) {
  const title = escapeHTML(asset.headline);
  const body = escapeHTML(asset.body);
  const form = asset.name === "Registration form";
  const email = asset.name === "Email";
  const search = asset.name === "Google Search";
  const sender = email
    ? "Connected University &lt;admissions@example.edu&gt;"
    : search
      ? "Sponsored · example.edu/admissions"
      : "Connected University";
  return `<div class="preview ${search ? "search" : ""}">
    <small>${sender}</small>
    <b>${title}</b>
    <div>${body}</div>
    ${
      form
        ? `<div class="registration">
      <input aria-label="Full name" disabled placeholder="Full name">
      <input aria-label="Email address" disabled placeholder="Email address">
    </div>${asset.consent ? '<label><input disabled type="checkbox">I agree to receive emails from Connected University.</label>' : ""}`
        : ""
    }
  </div>`;
}

function draft() {
  const assets = state.assets,
    a = assets[index];
  const count = assets.filter((asset) => asset.approved).length;
  const form = a.name === "Registration form";
  $("view").innerHTML = `
    <div class="split review">
      <section class="pad">
        <div class="row section-title">
          <h2>${a.name}</h2>
          <button id="regenerate" class="link">Regenerate</button>
        </div>
        <label class="editable"><span class="row">${a.name === "Email" ? "Subject" : "Headline"}<small id="hc"></small></span><input id="headline" maxlength="4000" value="${escapeHTML(a.headline)}"></label>
        <label class="editable"><span class="row">${a.name === "Email" ? "Message" : "Description"}<small id="bc"></small></span><textarea rows="3" maxlength="4000" id="body">${escapeHTML(a.body)}</textarea></label>
        ${form ? `<label class="editable"><input type="checkbox" id="consent" ${a.consent ? "checked" : ""}>Include email consent field</label>` : ""}
        <h3>Preview</h3>
        <div id="preview"></div>
        <div class="row editor-actions">
          <p id="issues" role="status"></p>
          <div class="actions"><button id="save">Save &amp; check</button>
          <button class="primary" id="accept">${a.approved ? "Approved" : "Approve asset"}</button></div>
        </div>
      </section>
      <aside class="pad assets">
        <h2>Assets</h2>
        <small id="count">${count} of ${assets.length} approved</small>
        <div id="assets">
          ${assets
            .map(
              (
                x,
                i,
              ) => `<button class="pick" aria-current="${i === index}" data-index="${i}">
            ${x.name}
            ${x.approved ? '<span class="approved" aria-label="Approved">' + tick + "</span>" : x.errors.length ? '<small class="error">Check</small>' : "<small>Draft</small>"}
          </button>`,
            )
            .join("")}
        </div>
        <small>Editing or regenerating a draft resets its approval.</small>
      </aside>
    </div>
    <footer>
      <button id="revise">Revise brief</button>
      <button class="primary" id="launch">Review launch ${forward}</button>
    </footer>`;
  $("revise").onclick = () => discardChanges(() => render("brief"));
  $("save").onclick = () => send("edit", { index, ...values() });
  $("regenerate").onclick = () =>
    discardChanges(() => send("regenerate", { index }));
  $("accept").onclick = () => send("approve", { index });
  $("launch").onclick = launch;
  for (const button of document.querySelectorAll(".pick")) {
    button.onclick = () =>
      discardChanges(() => {
        index = Number(button.dataset.index);
        render();
        if (window.innerWidth <= 800) window.scrollTo(0, 0);
      });
  }
  function values() {
    return {
      headline: $("headline").value,
      body: $("body").value,
      consent: !!$("consent")?.checked,
    };
  }
  function preview() {
    const valuesNow = values();
    dirty = Object.keys(valuesNow).some((k) => valuesNow[k] !== a[k]);
    for (const [i, key] of ["headline", "body"].entries()) {
      const counter = i === 0 ? $("hc") : $("bc");
      const n = [...valuesNow[key]].length;
      counter.textContent = n + " / " + a.limits[i];
      counter.classList.toggle("error", n > a.limits[i]);
    }
    $("preview").innerHTML = assetPreview({ ...a, ...valuesNow });
    $("issues").textContent = dirty
      ? "Save to check your edits."
      : a.errors.join(" ") || "Checks passed";
    $("issues").className = !dirty && a.errors.length ? "error" : "";
    $("save").disabled = !dirty;
    $("accept").disabled = dirty || a.approved || a.errors.length > 0;
    $("launch").disabled = dirty || count !== assets.length;
  }
  document.querySelector(".review section").oninput = preview;
  preview();
}

function launch() {
  const chosen = state.rows.filter((r) => r.selected);
  const total = chosen.reduce((sum, row) => sum + row.amount, 0);
  modal(
    "Confirm simulated launch",
    `
    <p><b>${escapeHTML(state.brief.title)}</b><br>${eventTime(state.brief.date)}</p>
    ${chosen.map((row) => `<div class="line"><span>${row.name}</span>${usd(row.amount)}</div>`).join("")}
    <div class="line total"><b>Total budget</b><b>${usd(total)}</b></div>
    <p>The landing page and registration form are ready. This simulation won't spend money or contact students.</p>`,
    "Simulate launch",
    () => send("launch", { confirm: true }),
  );
}

function live() {
  $("view").innerHTML = `
    <section class="pad">
      ${campaignTitle("New campaign")}
      <p class="result">Simulated launch complete. No money was spent or messages sent.</p>
      ${state.assets
        .map((a) => {
          const row = state.rows.find((r) => r.name === a.name);
          return `<details><summary>${a.name}<small>${row ? usd(row.amount) : a.consent ? "Email consent included" : "Published"}</small></summary>
          ${assetPreview(a)}</details>`;
        })
        .join("")}
    </section>`;
  $("revise").onclick = () => render("brief");
}

start().catch(report);
