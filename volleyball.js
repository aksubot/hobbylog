const TrainingPlan = window.VolleyballTrainingPlan;
const trainingFeedback = document.querySelector("#training-feedback");
const metricsFeedback = document.querySelector("#metrics-feedback");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsError = document.querySelector("#settings-error");
const connectButton = document.querySelector("#connect-gist");
const sessionDateInput = document.querySelector("#session-date");
const metricsDateInput = document.querySelector("#metrics-date");
const sessionTypeInput = document.querySelector("#session-type");
const sorenessInput = document.querySelector("#knee-soreness");
const prepareButton = document.querySelector("#prepare-session");
const saveSessionButton = document.querySelector("#save-session");
const exerciseContainer = document.querySelector("#session-exercises");
const runFields = document.querySelector("#run-log-fields");
const settings = loadSettings();
let training = loadTrainingData();
let preparedSession = null;
let sorenessTouched = false;
let syncQueue = Promise.resolve();
let progressionReviewCycle = null;

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

let today = dateKey(new Date());
sessionDateInput.max = today;
metricsDateInput.max = today;
sessionDateInput.value = today;
metricsDateInput.value = today;

function loadTrainingData() {
  try {
    return HobbylogStore.loadTrainingData();
  } catch (error) {
    window.setTimeout(() => setFeedback(trainingFeedback, `Could not read saved volleyball training data: ${error.message}`, true), 0);
    return { settings: { practiceFrequency: 1, practiceDay: "thu", currentWeek: 1, week3Complete: false, cycleStartDate: null, appliedProgressions: 0, lastAcceptedCycle: 1, trackedCycleNumber: 1, progressionBaselines: [] }, sessions: [], metrics: [] };
  }
}

function loadSettings() {
  try {
    return HobbylogStore.loadSettings();
  } catch (error) {
    window.setTimeout(() => setFeedback(trainingFeedback, `Could not read saved Gist settings: ${error.message}`, true), 0);
    return { token: "", gistId: "" };
  }
}

