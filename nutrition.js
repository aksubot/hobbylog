const today = dateKey(new Date());
let selectedDate = today;
let nutrition = loadNutritionData();
let settings = loadSettings();
let syncQueue = Promise.resolve();

const dateInput = document.querySelector("#log-date");
const feedback = document.querySelector("#nutrition-feedback");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsError = document.querySelector("#settings-error");
const connectButton = document.querySelector("#connect-gist");

dateInput.max = today;
dateInput.value = selectedDate;

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function loadNutritionData() {
  try {
    const data = HobbylogStore.loadNutritionData();
    return { meals: data.meals || [], water: data.water || {}, goals: data.goals || {} };
  } catch (error) {
    return { meals: [], water: {}, goals: {} };
  }
}

function loadSettings() {
  try {
    return HobbylogStore.loadSettings();
  } catch {
    return { token: "", gistId: "" };
  }
}

function setFeedback(message, isError = false) {
  feedback.textContent = message;
  feedback.classList.toggle("is-error", isError);
}

function setSyncStatus(message) {
  const button = document.querySelector("#open-settings");
  const label = document.querySelector("#connection-label");
  label.textContent = settings.token && settings.gistId ? "Gist connected" : "Connect a Gist";
  button.classList.toggle("is-connected", Boolean(settings.token && settings.gistId));
  button.setAttribute("aria-label", label.textContent);
  button.title = message;
}

function persistGoals(message) {
  try {
    HobbylogStore.saveNutritionData(nutrition);
  } catch (error) {
    setFeedback(`Could not save this check-in: ${error.message}`, true);
    return;
  }
  render();
  if (!settings.token || !settings.gistId) {
    setFeedback(`${message} Saved on this device.`);
    return;
  }
  setFeedback(`${message} Saved here · syncing to your Gist…`);
  syncQueue = syncQueue.then(async () => {
    await HobbylogStore.syncToGist(settings.token, settings.gistId);
    setFeedback(`${message} Saved and synced to your Gist.`);
  }).catch((error) => {
    setFeedback(`Gist sync failed: ${error.message}`, true);
  });
}

function countStreak(goalName) {
  const cursor = parseDate(today);
  if (nutrition.goals[dateKey(cursor)]?.[goalName] !== true) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (nutrition.goals[dateKey(cursor)]?.[goalName] === true) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function render() {
  const date = parseDate(selectedDate);
  document.querySelector("#selected-date-label").textContent =
    date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  const entry = nutrition.goals[selectedDate] || {};
  for (const [goalName, selector] of [
    ["junkFood", "#toggle-junk-food"],
    ["sugar", "#toggle-sugar"],
  ]) {
    const button = document.querySelector(selector);
    const active = entry[goalName] === true;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  const goalDays = Object.values(nutrition.goals).filter(
    (goal) => goal.junkFood === true && goal.sugar === true
  ).length;
  document.querySelector("#goal-days").textContent = String(goalDays);
  document.querySelector("#junk-streak").textContent = String(countStreak("junkFood"));
  document.querySelector("#sugar-streak").textContent = String(countStreak("sugar"));

  const week = document.querySelector("#goal-week");
  week.replaceChildren();
  let weekGoals = 0;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = parseDate(today);
    day.setDate(day.getDate() - offset);
    const key = dateKey(day);
    const dayEntry = nutrition.goals[key] || {};
    if (dayEntry.junkFood === true && dayEntry.sugar === true) weekGoals += 1;
    const row = document.createElement("div");
    row.className = "goal-week-row";
    const label = document.createElement("span");
    label.textContent = day.toLocaleDateString(undefined, { weekday: "short" });
    const junk = document.createElement("span");
    junk.className = `goal-pill${dayEntry.junkFood === true ? " is-done" : ""}`;
    junk.textContent = dayEntry.junkFood === true ? "Junk-free" : "Junk";
    const sugar = document.createElement("span");
    sugar.className = `goal-pill${dayEntry.sugar === true ? " is-done" : ""}`;
    sugar.textContent = dayEntry.sugar === true ? "Sugar-free" : "Sugar";
    row.append(label, junk, sugar);
    week.append(row);
  }
  document.querySelector("#goal-week-count").textContent = `${weekGoals}/7`;
}

function toggleGoal(goalName, label) {
  const goals = { ...(nutrition.goals[selectedDate] || {}) };
  goals[goalName] = goals[goalName] !== true;
  nutrition = {
    ...nutrition,
    goals: { ...nutrition.goals, [selectedDate]: goals },
  };
  persistGoals(`${label} ${goals[goalName] ? "checked off" : "unchecked"}.`);
}

document.querySelector("#toggle-junk-food").addEventListener("click", () => toggleGoal("junkFood", "Avoided junk food"));
document.querySelector("#toggle-sugar").addEventListener("click", () => toggleGoal("sugar", "Avoided added sugar"));

dateInput.addEventListener("change", () => {
  if (!dateInput.value || dateInput.value > today) {
    dateInput.value = selectedDate;
    setFeedback("Choose today or an earlier date.", true);
    return;
  }
  selectedDate = dateInput.value;
  setFeedback("");
  render();
});

function showSettings() {
  document.querySelector("#github-token").value = settings.token;
  document.querySelector("#gist-id").value = settings.gistId;
  settingsError.textContent = "";
  settingsDialog.showModal();
}

document.querySelector("#open-settings").addEventListener("click", showSettings);
document.querySelector("#footer-settings").addEventListener("click", showSettings);
document.querySelector("#close-settings").addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) settingsDialog.close();
});

document.querySelector("#settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = document.querySelector("#github-token").value.trim();
  const gistId = document.querySelector("#gist-id").value.trim();
  if (!token) {
    settingsError.textContent = "Enter a GitHub token with permission to access Gists.";
    return;
  }
  connectButton.disabled = true;
  settingsError.textContent = "";
  try {
    const result = await HobbylogStore.connectToGist(token, gistId);
    const nextSettings = { token, gistId: result.gistId };
    HobbylogStore.saveSettings(nextSettings);
    HobbylogStore.saveWorkouts(result.workouts);
    HobbylogStore.saveMusicSessions(result.music);
    HobbylogStore.saveBusinessLogs(result.business);
    HobbylogStore.saveSleepLogs(result.sleep);
    HobbylogStore.saveNutritionData(result.nutrition);
    HobbylogStore.saveHairData(result.hair);
    HobbylogStore.saveTrainingData(result.training);
    settings = nextSettings;
    nutrition = result.nutrition;
    setSyncStatus("Connected and synced with your GitHub Gist.");
    setFeedback("Connected and synced with your GitHub Gist.");
    render();
    settingsDialog.close();
  } catch (error) {
    settingsError.textContent = error.message;
  } finally {
    connectButton.disabled = false;
  }
});

document.querySelector("#disconnect-gist").addEventListener("click", () => {
  try {
    HobbylogStore.removeSettings();
    settings = { token: "", gistId: "" };
    setSyncStatus("Gist disconnected. Your local data is unchanged.");
    setFeedback("Disconnected. Your goal checks remain saved on this device.");
    settingsDialog.close();
  } catch (error) {
    settingsError.textContent = `Could not disconnect: ${error.message}`;
  }
});

setSyncStatus(settings.token && settings.gistId ? "Connected to your GitHub Gist." : "Goal checks are saved on this device.");
render();
