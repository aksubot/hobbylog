const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const now = new Date();
const today = dateKey(now);
const monthStart = `${today.slice(0, 7)}-01`;
const weekStartDate = new Date(now);
weekStartDate.setDate(weekStartDate.getDate() - 6);
const weekStart = dateKey(weekStartDate);

document.querySelector("#overview-date").textContent =
  now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function inRange(date, start) {
  return date >= start && date <= today;
}

function renderSummary(selector, getSummary) {
  const element = document.querySelector(selector);
  try {
    element.textContent = getSummary();
  } catch (error) {
    element.textContent = "Unavailable";
    element.parentElement.title = error.message;
  }
}

renderSummary("#overview-music", () => {
  const sessions = HobbylogStore.loadMusicSessions().filter((session) => inRange(session.date, weekStart));
  const minutes = sessions.reduce((total, session) => total + session.minutes, 0);
  return `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} · ${minutes} min`;
});

renderSummary("#overview-business", () => {
  const logs = HobbylogStore.loadBusinessLogs().filter((entry) => inRange(entry.date, monthStart));
  const minutes = logs.reduce((total, entry) => total + (entry.minutes || 0), 0);
  return `${logs.length} ${logs.length === 1 ? "session" : "sessions"} · ${minutes} min`;
});

renderSummary("#overview-sleep", () => {
  const logs = HobbylogStore.loadSleepLogs();
  const count = Object.keys(logs).filter((date) => inRange(date, monthStart)).length;
  return `${count} ${count === 1 ? "night" : "nights"}`;
});

renderSummary("#overview-nutrition", () => {
  const nutrition = HobbylogStore.loadNutritionData();
  const goals = nutrition.goals || {};
  const count = Object.entries(goals).filter(([date, goal]) =>
    inRange(date, monthStart) && goal.junkFood === true && goal.sugar === true
  ).length;
  return `${count} ${count === 1 ? "day" : "days"}`;
});

renderSummary("#overview-hair", () => {
  const hair = HobbylogStore.loadHairData();
  const days = hair.schedule.map((day) => DAY_NAMES[day]).join(" & ");
  const count = Object.keys(hair.washes).filter((date) => inRange(date, monthStart)).length;
  document.querySelector("#overview-hair-days").textContent = days ? `Wash days · ${days}` : "No wash days set";
  return `${count} ${count === 1 ? "wash" : "washes"} this month`;
});

function getSessionEffort(session) {
  const ratings = session.exercises
    .map((exercise) => exercise.rpe)
    .filter((rpe) => Number.isInteger(rpe) && rpe >= 1 && rpe <= 10);
  if (Number.isInteger(session.runRpe) && session.runRpe >= 1 && session.runRpe <= 10) {
    ratings.push(session.runRpe);
  }
  if (!ratings.length) return null;
  return ratings.reduce((total, rpe) => total + rpe, 0) / ratings.length;
}

function renderTrainingIntensity() {
  const summary = document.querySelector("#training-intensity-summary");
  const container = document.querySelector("#training-intensity-chart");
  const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 11 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { date, key, total: 0, count: 0 };
  });
  const monthByKey = new Map(months.map((month) => [month.key, month]));

  try {
    for (const session of HobbylogStore.loadTrainingData().sessions) {
      const month = monthByKey.get(session.date.slice(0, 7));
      const effort = getSessionEffort(session);
      if (!month || effort === null) continue;
      month.total += effort;
      month.count += 1;
    }
  } catch (error) {
    summary.textContent = "Unavailable";
    summary.title = error.message;
    container.textContent = "Training intensity history could not be loaded.";
    return;
  }

  const latest = [...months].reverse().find((month) => month.count > 0);
  summary.textContent = latest
    ? `${(latest.total / latest.count).toFixed(1)} / 10 · ${latest.count} ${latest.count === 1 ? "session" : "sessions"}`
    : "No RPE logs yet";
  container.replaceChildren();

  if (!latest) {
    const empty = document.createElement("p");
    empty.className = "chart-empty";
    empty.textContent = "Log workout or run effort on the Volleyball page to build your 12-month trend.";
    container.append(empty);
    return;
  }

  const svgNamespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.setAttribute("viewBox", "0 0 440 250");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Monthly average training effort, on a scale from RPE 1 to 10, for the past 12 months");

  const plot = { left: 40, right: 430, top: 24, bottom: 194 };
  const yFor = (value) => plot.bottom - (value / 10) * (plot.bottom - plot.top);
  const xFor = (index) => plot.left + (index / (months.length - 1)) * (plot.right - plot.left);

  for (let value = 0; value <= 10; value += 2) {
    const y = yFor(value);
    const gridLine = document.createElementNS(svgNamespace, "line");
    gridLine.setAttribute("x1", String(plot.left));
    gridLine.setAttribute("x2", String(plot.right));
    gridLine.setAttribute("y1", String(y));
    gridLine.setAttribute("y2", String(y));
    gridLine.setAttribute("class", "intensity-chart-gridline");
    svg.append(gridLine);

    const label = document.createElementNS(svgNamespace, "text");
    label.setAttribute("x", String(plot.left - 8));
    label.setAttribute("y", String(y + 3));
    label.setAttribute("text-anchor", "end");
    label.setAttribute("class", "intensity-chart-axis-label");
    label.textContent = String(value);
    svg.append(label);
  }

  for (let index = 0; index < months.length - 1; index += 1) {
    if (!months[index].count || !months[index + 1].count) continue;
    const segment = document.createElementNS(svgNamespace, "line");
    segment.setAttribute("x1", String(xFor(index)));
    segment.setAttribute("y1", String(yFor(months[index].total / months[index].count)));
    segment.setAttribute("x2", String(xFor(index + 1)));
    segment.setAttribute("y2", String(yFor(months[index + 1].total / months[index + 1].count)));
    segment.setAttribute("class", "intensity-chart-line");
    svg.append(segment);
  }

  for (const [index, month] of months.entries()) {
    const x = xFor(index);
    if (month.count) {
      const average = month.total / month.count;
      const point = document.createElementNS(svgNamespace, "circle");
      point.setAttribute("cx", String(x));
      point.setAttribute("cy", String(yFor(average)));
      point.setAttribute("r", "4");
      point.setAttribute("class", "intensity-chart-point");
      point.setAttribute("tabindex", "0");
      const title = document.createElementNS(svgNamespace, "title");
      title.textContent = `${month.date.toLocaleDateString(undefined, { month: "long", year: "numeric" })}: ${average.toFixed(1)} average RPE from ${month.count} ${month.count === 1 ? "session" : "sessions"}`;
      point.setAttribute("aria-label", title.textContent);
      point.append(title);
      svg.append(point);
    }

    const monthLabel = document.createElementNS(svgNamespace, "text");
    monthLabel.setAttribute("x", String(x));
    monthLabel.setAttribute("y", "216");
    monthLabel.setAttribute("text-anchor", "middle");
    monthLabel.setAttribute("class", "intensity-chart-month");
    monthLabel.textContent = month.date.toLocaleDateString(undefined, { month: "short" });
    svg.append(monthLabel);
  }

  container.append(svg);
  const range = document.createElement("p");
  range.className = "overview-intensity-range";
  range.textContent = `${months[0].date.toLocaleDateString(undefined, { month: "long", year: "numeric" })} – ${months[months.length - 1].date.toLocaleDateString(undefined, { month: "long", year: "numeric" })}`;
  container.append(range);
}

renderTrainingIntensity();
