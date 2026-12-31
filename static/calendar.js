// Treat dates as calendar values. The brief always uses Eastern wall time.
const dateString = (d) =>
  [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});
const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full" });

export function eventTime(iso) {
  const date = new Date(iso + "Z");
  if (!Number.isFinite(date.getTime())) return "Choose a date and time";
  return (
    date.toLocaleString("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) + " ET"
  );
}

export function calendar(container, field) {
  const selected = () =>
    field.value ? new Date(field.value + "T12:00") : new Date();
  let month = selected();
  month.setDate(1);
  container.innerHTML = `
    <div class="row">
      <h2 aria-live="polite"></h2>
      <div class="arrows">
        <button class="plain" type="button" aria-label="Previous month"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
        <button class="plain" type="button" aria-label="Next month"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
      </div>
    </div>
    <div class="week">${["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => "<span>" + day + "</span>").join("")}</div>
    <div class="days"></div>`;
  const days = container.querySelector(".days");
  const [previous, next] = container.querySelectorAll("button");
  const today = dateString(new Date());
  function draw() {
    container.querySelector("h2").textContent = monthYear.format(month);
    previous.disabled = month.getFullYear() === 1 && month.getMonth() === 0;
    next.disabled = month.getFullYear() === 9999 && month.getMonth() === 11;
    days.replaceChildren();
    const cursor = new Date(month);
    cursor.setDate(1 - month.getDay());
    for (let i = 0; i < 42; i++, cursor.setDate(cursor.getDate() + 1)) {
      const value = dateString(cursor);
      const day = document.createElement("button");
      day.type = "button";
      day.textContent = cursor.getDate();
      day.setAttribute("aria-label", fullDate.format(cursor));
      day.setAttribute("aria-pressed", value === field.value);
      day.disabled = cursor.getFullYear() < 1 || cursor.getFullYear() > 9999;
      if (cursor.getMonth() !== month.getMonth()) day.className = "outside";
      if (value === today) day.setAttribute("aria-current", "date");
      day.onclick = () => {
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        days
          .querySelector('[aria-pressed="true"]')
          ?.focus({ preventScroll: true });
      };
      days.append(day);
    }
  }
  previous.onclick = () => {
    month.setMonth(month.getMonth() - 1);
    draw();
  };
  next.onclick = () => {
    month.setMonth(month.getMonth() + 1);
    draw();
  };
  field.addEventListener("input", () => {
    month = selected();
    month.setDate(1);
    draw();
  });
  draw();
}