function setFeedback(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function setSyncStatus(message) {
  const button = document.querySelector("#open-settings");
  const label = document.querySelector("#connection-label");
  label.textContent = settings.token && settings.gistId ? "Gist connected" : "Connect a Gist";
  button.classList.toggle("is-connected", Boolean(settings.token && settings.gistId));
  button.setAttribute("aria-label", label.textContent);
  button.title = message;
}

function persistTraining(message, feedbackElement) {
  try {
    HobbylogStore.saveTrainingData(training);
  } catch (error) {
    setFeedback(feedbackElement, `Could not save training data: ${error.message}`, true);
    return;
  }
  render();
  if (!settings.token || !settings.gistId) {
    setFeedback(feedbackElement, `${message} Saved on this device.`);
    return;
  }
  setFeedback(feedbackElement, `${message} Saved here · syncing to your Gist…`);
  syncQueue = syncQueue.then(async () => {
    await HobbylogStore.syncToGist(settings.token, settings.gistId);
    setFeedback(feedbackElement, `${message} Saved and synced to your Gist.`);
  }).catch((error) => {
    setFeedback(feedbackElement, `Gist sync failed: ${error.message}`, true);
  });
}

function getDay(id) {
  return TrainingPlan.days.find((day) => day.id === id);
}

function getCycleInfo(date = today) {
  const [year, month, day] = date.split("-").map(Number);
  const [startYear, startMonth, startDay] = (training.settings.cycleStartDate || today).split("-").map(Number);
  const elapsedDays = Math.max(0, Math.floor(
    (Date.UTC(year, month - 1, day) - Date.UTC(startYear, startMonth - 1, startDay)) / 86_400_000
  ));
  const dayInCycle = elapsedDays % 21;
  return {
    cycleNumber: Math.floor(elapsedDays / 21) + 1,
    week: Math.floor(dayInCycle / 7) + 1,
    dayInCycle,
    daysUntilNextProgression: 21 - dayInCycle,
  };
}

function initializeCycleSettings() {
  let changed = false;
  if (!training.settings.cycleStartDate) {
    training.settings.cycleStartDate = today;
    changed = true;
  }
  const templates = TrainingPlan.getBaselineTemplates();
  const templatesById = new Map(templates.map((baseline) => [baseline.id, baseline]));
  const existingIds = new Set(training.settings.progressionBaselines.map((baseline) => baseline.id));
  const refreshedBaselines = training.settings.progressionBaselines.map((baseline) => {
    const template = templatesById.get(baseline.id);
    if (!template) return baseline;
    const weightedPullUp = /\bpull[- ]?ups?\b/i.test(baseline.name) && baseline.weightKg > 0;
    const refreshed = {
      ...baseline,
      equipment: template.equipment,
      progressionRule: weightedPullUp ? "upper-weighted" : template.progressionRule,
    };
    if (refreshed.equipment !== baseline.equipment || refreshed.progressionRule !== baseline.progressionRule) {
      changed = true;
    }
    return refreshed;
  });
  const newBaselines = templates.filter((baseline) => !existingIds.has(baseline.id));
  if (newBaselines.length) changed = true;
  training.settings.progressionBaselines = [...refreshedBaselines, ...newBaselines];
  const cycle = getCycleInfo();
  if (training.settings.trackedCycleNumber !== cycle.cycleNumber) {
    training.settings.trackedCycleNumber = cycle.cycleNumber;
    changed = true;
  }
  return changed;
}

function renderCycleStatus(cycle) {
  const due = cycle.cycleNumber > training.settings.lastAcceptedCycle;
  const checkbox = document.querySelector("#progression-approved");
  if (progressionReviewCycle !== cycle.cycleNumber) {
    progressionReviewCycle = cycle.cycleNumber;
    checkbox.checked = false;
  }
  const banner = document.querySelector("#cycle-status");
  banner.classList.toggle("is-due", due);
  document.querySelector("#cycle-status-title").textContent =
    `Cycle ${cycle.cycleNumber} · Week ${cycle.week}`;
  document.querySelector("#cycle-status-countdown").textContent = due
    ? `Progression review is due now. The next 21-day checkpoint is in ${cycle.daysUntilNextProgression} ${cycle.daysUntilNextProgression === 1 ? "day" : "days"}.`
    : `Next 21-day progression checkpoint in ${cycle.daysUntilNextProgression} ${cycle.daysUntilNextProgression === 1 ? "day" : "days"}.`;
  document.querySelector("#cycle-status-badge").textContent = due ? "Review due" : "Date-tracked";

  const review = document.querySelector("#progression-review");
  review.hidden = !due;
  if (!due) return;
  document.querySelector("#progression-review-title").textContent =
    `Cycle ${cycle.cycleNumber} progression proposal`;
  const list = document.querySelector("#progression-proposal-list");
  list.replaceChildren();
  const proposals = TrainingPlan.getProgressionProposals(
    training.settings.progressionBaselines,
    0
  );
  let changesShown = 0;
  for (const { baseline, proposed } of proposals) {
    const before = formatBaselineValue(baseline);
    const after = formatBaselineValue(proposed);
    if (before === after) continue;
    const row = document.createElement("div");
    row.className = "progression-proposal";
    const name = document.createElement("span");
    name.className = "progression-proposal-name";
    name.textContent = baseline.name;
    const value = document.createElement("span");
    value.className = "progression-proposal-value";
    value.textContent = `${before} → ${after}`;
    row.append(name, value);
    list.append(row);
    changesShown += 1;
  }
  const unclassifiedCount = training.settings.progressionBaselines.filter((baseline) =>
    baseline.progressionRule === "none"
  ).length;
  const note = document.createElement("p");
  note.className = "progression-unclassified";
  note.textContent = changesShown
    ? `${unclassifiedCount} baseline exercise(s) have no matching progression rule and stay unchanged. These are proposals, not automatic prescriptions.`
    : "No rule-based changes are available in the saved baselines.";
  list.append(note);
  const applyButton = document.querySelector("#apply-progression");
  applyButton.disabled = !checkbox.checked;
}

function formatBaselineValue(baseline) {
  if (baseline.weightKg !== null) return `${baseline.weightKg} kg`;
  if (baseline.heightCm !== null) return `${baseline.heightCm} cm`;
  if (baseline.minutes !== null) return `${baseline.minutes} min`;
  if (baseline.rounds !== null) return `${baseline.rounds} rounds`;
  if (baseline.reps !== null) return `${baseline.sets ?? "—"} sets × ${baseline.reps}`;
  return "not set";
}

function clearPreparedSession() {
  preparedSession = null;
  exerciseContainer.replaceChildren();
  runFields.hidden = true;
  saveSessionButton.hidden = true;
  document.querySelector("#readiness-alert").textContent = "";
  document.querySelector("#readiness-alert").classList.remove("is-alert");
}

function renderProfile() {
  const profile = TrainingPlan.profile;
  document.querySelector("#athlete-basics").textContent =
    `${profile.age} · ${profile.sex} · ${profile.heightCm} cm · ${profile.weightKg} kg`;
  document.querySelector("#jump-benchmark").textContent = `${profile.netHeightCm} cm net · ${profile.approachReachNote}`;
  document.querySelector("#nutrition-targets").textContent =
    `${profile.nutrition.proteinMinG}–${profile.nutrition.proteinMaxG} g protein/day · ${profile.nutrition.caloriesMin.toLocaleString()}–${profile.nutrition.caloriesMax.toLocaleString()} kcal/day`;
  document.querySelector("#nutrition-targets").title =
    `${profile.nutrition.caloriesMin.toLocaleString()}–${profile.nutrition.caloriesMax.toLocaleString()} kcal/day`;
  document.querySelector("#athlete-goals").textContent = `Goals: ${profile.goals.join(" · ")}`;
}

function renderSchedule() {
  const schedule = TrainingPlan.getSchedule(
    training.settings.practiceFrequency,
    training.settings.practiceDay
  );
  const container = document.querySelector("#volleyball-schedule");
  container.replaceChildren();
  for (const session of schedule) {
    const item = document.createElement("div");
    const rest = session.items.length === 1 && session.items[0] === "rest";
    item.className = `rhythm-day${rest ? " is-rest" : ""}`;
    const weekday = document.createElement("span");
    weekday.className = "rhythm-weekday";
    weekday.textContent = session.day.slice(0, 3).toUpperCase();
    item.append(weekday);
    for (const id of session.items) {
      const day = getDay(id);
      const line = document.createElement("span");
      line.className = "volleyball-rhythm-session";
      line.textContent = `${day.emoji} ${day.title}`;
      item.append(line);
    }
    const detail = document.createElement("span");
    detail.className = "rhythm-detail";
    detail.textContent = session.detail;
    item.append(detail);
    container.append(item);
  }

  const cycle = getCycleInfo();
  renderCycleStatus(cycle);
  const week = cycle.week;
  const phaseTitle = TrainingPlan.weekNames[week - 1];
  const descriptions = [
    "Use repeatable working loads and crisp, controlled jumps. Record actual reps and keep technique consistent.",
    "Squat and RDL add 2.5 kg; primary dumbbell compounds add a set and target two more reps. Easy running progresses to 35 minutes.",
    "Peak with crisp, low-fatigue work: reduce lifting sets to two, maintain Week 2 loads, and remove optional conditioning. Keep all work comfortable and pain-free.",
  ];
  document.querySelector("#cycle-week-number").textContent = String(week).padStart(2, "0");
  document.querySelector("#cycle-week-title").textContent = `Week ${week} · ${phaseTitle}`;
  document.querySelector("#cycle-week-description").textContent = descriptions[week - 1];
  const jumpTestAvailable = week === 1 && training.settings.week3Complete;
  document.querySelector("#week-caption").textContent = jumpTestAvailable
    ? "Max Jump Test unlocked"
    : `Week ${week} of 3`;
  const completeRow = document.querySelector("#week-complete-row");
  completeRow.hidden = week !== 3;
  const completeMessage = document.querySelector("#week-complete-message");
  completeMessage.textContent = training.settings.week3Complete
    ? "Week 3 complete. On Day 1 of the next cycle, record an approach jump reach as your Max Jump Test."
    : "After completing Week 3, unlock the Max Jump Test prompt for Day 1 of Week 4.";
  document.querySelector("#complete-week-three").hidden = training.settings.week3Complete;
  document.querySelector("#max-jump-test").hidden = !jumpTestAvailable;

  document.querySelector("#current-week").textContent = `Week ${week}`;
  document.querySelector("#practice-day-wrap").hidden = training.settings.practiceFrequency === 3;
  document.querySelector("#practice-day").value = training.settings.practiceDay;
  for (const radio of document.querySelectorAll('input[name="practice-frequency"]')) {
    radio.checked = Number(radio.value) === training.settings.practiceFrequency;
  }
}

function renderSessionTypes() {
  const previous = sessionTypeInput.value;
  sessionTypeInput.replaceChildren();
  for (const day of TrainingPlan.days.filter((item) => item.id !== "rest")) {
    const option = document.createElement("option");
    option.value = day.id;
    option.textContent = day.title;
    sessionTypeInput.append(option);
  }
  if (getDay(previous) && previous !== "rest") sessionTypeInput.value = previous;
  else sessionTypeInput.value = "jump-strength";
}

function numberField(labelText, value, min, max, step, fieldName, placeholder = "", required = false) {
  const label = document.createElement("label");
  label.textContent = labelText;
  const input = document.createElement("input");
  input.type = "number";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.dataset.field = fieldName;
  if (required) input.required = true;
  if (value !== null && Number.isFinite(value)) input.value = String(value);
  if (placeholder) input.placeholder = placeholder;
  label.append(input);
  return label;
}

function renderPreparedExercises() {
  exerciseContainer.replaceChildren();
  if (preparedSession.warmup) {
    const warmup = document.createElement("p");
    warmup.className = "conditioning-note";
    warmup.textContent = `Warm-up: ${preparedSession.warmup}`;
    exerciseContainer.append(warmup);
  }
  for (const [index, exercise] of preparedSession.exercises.entries()) {
    const card = document.createElement("article");
    card.className = "planned-exercise";
    const heading = document.createElement("h3");
    heading.textContent = exercise.name;
    card.append(heading);
    const details = [];
    if (exercise.sets !== null) details.push(`${exercise.sets} sets × ${exercise.reps} reps`);
    else details.push(exercise.reps);
    if (exercise.weightKg !== null) details.push(`${exercise.weightKg} kg`);
    if (exercise.restSeconds !== null) details.push(`${exercise.restSeconds} sec rest`);
    if (exercise.rpe) details.push(`RPE ${exercise.rpe}`);
    const target = document.createElement("p");
    target.className = "exercise-target";
    target.textContent = details.join(" · ");
    card.append(target);
    if (exercise.note) {
      const note = document.createElement("p");
      note.className = "exercise-note";
      note.textContent = exercise.note;
      card.append(note);
    }

    if (exercise.sets !== null && /^\d/.test(exercise.reps)) {
      const row = document.createElement("div");
      row.className = "exercise-log-inputs";
      row.dataset.exerciseIndex = String(index);
      row.append(
        numberField("Sets completed", null, 1, 20, 1, "sets", String(exercise.sets), true),
        numberField("Reps per set", null, 0, 200, 1, "reps", exercise.reps, true),
        numberField("Load (kg)", null, 0, 500, 0.5, "weightKg", exercise.weightKg === null ? "Bodyweight" : String(exercise.weightKg), exercise.weightKg !== null)
      );
      card.append(row);
    }
    exerciseContainer.append(card);
  }

  if (preparedSession.optionalConditioning) {
    const finisher = document.createElement("p");
    finisher.className = "conditioning-note";
    finisher.textContent = `Optional finisher: ${preparedSession.optionalConditioning}`;
    exerciseContainer.append(finisher);
  }
  runFields.hidden = !preparedSession.run;
  if (preparedSession.run) {
    document.querySelector("#run-duration").value = String(preparedSession.run.minutes);
    document.querySelector("#run-pace").value = "5:00";
    const runNote = document.createElement("p");
    runNote.className = "conditioning-note";
    runNote.textContent =
      `Target ${formatPace(preparedSession.run.paceMinSeconds)}–${formatPace(preparedSession.run.paceMaxSeconds)} min/km at ${preparedSession.run.heartRate}; ${preparedSession.run.note}`;
    exerciseContainer.append(runNote);
  }
  saveSessionButton.hidden = false;
}

function formatPace(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function prepareSession() {
  const day = getDay(sessionTypeInput.value);
  if (!day) {
    setFeedback(trainingFeedback, "Choose a valid day type.", true);
    return;
  }
  if (!sorenessTouched) {
    setFeedback(trainingFeedback, "Move the knee soreness slider to confirm your readiness check.", true);
    return;
  }
  const cycle = getCycleInfo(sessionDateInput.value);
  const progressionTargets = TrainingPlan.getProgressionTargets(
    training.settings.progressionBaselines,
    0
  );
  preparedSession = TrainingPlan.getEffectiveSession(
    day,
    Number(sorenessInput.value),
    training.settings.practiceFrequency,
    cycle.week,
    training.sessions,
    sessionDateInput.value,
    training.settings.cycleStartDate,
    progressionTargets
  );
  renderPreparedExercises();
  const alert = document.querySelector("#readiness-alert");
  alert.classList.toggle("is-alert", preparedSession.tendonAlert);
  if (preparedSession.tendonAlert) {
    alert.textContent = `Tendon recovery alert · soreness ${sorenessInput.value}/10. ${preparedSession.modifications.join(" ")}`;
  } else {
    const runNote = preparedSession.run
      ? ` Easy run target: ${preparedSession.run.minutes} min at ${formatPace(preparedSession.run.paceMinSeconds)}–${formatPace(preparedSession.run.paceMaxSeconds)} min/km.`
      : "";
    alert.textContent = `${day.title} is ready. Stop if pain starts or increases.${runNote} ${preparedSession.modifications.join(" ")}`.trim();
  }
  setFeedback(trainingFeedback, "");
}

function parsePace(value) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  const pace = Number(match[1]) * 60 + Number(match[2]);
  return pace >= 60 ? pace : null;
}

function makeSessionLog() {
  const day = getDay(sessionTypeInput.value);
  const cycle = getCycleInfo(sessionDateInput.value);
  const exercises = [];
  for (const card of exerciseContainer.querySelectorAll(".exercise-log-inputs")) {
    const exercise = preparedSession.exercises[Number(card.dataset.exerciseIndex)];
    const fields = Object.fromEntries([...card.querySelectorAll("[data-field]")].map((input) => [
      input.dataset.field,
      input.value,
    ]));
    exercises.push({
      name: exercise.name,
      sets: Number(fields.sets),
      reps: fields.reps,
      weightKg: fields.weightKg === "" ? null : Number(fields.weightKg),
    });
  }
  for (const exercise of preparedSession.exercises) {
    if (exercise.sets === null || !/^\d/.test(exercise.reps)) {
      exercises.push({ name: exercise.name, sets: null, reps: exercise.reps, weightKg: null });
    }
  }

  let runPaceSecondsPerKm = null;
  let runDurationMinutes = null;
  if (preparedSession.run) {
    runPaceSecondsPerKm = parsePace(document.querySelector("#run-pace").value);
    runDurationMinutes = Number(document.querySelector("#run-duration").value);
    if (runPaceSecondsPerKm === null || !Number.isFinite(runDurationMinutes) || runDurationMinutes <= 0) {
      throw new Error("Enter a run pace as min:sec and a positive duration.");
    }
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: sessionDateInput.value,
    dayType: day.id,
    cycleNumber: cycle.cycleNumber,
    week: cycle.week,
    kneeSoreness: Number(sorenessInput.value),
    exercises,
    runPaceSecondsPerKm,
    runDurationMinutes,
    modifications: preparedSession.modifications,
    tendonAlert: preparedSession.tendonAlert,
    createdAt: Date.now(),
  };
}

function getBaselinesAfterSession(session) {
  if (session.cycleNumber !== 1 || session.week !== 1) {
    return training.settings.progressionBaselines;
  }
  let changed = false;
  const baselines = training.settings.progressionBaselines.map((baseline) => {
    if (baseline.capturedFromLog) return baseline;
    if (baseline.dayType === "run" && baseline.dayType === session.dayType && session.runDurationMinutes !== null) {
      changed = true;
      return { ...baseline, minutes: session.runDurationMinutes, capturedFromLog: true };
    }
    if (baseline.dayType !== session.dayType) return baseline;
    const logged = session.exercises.find((exercise) => exercise.name === baseline.name && exercise.sets !== null);
    if (!logged) return baseline;
    changed = true;
    const weightedPullUp = /pull[- ]?ups?/i.test(baseline.name) && logged.weightKg > 0;
    return {
      ...baseline,
      sets: logged.sets,
      reps: logged.reps,
      weightKg: logged.weightKg ?? baseline.weightKg,
      progressionRule: weightedPullUp ? "upper-weighted" : baseline.progressionRule,
      capturedFromLog: true,
    };
  });
  return changed ? baselines : training.settings.progressionBaselines;
}

function saveSession(event) {
  event.preventDefault();
  if (!preparedSession) {
    setFeedback(trainingFeedback, "Check readiness and prepare the session before saving.", true);
    return;
  }
  let session;
  try {
    session = makeSessionLog();
    const nextTraining = {
      ...training,
      settings: {
        ...training.settings,
        progressionBaselines: getBaselinesAfterSession(session),
      },
      sessions: [...training.sessions, session],
    };
    HobbylogStore.saveTrainingData(nextTraining);
    training = nextTraining;
  } catch (error) {
    setFeedback(trainingFeedback, `Could not save this session: ${error.message}`, true);
    return;
  }
  const paceWarning = session.runPaceSecondsPerKm !== null && session.runPaceSecondsPerKm < 285
    ? " Pace warning: this is faster than 4:45 min/km; keep Zone 2 conversational to manage leg fatigue."
    : "";
  clearPreparedSession();
  sorenessTouched = false;
  prepareButton.disabled = true;
  setFeedback(trainingFeedback, `Session saved.${paceWarning} ${session.tendonAlert ? "Tendon recovery alert logged." : ""}`.trim());
  render();
  syncAfterSave("Session saved.", trainingFeedback, paceWarning);
}

function saveMetrics(event) {
  event.preventDefault();
  const values = {
    bodyWeightKg: document.querySelector("#body-weight").value,
    approachReachCm: document.querySelector("#approach-reach").value,
    proteinG: document.querySelector("#protein-intake").value,
  };
  if (Object.values(values).every((value) => value === "")) {
    setFeedback(metricsFeedback, "Enter at least one metric before saving.", true);
    return;
  }
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: metricsDateInput.value,
    bodyWeightKg: values.bodyWeightKg === "" ? null : Number(values.bodyWeightKg),
    approachReachCm: values.approachReachCm === "" ? null : Number(values.approachReachCm),
    proteinG: values.proteinG === "" ? null : Number(values.proteinG),
    createdAt: Date.now(),
  };
  const existing = training.metrics.find((metric) => metric.date === entry.date);
  const metrics = existing
    ? training.metrics.map((metric) => metric === existing
      ? { ...metric, ...Object.fromEntries(Object.entries(entry).filter(([key, value]) => key !== "id" && value !== null)) }
      : metric)
    : [...training.metrics, entry];
  const completedJumpTest = entry.approachReachCm !== null &&
    getCycleInfo(entry.date).week === 1 &&
    training.settings.week3Complete;
  const nextTraining = {
    ...training,
    settings: {
      ...training.settings,
      week3Complete: completedJumpTest ? false : training.settings.week3Complete,
    },
    metrics,
  };
  try {
    HobbylogStore.saveTrainingData(nextTraining);
  } catch (error) {
    setFeedback(metricsFeedback, `Could not save daily metrics: ${error.message}`, true);
    return;
  }
  training = nextTraining;
  setFeedback(metricsFeedback, completedJumpTest ? "Daily metrics saved. Max Jump Test recorded." : "Daily metrics saved.");
  render();
  syncAfterSave("Daily metrics saved.", metricsFeedback);
}

