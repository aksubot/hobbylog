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

renderSummary("#overview-movement", () => {
  const workouts = HobbylogStore.loadWorkouts();
  const count = Object.keys(workouts).filter((date) => inRange(date, monthStart)).length;
  return `${count} ${count === 1 ? "workout" : "workouts"}`;
});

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
