const $ = (id) => document.getElementById(id);
const escapeHTML = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const usd = (n) => "$" + n.toLocaleString("en-US");
let state,
  index = 0,
  dirty = false;
async function request(url, data) {
  const r = await fetch(
    url,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
async function start() {
  let { role } = await request("/identity");
  if (!role) role = (await request("/demo/marketing", {})).role;
  $("role").value = role;
  if (role === "advisor") {
    $("app").innerHTML =
      "<h1>Admissions advisor</h1><section>Campaign planning is limited to Marketing. Switch demo accounts to explore the planner.</section>";
    return;
  }
  state = await request("/api");
  render();
}
$("role").onchange = async () => {
  await request("/demo/" + $("role").value, {});
  location.reload();
};
async function send(action, data = {}) {
  try {
    state = await request("/api", {
      action,
      revision: state.revision,
      ...data,
    });
    dirty = false;
    if (action === "approve") {
      const next = state.assets.findIndex((a) => !a.approved);
      if (next >= 0) index = next;
    }
    if (action === "plan" || action === "brief") index = 0;
    render();
    if (["plan", "brief", "launch"].includes(action)) window.scrollTo(0, 0);
  } catch (e) {
    alert(e.message);
  }
}
function render(stage = state.stage) {
  const steps = ["brief", "plan", "draft", "live"];
  $("app").innerHTML =
    '<div class="steps">' +
    ["Event brief", "Channel mix", "Asset review", "Launch"]
      .map(
        (s, i) =>
          '<div class="' +
          (i <= steps.indexOf(stage) ? "on" : "") +
          '">0' +
          (i + 1) +
          " · " +
          s +
          "</div>",
      )
      .join("") +
    '</div><div id="view"></div>' +
    "<details><summary>Activity log (" +
    state.log.length +
    ")</summary>" +
    state.log
      .slice()
      .reverse()
      .map(
        (l) =>
          "<hr>" +
          escapeHTML(l.action) +
          "<small>" +
          l.user +
          " · " +
          new Date(l.time).toLocaleString() +
          "</small>",
      )
      .join("") +
    "</details>";
  ({ brief, plan, draft, live })[stage]();
}
function brief() {
  const sample = {
    event: "Webinar",
    program: "Online MBA",
    title: "Inside the Online MBA",
    date: new Date().getFullYear() + 1 + "-01-14T18:00",
    audience: "Working professionals considering graduate study",
    goal: 180,
    budget: 4000,
  };
  const labels = [
    "Event type",
    "Program",
    "Event title",
    "Date and time (Eastern)",
    "Audience",
    "Registration goal",
    "Paid budget ($)",
  ];
  $("view").innerHTML =
    `<h1>Plan a campaign</h1><div class="grid"><section><form class="fields">
  ${Object.keys(sample)
    .map(
      (k, i) =>
        `<label class="${k === "audience" ? "wide" : ""}">${labels[i]}<input required maxlength="120" name="${k}" type="${i > 4 ? "number" : i === 3 ? "datetime-local" : "text"}" min="1" value="${escapeHTML((state.brief || sample)[k])}"></label>`,
    )
    .join("")}
  <div class="row wide"><small>Fictional data only</small><button class="primary">Recommend channels →</button></div></form></section>
  <aside><small>CONNECTED UNIVERSITY</small><strong>Admissions outreach</strong>
  <svg viewBox="0 0 300 105" fill="none" stroke="#c4ed99" stroke-width="2"><path d="M5 100H295M20 98V51H87V98M213 98V51H280V98M78 50L150 12L222 50ZM85 56H215M85 94H215M150 12V1H172V8H150"/>${[34, 49, 64, 98, 117, 136, 161, 180, 199, 231, 246, 261].map((x) => `<path d="M${x} 61v29"/>`).join("")}</svg>
  <p>Try the sample webinar or enter your own event. Review five channel estimates before approving any copy.</p>
  <small>No messages are sent. All launches are simulated.</small>
  ${state.brief ? '<button onclick="render()">Back to current campaign</button>' : ""}</aside></div>`;
  document.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    data.goal = +data.goal;
    data.budget = +data.budget;
    if (
      !state.brief ||
      confirm(
        "Replace the current campaign and its approvals? Activity history will remain.",
      )
    )
      send("brief", data);
  };
}
function plan() {
  $("view").innerHTML =
    `<div class="row"><h1>Choose your channels</h1><button onclick="render('brief')">Edit brief</button></div>
  <div class="grid"><div id="mix">${state.rows
    .map(
      (r, i) => `<article>
  <div class="row"><label><input type="checkbox" ${r.selected ? "checked" : ""}>${r.name}</label><b id="est${i}"></b></div>
  <small>${escapeHTML(r.audience)}</small><div class="row"><div>${r.reason}<small>${usd(r.cost)} per registration</small></div>
  <label>$ <input type="number" aria-label="${r.name} budget" min="0" value="${r.amount}"></label></div></article>`,
    )
    .join("")}</div>
  <aside><small>${escapeHTML(state.brief.title)}</small><strong id="forecast"></strong><div id="gap"></div><progress id="meter"></progress>
  <p id="spent"></p><small>Estimates round down per channel. Costs are illustrative. Email includes delivery costs.</small>
  <button onclick="send('allocate',{rows:readMix()})">Save mix</button>
  <button id="approve" onclick="send('plan',{rows:readMix()})">Approve plan →</button></aside></div>`;
  $("mix").oninput = forecast;
  forecast();
}
function readMix() {
  return [...document.querySelectorAll("article")].map((el) => ({
    selected: el.querySelector("input").checked,
    amount: +el.querySelector("[type=number]").value,
  }));
}
function forecast() {
  let total = 0,
    spend = 0,
    valid = true;
  const { goal, budget } = state.brief;
  readMix().forEach(({ selected, amount }, i) => {
    if (!Number.isInteger(amount) || amount < 0 || (selected && !amount))
      valid = false;
    const n = selected ? Math.floor(amount / state.rows[i].cost) : 0;
    $("est" + i).textContent = n + " est.";
    total += n;
    if (selected) spend += amount;
  });
  $("forecast").textContent = total + " / " + goal;
  $("gap").textContent =
    total < goal
      ? goal - total + " registrations short"
      : total - goal + " above goal";
  $("meter").value = total / goal;
  $("spent").textContent =
    usd(spend) +
    " of " +
    usd(budget) +
    (spend > budget
      ? " · Over budget"
      : !valid
        ? " · Check budgets"
        : " allocated");
  $("approve").disabled = !valid || !spend || spend > budget;
}
function choose(i) {
  if (!dirty || confirm("Discard unsaved edits?")) {
    dirty = false;
    index = i;
    render();
  }
}
function draft() {
  const assets = state.assets,
    a = assets[index],
    count = assets.filter((x) => x.approved).length;
  const form = a.name === "Registration form";
  $("view").innerHTML =
    `<div class="row"><h1>Review drafts</h1><button onclick="render('brief')">Revise brief</button></div>
  <div class="grid"><section><h2>${a.name}</h2>
  <label>Headline<input id="headline" value="${escapeHTML(a.headline)}"></label><small id="hc"></small>
  <label>Description<textarea rows="4" id="body">${escapeHTML(a.body)}</textarea></label><small id="bc"></small>
  ${form ? '<label><input type="checkbox" id="consent" ' + (a.consent ? "checked" : "") + ">Include email consent field</label>" : ""}
  <div class="preview" id="preview"></div>
  <p id="issues" role="status"></p>
  <div class="row"><button onclick="if(!dirty||confirm('Replace unsaved edits?'))send('regenerate',{index})">↻ Regenerate</button>
  <button id="save" onclick="saveEdit()">Save & check</button><button class="primary" id="accept" onclick="send('approve',{index})">${a.approved ? "Approved ✓" : "Approve asset"}</button></div></section>
  <div><h3>${count} of ${assets.length} approved</h3>
  ${assets.map((x, i) => `<button class="pick ${i === index ? "active" : ""}" onclick="choose(${i})">${x.approved ? "✓" : x.errors.length ? "⚠" : "○"} &nbsp; ${x.name}</button>`).join("")}
  <button class="primary pick" id="launch" onclick="launch()">Confirm launch →</button><small>Editing resets approval. All assets must pass review.</small></div></div>`;
  function preview() {
    const h = $("headline").value,
      b = $("body").value;
    $("hc").textContent = [...h].length + " / " + a.limits[0];
    $("bc").textContent = [...b].length + " / " + a.limits[1];
    $("preview").innerHTML =
      "<small>PREVIEW · CONNECTED UNIVERSITY</small><b>" +
      escapeHTML(h) +
      "</b><br>" +
      escapeHTML(b) +
      (form
        ? '<input disabled placeholder="Full name"><input disabled placeholder="Email address">' +
          ($("consent").checked
            ? "<br>☐ I agree to receive email from Connected University."
            : "")
        : "");
    $("issues").textContent = dirty
      ? "Save changes to run checks."
      : a.errors.join(" ") || "✓ Checks passed";
    $("issues").className = !dirty && a.errors.length ? "error" : "";
    $("save").disabled = !dirty;
    $("accept").disabled = dirty || a.approved || a.errors.length > 0;
    $("launch").disabled = dirty || count !== assets.length;
  }
  document.querySelector("section").oninput = () => {
    dirty = true;
    preview();
  };
  preview();
}
function saveEdit() {
  send("edit", {
    index,
    headline: $("headline").value,
    body: $("body").value,
    consent: !!$("consent")?.checked,
  });
}
function launch() {
  if (
    confirm(
      "Simulate launch of " +
        state.brief.title +
        " across " +
        (state.assets.length - 2) +
        " channels? No money will be spent.",
    )
  )
    send("launch", { confirm: true });
}
function live() {
  $("view").innerHTML =
    `<h1>Campaign live · Simulation</h1><section><h2>${escapeHTML(state.brief.title)}</h2>
  <p>${escapeHTML(state.brief.date.replace("T", " "))} ET · No actual spend or delivery</p>
  ${state.assets.map((a) => `<details><summary>✓ ${a.name} ${a.consent ? "· Email consent included" : ""}</summary><div class="preview">${escapeHTML(a.headline)}<br>${escapeHTML(a.body)}</div></details>`).join("")}
  <button onclick="render('brief')">Start another campaign</button></section>`;
}
start().catch((e) => ($("app").textContent = e.message));