function syncAfterSave(message, element, suffix = "") {
  if (!settings.token || !settings.gistId) return;
  setFeedback(element, `${message} Syncing to your Gist…`);
  syncQueue = syncQueue.then(async () => {
    await HobbylogStore.syncToGist(settings.token, settings.gistId);
    setFeedback(element, `${message} Synced to your Gist.${suffix}`);
  }).catch((error) => {
    setFeedback(element, `Gist sync failed: ${error.message}`, true);
  });
}

function renderHistory() {
  const sessions = [...training.sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  const metrics = [...training.metrics].sort((a, b) => b.date.localeCompare(a.date));
  renderChartPanel("Body weight", "kg", metrics.filter((item) => item.bodyWeightKg !== null), (item) => item.bodyWeightKg, (value) => `${value} kg`);
  renderChartPanel("Approach reach", "cm", metrics.filter((item) => item.approachReachCm !== null), (item) => item.approachReachCm, (value) => `${value} cm (${value >= TrainingPlan.profile.netHeightCm ? "+" : ""}${(value - TrainingPlan.profile.netHeightCm).toFixed(1)} vs net)`);
  renderChartPanel("Daily protein", "g", metrics.filter((item) => item.proteinG !== null), (item) => item.proteinG, (value) => `${value} g`);
  renderChartPanel("Easy-run pace", "min/km", sessions.filter((item) => item.runPaceSecondsPerKm !== null), (item) => item.runPaceSecondsPerKm, (value) => `${formatPace(value)} /km`, true);

  document.querySelector("#session-count").textContent = String(sessions.length);
  const sessionList = document.querySelector("#session-history");
  sessionList.replaceChildren();
  if (!sessions.length) appendEmpty(sessionList, "Your saved training sessions will appear here.");
  for (const session of sessions.slice(0, 8)) {
    const day = getDay(session.dayType);
    const item = document.createElement("div");
    item.className = "recent-item";
    const emoji = document.createElement("span");
    emoji.className = "recent-emoji";
    emoji.textContent = day.emoji;
    const info = document.createElement("div");
    info.className = "recent-info";
    const title = document.createElement("p");
    title.className = "recent-type";
    title.textContent = day.title;
    const details = document.createElement("p");
    details.className = "recent-date";
    const work = session.exercises.map((exercise) =>
      exercise.sets === null
        ? exercise.name
        : `${exercise.name}: ${exercise.sets}×${exercise.reps}${exercise.weightKg === null ? "" : ` @ ${exercise.weightKg} kg`}`
    ).join(" · ");
    const run = session.runPaceSecondsPerKm === null ? "" : `${session.runDurationMinutes} min @ ${formatPace(session.runPaceSecondsPerKm)} min/km`;
    details.textContent = [
      new Date(`${session.date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
      `Week ${session.week}`,
      `knee ${session.kneeSoreness}/10`,
      run,
      work,
    ].filter(Boolean).join(" · ");
    info.append(title, details);
    if (session.tendonAlert) {
      const alert = document.createElement("p");
      alert.className = "recent-extra";
      alert.textContent = "Tendon recovery alert recorded";
      info.append(alert);
    }
    item.append(emoji, info);
    sessionList.append(item);
  }

  document.querySelector("#metric-count").textContent = String(metrics.length);
  const metricList = document.querySelector("#metric-history");
  metricList.replaceChildren();
  if (!metrics.length) appendEmpty(metricList, "Your daily check-ins will appear here.");
  for (const metric of metrics.slice(0, 8)) {
    const values = [];
    if (metric.bodyWeightKg !== null) values.push(`${metric.bodyWeightKg} kg`);
    if (metric.approachReachCm !== null) {
      const netDifference = metric.approachReachCm - TrainingPlan.profile.netHeightCm;
      values.push(`${metric.approachReachCm} cm reach · ${netDifference >= 0 ? "+" : ""}${netDifference.toFixed(1)} cm vs net`);
    }
    if (metric.proteinG !== null) values.push(`${metric.proteinG} g protein`);
    const item = document.createElement("div");
    item.className = "recent-item";
    const emoji = document.createElement("span");
    emoji.className = "recent-emoji";
    emoji.textContent = "◉";
    const info = document.createElement("div");
    info.className = "recent-info";
    const title = document.createElement("p");
    title.className = "recent-type";
    title.textContent = values.join(" · ");
    const date = document.createElement("p");
    date.className = "recent-date";
    date.textContent = new Date(`${metric.date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    info.append(title, date);
    item.append(emoji, info);
    metricList.append(item);
  }

}

function appendEmpty(container, message) {
  const empty = document.createElement("p");
  empty.className = "recent-empty";
  empty.textContent = message;
  container.append(empty);
}

function renderChartPanel(title, unit, entries, valueOf, formatValue, pace = false) {
  const container = document.querySelector("#training-charts");
  if (title === "Body weight") container.replaceChildren();
  const values = entries.slice(0, 10).reverse();
  const panel = document.createElement("article");
  panel.className = "training-chart";
  const heading = document.createElement("div");
  heading.className = "training-chart-heading";
  const name = document.createElement("h3");
  name.textContent = title;
  const latest = document.createElement("span");
  latest.textContent = values.length ? formatValue(valueOf(values[values.length - 1])) : "No logs yet";
  heading.append(name, latest);
  panel.append(heading);
  if (values.length) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 220 58");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${title} history in ${unit}`);
    const numbers = values.map(valueOf);
    const min = Math.min(...numbers);
    const max = Math.max(...numbers);
    const range = max - min || 1;
    const points = values.map((entry, index) => {
      const x = values.length === 1 ? 110 : 8 + (index / (values.length - 1)) * 204;
      const normalized = (valueOf(entry) - min) / range;
      const y = pace ? 8 + normalized * 42 : 50 - normalized * 42;
      return { x, y, entry };
    });
    const line = document.createElementNS(svg.namespaceURI, "polyline");
    line.setAttribute("points", points.map((point) => `${point.x},${point.y}`).join(" "));
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "#4d8060");
    line.setAttribute("stroke-width", "2");
    line.setAttribute("stroke-linecap", "round");
    line.setAttribute("stroke-linejoin", "round");
    svg.append(line);
    for (const point of points) {
      const circle = document.createElementNS(svg.namespaceURI, "circle");
      circle.setAttribute("cx", String(point.x));
      circle.setAttribute("cy", String(point.y));
      circle.setAttribute("r", "3");
      circle.setAttribute("fill", "#4d8060");
      circle.setAttribute("aria-label", `${point.entry.date}: ${formatValue(valueOf(point.entry))}`);
      svg.append(circle);
    }
    panel.append(svg);
    const dates = document.createElement("div");
    dates.className = "training-chart-dates";
    const first = document.createElement("span");
    first.textContent = values[0].date.slice(5);
    const last = document.createElement("span");
    last.textContent = values[values.length - 1].date.slice(5);
    dates.append(first, last);
    panel.append(dates);
  } else {
    const empty = document.createElement("p");
    empty.className = "chart-empty";
    empty.textContent = "Log this metric to build your history.";
    panel.append(empty);
  }
  container.append(panel);
}

function render() {
  renderProfile();
  renderSchedule();
  renderHistory();
}

function exportTraining() {
  const cycle = getCycleInfo();
  const payload = {
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    profile: TrainingPlan.profile,
    program: {
      currentCycle: cycle.cycleNumber,
      currentWeek: cycle.week,
      weekName: TrainingPlan.weekNames[cycle.week - 1],
      cycleStartDate: training.settings.cycleStartDate,
      daysUntilNextProgression: cycle.daysUntilNextProgression,
      appliedProgressions: training.settings.appliedProgressions,
      lastAcceptedCycle: training.settings.lastAcceptedCycle,
      progressionBaselines: training.settings.progressionBaselines,
      practiceFrequency: training.settings.practiceFrequency,
      practiceDay: training.settings.practiceDay,
    },
    logs: { sessions: training.sessions, metrics: training.metrics },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `hobbylog-volleyball-training-${today}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function showSettings() {
  document.querySelector("#github-token").value = settings.token;
  document.querySelector("#gist-id").value = settings.gistId;
  settingsError.textContent = "";
  settingsDialog.showModal();
}

for (const radio of document.querySelectorAll('input[name="practice-frequency"]')) {
  radio.addEventListener("change", () => {
    training.settings.practiceFrequency = Number(radio.value);
    clearPreparedSession();
    render();
    persistTraining("Practice frequency updated.", trainingFeedback);
  });
}

document.querySelector("#practice-day").addEventListener("change", (event) => {
  training.settings.practiceDay = event.target.value;
  render();
  persistTraining("Practice day updated.", trainingFeedback);
});

document.querySelector("#progression-approved").addEventListener("change", (event) => {
  document.querySelector("#apply-progression").disabled = !event.target.checked;
});

document.querySelector("#apply-progression").addEventListener("click", () => {
  const cycle = getCycleInfo();
  if (!document.querySelector("#progression-approved").checked || cycle.cycleNumber <= training.settings.lastAcceptedCycle) {
    setFeedback(trainingFeedback, "Review the proposed changes and confirm with a parent/guardian and coach before applying.", true);
    return;
  }
  const updatedById = new Map(TrainingPlan.getProgressionProposals(
    training.settings.progressionBaselines,
    0
  ).map(({ baseline, proposed }) => [baseline.id, proposed]));
  training.settings.progressionBaselines = training.settings.progressionBaselines.map((baseline) =>
    updatedById.get(baseline.id) || baseline
  );
  training.settings.appliedProgressions += 1;
  training.settings.lastAcceptedCycle = cycle.cycleNumber;
  training.settings.trackedCycleNumber = cycle.cycleNumber;
  document.querySelector("#progression-approved").checked = false;
  clearPreparedSession();
  persistTraining("Reviewed progression applied to the saved exercise baselines.", trainingFeedback);
});

document.querySelector("#complete-week-three").addEventListener("click", () => {
  training.settings.week3Complete = true;
  persistTraining("Week 3 marked complete. The Max Jump Test prompt will appear during Week 1 of the next cycle.", trainingFeedback);
});

document.querySelector("#max-jump-test").addEventListener("click", () => {
  document.querySelector("#approach-reach").focus();
  document.querySelector("#approach-reach").scrollIntoView({ behavior: "smooth", block: "center" });
});

sessionTypeInput.addEventListener("change", () => {
  clearPreparedSession();
  sorenessTouched = false;
  prepareButton.disabled = true;
});

sessionDateInput.addEventListener("change", () => {
  clearPreparedSession();
  sorenessTouched = false;
  prepareButton.disabled = true;
});

sorenessInput.addEventListener("input", () => {
  sorenessTouched = true;
  document.querySelector("#soreness-value").textContent = `${sorenessInput.value}/10`;
  prepareButton.disabled = false;
  clearPreparedSession();
});

prepareButton.addEventListener("click", prepareSession);
document.querySelector("#training-session-form").addEventListener("submit", saveSession);
document.querySelector("#metrics-form").addEventListener("submit", saveMetrics);
document.querySelector("#export-training").addEventListener("click", exportTraining);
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
    Object.assign(settings, nextSettings);
    training = result.training;
    initializeCycleSettings();
    progressionReviewCycle = null;
    document.querySelector("#progression-approved").checked = false;
    HobbylogStore.saveTrainingData(training);
    await HobbylogStore.syncToGist(token, result.gistId);
    setSyncStatus("Connected and synced with your GitHub Gist.");
    setFeedback(trainingFeedback, "Connected and synced with your GitHub Gist.");
    renderSessionTypes();
    prepareButton.disabled = true;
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
    settings.token = "";
    settings.gistId = "";
    setSyncStatus("Gist disconnected. Your local training data is unchanged.");
    setFeedback(trainingFeedback, "Disconnected. Your training data remains saved on this device.");
    settingsDialog.close();
  } catch (error) {
    settingsError.textContent = `Could not disconnect: ${error.message}`;
  }
});

renderSessionTypes();
prepareButton.disabled = true;
const cycleSettingsChanged = initializeCycleSettings();
for (const radio of document.querySelectorAll('input[name="practice-frequency"]')) {
  radio.checked = Number(radio.value) === training.settings.practiceFrequency;
}
document.querySelector("#practice-day").value = training.settings.practiceDay;
setSyncStatus(settings.token && settings.gistId ? "Connected to your GitHub Gist." : "Training logs are saved on this device.");
render();
if (cycleSettingsChanged) persistTraining("Automatic cycle tracking initialized.", trainingFeedback);

function refreshCycleDate() {
  const nextToday = dateKey(new Date());
  if (nextToday === today) return;
  today = nextToday;
  sessionDateInput.max = today;
  metricsDateInput.max = today;
  const changed = initializeCycleSettings();
  clearPreparedSession();
  render();
  if (changed) persistTraining("A new 21-day training cycle has started.", trainingFeedback);
}

window.setInterval(refreshCycleDate, 60_000);
