const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const today = dateKey(new Date());
let hair = loadHairData();
let settings = loadSettings();
let syncQueue = Promise.resolve();

const feedback = document.querySelector("#hair-feedback");
const dateInput = document.querySelector("#hair-wash-date");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsError = document.querySelector("#settings-error");

dateInput.max = today;
dateInput.value = today;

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

function loadHairData() {
  try {
    const data = HobbylogStore.loadHairData();
    if (data.schedule.length === 2 && data.schedule[0] === 3 && data.schedule[1] === 5) {
      data.schedule = [3, 6];
    }
    if (!data.washes[today]) data.washes[today] = { washed: true };
    return data;
  } catch (error) {
    return { washes: { [today]: { washed: true } }, schedule: [3, 6] };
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

function persistHair(message) {
  try {
    HobbylogStore.saveHairData(hair);
  } catch (error) {
    setFeedback(`Could not save hair data: ${error.message}`, true);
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
  }).catch((error) => setFeedback(`Gist sync failed: ${error.message}`, true));
}

function nextScheduledDate() {
  const now = parseDate(today);
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(now);
    candidate.setDate(candidate.getDate() + offset);
    if (hair.schedule.includes(candidate.getDay())) {
      if (offset === 0 && hair.washes[dateKey(candidate)]?.washed) continue;
      return candidate;
    }
  }
  return now;
}

function countMonthWashes() {
  const month = today.slice(0, 7);
  return Object.keys(hair.washes).filter((key) => key.startsWith(month)).length;
}

function renderScheduleOptions() {
  const options = document.querySelector("#hair-day-options");
  options.replaceChildren();
  for (let day = 0; day < 7; day += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "hair-day-button";
    button.textContent = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day];
    const selected = hair.schedule.includes(day);
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.addEventListener("click", () => {
      const schedule = [...hair.schedule];
      if (schedule.includes(day)) {
        if (schedule.length === 1) {
          setFeedback("Keep at least one wash day, then select a replacement.", true);
          return;
        }
        hair.schedule = schedule.filter((item) => item !== day);
      } else {
        if (schedule.length >= 2) {
          setFeedback("This routine needs exactly two wash days. Turn off one day first.", true);
          return;
        }
        hair.schedule = [...schedule, day].sort((a, b) => a - b);
      }
      persistHair("Hair wash schedule updated.");
    });
    options.append(button);
  }
}

function getWeekStart(date) {
  const result = new Date(date);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function render() {
  renderScheduleOptions();
  const next = nextScheduledDate();
  document.querySelector("#next-wash").textContent =
    dateKey(next) === today ? "Today" : next.toLocaleDateString(undefined, { weekday: "long" });

  document.querySelector("#month-washes").textContent = String(countMonthWashes());

  let streak = 0;
  for (let weekOffset = 0; weekOffset < 12; weekOffset += 1) {
    const weekStart = getWeekStart(parseDate(today));
    weekStart.setDate(weekStart.getDate() - weekOffset * 7);
    const completed = hair.schedule.filter((day) => {
      const candidate = new Date(weekStart);
      candidate.setDate(candidate.getDate() + ((day + 6) % 7));
      return candidate <= parseDate(today) && hair.washes[dateKey(candidate)]?.washed;
    }).length;
    if (completed >= hair.schedule.length) streak += 1;
    else if (weekOffset > 0) break;
  }
  document.querySelector("#hair-streak").textContent = String(streak);

  const weekStart = getWeekStart(parseDate(today));
  const week = document.querySelector("#hair-week");
  week.replaceChildren();
  let completedThisWeek = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const day = new Date(weekStart);
    day.setDate(day.getDate() + offset);
    const key = dateKey(day);
    const scheduled = hair.schedule.includes(day.getDay());
    const washed = hair.washes[key]?.washed === true;
    if (scheduled && washed) completedThisWeek += 1;
    if (!scheduled && !washed) continue;
    const row = document.createElement("div");
    row.className = `hair-week-row${scheduled ? " is-scheduled" : ""}${washed ? " is-washed" : ""}`;
    const label = document.createElement("span");
    label.textContent = day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const status = document.createElement("span");
    status.textContent = washed ? "Washed" : scheduled ? "Scheduled" : "";
    row.append(label, status);
    week.append(row);
  }
  document.querySelector("#hair-week-count").textContent = `${completedThisWeek}/${hair.schedule.length}`;
}

document.querySelector("#mark-hair-wash").addEventListener("click", () => {
  if (!dateInput.value || dateInput.value > today) {
    setFeedback("Choose today or an earlier date.", true);
    return;
  }
  hair.washes[dateInput.value] = { washed: true };
  persistHair("Hair wash marked.");
});

document.querySelector("#clear-hair-wash").addEventListener("click", () => {
  if (!dateInput.value || !hair.washes[dateInput.value]) {
    setFeedback("No wash is marked for this date.");
    return;
  }
  const washes = { ...hair.washes };
  delete washes[dateInput.value];
  hair = { ...hair, washes };
  persistHair("Hair wash removed.");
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
  const connectButton = document.querySelector("#connect-gist");
  connectButton.disabled = true;
  settingsError.textContent = "";
  try {
    const result = await HobbylogStore.connectToGist(token, gistId);
    HobbylogStore.saveSettings({ token, gistId: result.gistId });
    HobbylogStore.saveWorkouts(result.workouts);
    HobbylogStore.saveMusicSessions(result.music);
    HobbylogStore.saveBusinessLogs(result.business);
    HobbylogStore.saveSleepLogs(result.sleep);
    HobbylogStore.saveNutritionData(result.nutrition);
    HobbylogStore.saveHairData(result.hair);
    HobbylogStore.saveTrainingData(result.training);
    settings = { token, gistId: result.gistId };
    hair = result.hair;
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
    setFeedback("Disconnected. Your hair logs remain saved on this device.");
    settingsDialog.close();
  } catch (error) {
    settingsError.textContent = `Could not disconnect: ${error.message}`;
  }
});

try {
  HobbylogStore.saveHairData(hair);
} catch (error) {
  setFeedback(`Could not save today’s wash: ${error.message}`, true);
}
setSyncStatus(settings.token && settings.gistId ? "Connected to your GitHub Gist." : "Hair logs are saved on this device.");
render();
