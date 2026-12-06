const TrainingPlan = window.VolleyballTrainingPlan;
const ProgressionEngine = window.VolleyballProgressionEngine;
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
const recoveryFields = document.querySelector("#session-recovery-fields");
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
    return {
      settings: {
        practiceFrequency: 1, practiceDay: "thu", currentWeek: 1, week3Complete: false,
        cycleStartDate: null, appliedProgressions: 0, lastAcceptedCycle: 1,
        trackedCycleNumber: 1, progressionBaselines: [], progressionEngineVersion: 0,
        activePrescriptionOverrides: [], progressionHistory: [], progressionBlocks: [],
        kneeRestriction: { active: false, reason: "", since: null, clearedAt: null },
        kneeSafetyInitialized: false, safetyEvents: [],
      },
      sessions: [],
      metrics: [],
    };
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

function makeRecordId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function initializeProgressionSettings() {
  let changed = false;
  const timestamp = new Date().toISOString();
  const templates = TrainingPlan.getBaselineTemplates();

  if (training.settings.progressionEngineVersion < 1) {
    if (training.settings.appliedProgressions > 0) {
      const savedById = new Map(training.settings.progressionBaselines.map((baseline) => [baseline.id, baseline]));
      for (const template of templates) {
        const saved = savedById.get(template.id);
        if (!saved) continue;
        const target = {};
        if (saved.weightKg !== template.weightKg && saved.weightKg !== null) target.weightKg = saved.weightKg;
        if (saved.minutes !== template.minutes && saved.minutes !== null) target.minutes = saved.minutes;
        if (!Object.keys(target).length) continue;
        training.settings.activePrescriptionOverrides.push({
          id: makeRecordId("legacy-prescription"),
          exerciseId: template.id,
          exerciseName: template.name,
          dayType: template.dayType,
          target,
          effectiveCycle: Math.max(1, training.settings.lastAcceptedCycle),
          approvedAt: timestamp,
          batchId: "legacy-approved-baseline",
          historyId: "legacy-approved-baseline",
        });
      }
    }

    const squat = templates.find((baseline) => baseline.name === "Back squat");
    if (squat && !training.settings.progressionBlocks.some((block) => block.exerciseId === squat.id)) {
      training.settings.progressionBlocks.push({
        id: makeRecordId("technique-block"),
        exerciseId: squat.id,
        exerciseName: squat.name,
        type: "technique",
        active: true,
        reason: "A previous form breakdown was reported for this squat. Keep its load unchanged until a qualified coach reviews the technique.",
        createdAt: timestamp,
      });
    }
    training.settings.progressionEngineVersion = 1;
    changed = true;
  }

  if (!training.settings.kneeSafetyInitialized) {
    const priorKneeAlert = training.sessions.find((session) =>
      session.kneeSoreness > 2 ||
      session.tendonAlert ||
      session.exercises.some((exercise) => ["knee", "swelling", "instability", "worsening"].includes(exercise.painStatus)) ||
      ["knee", "swelling", "instability", "worsening"].includes(session.runPainStatus)
    );
    if (priorKneeAlert) {
      const since = priorKneeAlert.createdAt
        ? new Date(priorKneeAlert.createdAt).toISOString()
        : `${priorKneeAlert.date}T12:00:00.000Z`;
      training.settings.kneeRestriction = {
        active: true,
        reason: `A previous knee/tendon alert was recorded on ${priorKneeAlert.date}.`,
        since,
        clearedAt: null,
      };
      training.settings.safetyEvents.push({
        id: makeRecordId("safety-event"),
        type: "knee-restriction-active",
        createdAt: timestamp,
        description: training.settings.kneeRestriction.reason,
      });
    }
    training.settings.kneeSafetyInitialized = true;
    changed = true;
  }

  return changed;
}

function getActivePrescriptionTargets(cycleNumber) {
  const targets = Object.fromEntries(TrainingPlan.getBaselineTemplates().map((template) => [
    template.id,
    { ...template },
  ]));
  const overrides = [...training.settings.activePrescriptionOverrides]
    .filter((entry) => entry.effectiveCycle <= cycleNumber)
    .sort((first, second) => first.effectiveCycle - second.effectiveCycle || first.approvedAt.localeCompare(second.approvedAt));
  for (const override of overrides) {
    const current = targets[override.exerciseId];
    if (current) targets[override.exerciseId] = { ...current, ...override.target };
  }
  return targets;
}

function getCycleProgressionAssessments(cycle) {
  return ProgressionEngine.getProgressionAssessments({
    activeTargets: getActivePrescriptionTargets(cycle.cycleNumber),
    sessions: training.sessions,
    cycleNumber: cycle.cycleNumber,
    currentWeek: cycle.week,
    cycleStartDate: training.settings.cycleStartDate,
    kneeRestriction: training.settings.kneeRestriction,
    progressionBlocks: training.settings.progressionBlocks,
    progressionHistory: training.settings.progressionHistory,
    prescriptionOverrides: training.settings.activePrescriptionOverrides,
  });
}

function formatProgressionTarget(target) {
  if (Number.isFinite(target.weightKg)) return `${target.weightKg} kg`;
  if (target.weightKg === null) return "bodyweight";
  if (Number.isFinite(target.minutes)) return `${target.minutes} min`;
  return "not set";
}

function appendProgressionItem(container, assessment, cycleNumber) {
  const row = document.createElement("article");
  row.className = `progression-proposal progression-status-${assessment.status}`;
  const heading = document.createElement("div");
  heading.className = "progression-proposal-heading";
  const name = document.createElement("strong");
  name.className = "progression-proposal-name";
  name.textContent = assessment.exerciseName;
  const value = document.createElement("span");
  value.className = "progression-proposal-value";
  value.textContent = assessment.status === "eligible"
    ? `${formatProgressionTarget(assessment.currentTarget)} → ${formatProgressionTarget(assessment.proposedTarget)}`
    : ProgressionEngine.statusLabels[assessment.status] || "Not eligible";
  heading.append(name, value);
  row.append(heading);
  const reason = document.createElement("p");
  reason.className = "progression-proposal-reason";
  reason.textContent = assessment.status === "eligible"
    ? `Approved changes would start in Cycle ${cycleNumber + 1}. ${assessment.reason}`
    : assessment.reason;
  row.append(reason);
  if (assessment.performanceSummary) {
    const evidence = document.createElement("p");
    evidence.className = "progression-proposal-evidence";
    evidence.textContent = `Recent evidence: ${assessment.performanceSummary}`;
    row.append(evidence);
  }
  container.append(row);
}

function renderProgressionReview(cycle) {
  const checkbox = document.querySelector("#progression-approved");
  if (progressionReviewCycle !== cycle.cycleNumber) {
    progressionReviewCycle = cycle.cycleNumber;
    checkbox.checked = false;
  }

  const assessments = getCycleProgressionAssessments(cycle);
  const eligible = assessments.filter((assessment) => assessment.status === "eligible");
  const ineligible = assessments.filter((assessment) => assessment.status !== "eligible");
  document.querySelector("#progression-review-title").textContent =
    `Cycle ${cycle.cycleNumber} · Week ${cycle.week} progression review`;
  document.querySelector("#progression-summary").textContent = eligible.length
    ? `${eligible.length} exercise(s) qualify for review. Approval schedules changes for Cycle ${cycle.cycleNumber + 1}; the current cycle and workout structure stay unchanged.`
    : "No changes are ready to approve. The app will explain what data or safety condition is still needed.";

  const proposalList = document.querySelector("#progression-proposal-list");
  proposalList.replaceChildren();
  for (const assessment of eligible) appendProgressionItem(proposalList, assessment, cycle.cycleNumber);

  const details = document.querySelector("#progression-other-details");
  const otherList = document.querySelector("#progression-other-list");
  otherList.replaceChildren();
  details.hidden = ineligible.length === 0;
  document.querySelector("#progression-other-summary").textContent =
    `${ineligible.length} other exercise assessment(s)`;
  for (const assessment of ineligible) appendProgressionItem(otherList, assessment, cycle.cycleNumber);

  const approvalLabel = document.querySelector(".progression-approval[for='progression-approved']");
  const applyButton = document.querySelector("#apply-progression");
  approvalLabel.hidden = eligible.length === 0;
  applyButton.disabled = !checkbox.checked || eligible.length === 0;
  applyButton.hidden = eligible.length === 0;

  renderSafetyStatus();
  renderProgressionHistory();
}

function renderSafetyStatus() {
  const restriction = training.settings.kneeRestriction;
  const status = document.querySelector("#knee-restriction-status");
  if (restriction.active) {
    const start = restriction.since ? ` Since ${restriction.since.slice(0, 10)}.` : "";
    status.textContent = `Knee restriction active.${start} ${restriction.reason} It will not clear automatically; jumps, running, and lower-body progression remain blocked until manually reviewed.`;
    status.classList.add("is-safety-alert");
  } else {
    status.textContent = "No persistent knee restriction is active. The readiness check still runs before each jump, leg, run, and practice session.";
    status.classList.remove("is-safety-alert");
  }

  const blocks = training.settings.progressionBlocks.filter((block) => block.active);
  const blockList = document.querySelector("#technique-block-list");
  blockList.replaceChildren();
  for (const block of blocks) {
    const item = document.createElement("p");
    item.className = "technique-block-item";
    item.textContent = `${block.exerciseName}: ${block.reason}`;
    blockList.append(item);
  }
  const hasRestrictions = restriction.active || blocks.length > 0;
  document.querySelector(".progression-safety .progression-approval").hidden = !hasRestrictions;
  const clearButton = document.querySelector("#clear-safety-restrictions");
  clearButton.hidden = !hasRestrictions;
  clearButton.disabled = !document.querySelector("#safety-clearance-confirm").checked;
}

function renderProgressionHistory() {
  const list = document.querySelector("#progression-history-list");
  list.replaceChildren();
  const history = [...training.settings.progressionHistory]
    .sort((first, second) => second.approvedAt.localeCompare(first.approvedAt));
  if (!history.length) {
    const empty = document.createElement("p");
    empty.className = "progression-history-empty";
    empty.textContent = "Approved changes will be recorded here permanently.";
    list.append(empty);
    return;
  }
  for (const entry of history) {
    const item = document.createElement("div");
    item.className = "progression-history-item";
    const title = document.createElement("strong");
    title.textContent = `${entry.exerciseName}: ${formatProgressionTarget(entry.previousTarget)} → ${formatProgressionTarget(entry.newTarget)}`;
    const detail = document.createElement("p");
    detail.textContent = `Approved ${entry.approvedAt.slice(0, 10)} · effective Cycle ${entry.effectiveCycle} · batch ${entry.batchId}`;
    item.append(title, detail);
    list.append(item);
  }
}

function renderCycleStatus(cycle) {
  const banner = document.querySelector("#cycle-status");
  banner.classList.remove("is-due");
  document.querySelector("#cycle-status-title").textContent =
    `Cycle ${cycle.cycleNumber} · Week ${cycle.week}`;
  document.querySelector("#cycle-status-countdown").textContent =
    `Next 21-day progression checkpoint in ${cycle.daysUntilNextProgression} ${cycle.daysUntilNextProgression === 1 ? "day" : "days"}. Eligible changes still require explicit approval.`;
  document.querySelector("#cycle-status-badge").textContent = "Date-tracked";
  renderProgressionReview(cycle);
}

function clearPreparedSession() {
  preparedSession = null;
  exerciseContainer.replaceChildren();
  runFields.hidden = true;
  runFields.querySelectorAll("select").forEach((field) => {
    field.required = false;
  });
  recoveryFields.hidden = true;
  saveSessionButton.hidden = true;
  document.querySelector("#session-recovery").value = "";
  document.querySelector("#session-recovery-notes").value = "";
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

function selectField(labelText, fieldName, options) {
  const label = document.createElement("label");
  label.textContent = labelText;
  const select = document.createElement("select");
  select.dataset.field = fieldName;
  select.required = true;
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose one";
  placeholder.disabled = true;
  placeholder.selected = true;
  select.append(placeholder);
  for (const option of options) {
    const item = document.createElement("option");
    item.value = option.value;
    item.textContent = option.label;
    select.append(item);
  }
  label.append(select);
  return label;
}

function qualityOptions() {
  return [
    { value: "good", label: "Good · controlled" },
    { value: "breakdown", label: "Technique concern" },
  ];
}

function painOptions() {
  return [
    { value: "none", label: "None" },
    { value: "knee", label: "Knee discomfort" },
    { value: "swelling", label: "Swelling" },
    { value: "instability", label: "Instability" },
    { value: "worsening", label: "Worsening symptoms" },
    { value: "other", label: "Other pain" },
  ];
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
      row.dataset.exerciseId = TrainingPlan.getBaselineId(sessionTypeInput.value, exercise.name);
      row.append(
        numberField("Sets completed", null, 1, 20, 1, "sets", String(exercise.sets), true),
        numberField("Reps per set", null, 0, 200, 1, "reps", exercise.reps, true),
        numberField("Load (kg)", null, 0, 500, 0.5, "weightKg", exercise.weightKg === null ? "Bodyweight" : String(exercise.weightKg), exercise.weightKg !== null),
        selectField("Effort RPE (1–10)", "rpe", Array.from({ length: 10 }, (_, number) => ({
          value: String(number + 1),
          label: String(number + 1),
        }))),
        selectField("Technique", "techniqueQuality", qualityOptions()),
        selectField("Pain or symptoms", "painStatus", painOptions())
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
  runFields.querySelectorAll("select").forEach((field) => {
    field.required = Boolean(preparedSession.run);
  });
  recoveryFields.hidden = false;
  document.querySelector("#session-recovery").value = "";
  document.querySelector("#session-recovery-notes").value = "";
  if (preparedSession.run) {
    document.querySelector("#run-duration").value = String(preparedSession.run.minutes);
    document.querySelector("#run-pace").value = "5:00";
    document.querySelector("#run-rpe").value = "";
    document.querySelector("#run-technique").value = "";
    document.querySelector("#run-pain").value = "";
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
  const progressionTargets = getActivePrescriptionTargets(cycle.cycleNumber);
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
  const sorenessAlert = Number(sorenessInput.value) > 2;
  alert.classList.toggle("is-alert", preparedSession.tendonAlert || sorenessAlert);
  if (preparedSession.tendonAlert || sorenessAlert) {
    const upperOnlyNote = day.category === "upper" && sorenessAlert
      ? "Upper-body work may continue if comfortable; jumps, running, and lower-body progression remain restricted."
      : "";
    alert.textContent = `Tendon recovery alert · soreness ${sorenessInput.value}/10. ${preparedSession.modifications.join(" ")} ${upperOnlyNote}`.trim();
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
      exerciseId: card.dataset.exerciseId,
      name: exercise.name,
      sets: Number(fields.sets),
      reps: fields.reps,
      weightKg: fields.weightKg === "" ? null : Number(fields.weightKg),
      prescribedSets: exercise.sets,
      prescribedReps: exercise.reps,
      prescribedWeightKg: exercise.weightKg,
      rpe: Number(fields.rpe),
      techniqueQuality: fields.techniqueQuality,
      painStatus: fields.painStatus,
    });
  }
  for (const exercise of preparedSession.exercises) {
    if (exercise.sets === null || !/^\d/.test(exercise.reps)) {
      exercises.push({
        exerciseId: TrainingPlan.getBaselineId(day.id, exercise.name),
        name: exercise.name,
        sets: null,
        reps: exercise.reps,
        weightKg: null,
        prescribedSets: exercise.sets,
        prescribedReps: exercise.reps,
        prescribedWeightKg: exercise.weightKg,
      });
    }
  }

  let runPaceSecondsPerKm = null;
  let runDurationMinutes = null;
  let runRpe;
  let runTechniqueQuality;
  let runPainStatus;
  if (preparedSession.run) {
    runPaceSecondsPerKm = parsePace(document.querySelector("#run-pace").value);
    runDurationMinutes = Number(document.querySelector("#run-duration").value);
    if (runPaceSecondsPerKm === null || !Number.isFinite(runDurationMinutes) || runDurationMinutes <= 0) {
      throw new Error("Enter a run pace as min:sec and a positive duration.");
    }
    runRpe = Number(document.querySelector("#run-rpe").value);
    runTechniqueQuality = document.querySelector("#run-technique").value;
    runPainStatus = document.querySelector("#run-pain").value;
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: sessionDateInput.value,
    dayType: day.id,
    cycleNumber: cycle.cycleNumber,
    week: cycle.week,
    kneeSoreness: Number(sorenessInput.value),
    recoveryStatus: document.querySelector("#session-recovery").value,
    recoveryNotes: document.querySelector("#session-recovery-notes").value.trim(),
    exercises,
    runPaceSecondsPerKm,
    runDurationMinutes,
    ...(preparedSession.run ? {
      runExerciseId: preparedSession.run.id,
      runTargetDurationMinutes: preparedSession.run.minutes,
      runRpe,
      runTechniqueQuality,
      runPainStatus,
    } : {}),
    modifications: preparedSession.modifications,
    tendonAlert: preparedSession.tendonAlert || Number(sorenessInput.value) > 2,
    createdAt: Date.now(),
  };
}

function getSettingsAfterSafetyReview(session) {
  const next = {
    ...training.settings,
    kneeRestriction: { ...training.settings.kneeRestriction },
    progressionBlocks: [...training.settings.progressionBlocks],
    safetyEvents: [...training.settings.safetyEvents],
  };
  const kneePainReported = session.exercises.some((exercise) =>
    ["knee", "swelling", "instability", "worsening"].includes(exercise.painStatus)
  ) || ["knee", "swelling", "instability", "worsening"].includes(session.runPainStatus);
  const kneeAlert = session.kneeSoreness > 2 || session.tendonAlert || kneePainReported;
  if (kneeAlert && !next.kneeRestriction.active) {
    const reason = session.kneeSoreness > 2
      ? `Knee soreness was ${session.kneeSoreness}/10 on ${session.date}.`
      : session.tendonAlert
        ? `A tendon recovery alert was recorded on ${session.date}.`
        : `Knee symptoms were recorded on ${session.date}.`;
    const createdAt = new Date(session.createdAt).toISOString();
    next.kneeRestriction = { active: true, reason, since: createdAt, clearedAt: null };
    next.safetyEvents.push({
      id: makeRecordId("safety-event"),
      type: "knee-restriction-active",
      createdAt,
      description: reason,
    });
  }

  const techniqueConcerns = session.exercises
    .filter((exercise) => exercise.techniqueQuality === "breakdown")
    .map((exercise) => ({ exerciseId: exercise.exerciseId, exerciseName: exercise.name }));
  if (session.runTechniqueQuality === "breakdown") {
    techniqueConcerns.push({ exerciseId: session.runExerciseId, exerciseName: "Easy aerobic run" });
  }
  for (const concern of techniqueConcerns) {
    if (next.progressionBlocks.some((block) => block.exerciseId === concern.exerciseId && block.active)) continue;
    const createdAt = new Date(session.createdAt).toISOString();
    const reason = `Technique was marked as a concern on ${session.date}. Keep this exercise's progression blocked until a qualified coach reviews it.`;
    next.progressionBlocks.push({
      id: makeRecordId("technique-block"),
      ...concern,
      type: "technique",
      active: true,
      reason,
      createdAt,
    });
    next.safetyEvents.push({
      id: makeRecordId("safety-event"),
      type: "technique-block-active",
      createdAt,
      description: `${concern.exerciseName}: ${reason}`,
    });
  }
  return next;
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
        ...getSettingsAfterSafetyReview(session),
      },
      sessions: [...training.sessions, session],
    };
    HobbylogStore.saveTrainingData(nextTraining);
    training = nextTraining;
  } catch (error) {
    setFeedback(trainingFeedback, `Could not save this session: ${error.message}`, true);
    return;
  }
  document.querySelector("#safety-clearance-confirm").checked = false;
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
        : `${exercise.name}: ${exercise.sets}×${exercise.reps}${exercise.weightKg === null ? "" : ` @ ${exercise.weightKg} kg`}${Number.isInteger(exercise.rpe) ? ` · RPE ${exercise.rpe}` : ""}${exercise.techniqueQuality ? ` · technique ${exercise.techniqueQuality}` : ""}${exercise.painStatus ? ` · ${exercise.painStatus === "none" ? "no pain" : exercise.painStatus}` : ""}`
    ).join(" · ");
    const run = session.runPaceSecondsPerKm === null
      ? ""
      : `${session.runDurationMinutes} min @ ${formatPace(session.runPaceSecondsPerKm)} min/km${Number.isInteger(session.runRpe) ? ` · RPE ${session.runRpe}` : ""}${session.runTechniqueQuality ? ` · technique ${session.runTechniqueQuality}` : ""}${session.runPainStatus ? ` · ${session.runPainStatus === "none" ? "no pain" : session.runPainStatus}` : ""}`;
    details.textContent = [
      new Date(`${session.date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
      `Week ${session.week}`,
      `knee ${session.kneeSoreness}/10`,
      session.recoveryStatus ? `recovery ${session.recoveryStatus}` : "",
      session.recoveryNotes,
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
  document.querySelector("#progression-approved").checked = false;
  document.querySelector("#safety-clearance-confirm").checked = false;
  renderProfile();
  renderSchedule();
  renderHistory();
}

function exportTraining() {
  const cycle = getCycleInfo();
  const payload = {
    exportVersion: 2,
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
      activePrescriptionOverrides: training.settings.activePrescriptionOverrides,
      progressionHistory: training.settings.progressionHistory,
      progressionBlocks: training.settings.progressionBlocks,
      kneeRestriction: training.settings.kneeRestriction,
      safetyEvents: training.settings.safetyEvents,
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
  const applyButton = document.querySelector("#apply-progression");
  applyButton.disabled = !event.target.checked || applyButton.hidden;
});

document.querySelector("#apply-progression").addEventListener("click", () => {
  const cycle = getCycleInfo();
  if (!document.querySelector("#progression-approved").checked) {
    setFeedback(trainingFeedback, "Review the proposed changes and confirm with a parent/guardian and coach before applying.", true);
    return;
  }
  const assessments = getCycleProgressionAssessments(cycle);
  const approvedAt = new Date().toISOString();
  const batchId = makeRecordId("progression-batch");
  const historyEntries = ProgressionEngine.createApprovalBatch(
    assessments,
    batchId,
    approvedAt,
    cycle.cycleNumber + 1
  );
  if (!historyEntries.length) {
    document.querySelector("#progression-approved").checked = false;
    render();
    setFeedback(trainingFeedback, "No exercises currently meet the progression rules. No targets were changed.", true);
    return;
  }
  const overrides = historyEntries.map((entry) => ({
    id: entry.id,
    exerciseId: entry.exerciseId,
    exerciseName: entry.exerciseName,
    dayType: entry.dayType,
    target: { ...entry.newTarget },
    effectiveCycle: entry.effectiveCycle,
    approvedAt: entry.approvedAt,
    batchId: entry.batchId,
    historyId: entry.id,
  }));
  const nextTraining = {
    ...training,
    settings: {
      ...training.settings,
      activePrescriptionOverrides: [...training.settings.activePrescriptionOverrides, ...overrides],
      progressionHistory: [...training.settings.progressionHistory, ...historyEntries],
      appliedProgressions: training.settings.appliedProgressions + 1,
      lastAcceptedCycle: cycle.cycleNumber,
      trackedCycleNumber: cycle.cycleNumber,
    },
  };
  try {
    HobbylogStore.saveTrainingData(nextTraining);
    training = nextTraining;
  } catch (error) {
    setFeedback(trainingFeedback, `Could not save approved progression: ${error.message}`, true);
    return;
  }
  document.querySelector("#progression-approved").checked = false;
  clearPreparedSession();
  render();
  syncAfterSave("Approved changes will begin in Cycle " + (cycle.cycleNumber + 1) + ".", trainingFeedback);
  if (!settings.token || !settings.gistId) {
    setFeedback(trainingFeedback, `Approved ${historyEntries.length} eligible change(s). They take effect in Cycle ${cycle.cycleNumber + 1}. Saved on this device.`);
  }
});

document.querySelector("#safety-clearance-confirm").addEventListener("change", () => {
  document.querySelector("#clear-safety-restrictions").disabled =
    !document.querySelector("#safety-clearance-confirm").checked;
});

document.querySelector("#clear-safety-restrictions").addEventListener("click", () => {
  if (!document.querySelector("#safety-clearance-confirm").checked) {
    setFeedback(trainingFeedback, "Confirm that a parent/guardian and coach reviewed the restrictions before clearing them.", true);
    return;
  }
  const clearedAt = new Date().toISOString();
  const nextSettings = {
    ...training.settings,
    kneeRestriction: training.settings.kneeRestriction.active
      ? { ...training.settings.kneeRestriction, active: false, clearedAt }
      : training.settings.kneeRestriction,
    progressionBlocks: training.settings.progressionBlocks.map((block) => {
      if (!block.active) return block;
      return { ...block, active: false, clearedAt };
    }),
    safetyEvents: [...training.settings.safetyEvents],
  };
  if (training.settings.kneeRestriction.active) {
    nextSettings.safetyEvents.push({
      id: makeRecordId("safety-event"),
      type: "knee-restriction-cleared",
      createdAt: clearedAt,
      description: "Knee restriction manually cleared after guardian/coach review.",
    });
  }
  for (const block of training.settings.progressionBlocks.filter((item) => item.active)) {
    nextSettings.safetyEvents.push({
      id: makeRecordId("safety-event"),
      type: "technique-block-cleared",
      createdAt: clearedAt,
      description: `${block.exerciseName} technique block manually cleared after guardian/coach review.`,
    });
  }
  const nextTraining = { ...training, settings: nextSettings };
  try {
    HobbylogStore.saveTrainingData(nextTraining);
    training = nextTraining;
  } catch (error) {
    setFeedback(trainingFeedback, `Could not clear safety restrictions: ${error.message}`, true);
    return;
  }
  document.querySelector("#safety-clearance-confirm").checked = false;
  render();
  syncAfterSave("Safety restrictions manually cleared after review.", trainingFeedback);
  if (!settings.token || !settings.gistId) {
    setFeedback(trainingFeedback, "Safety restrictions manually cleared after review. The event remains in safety history. Saved on this device.");
  }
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

sorenessInput.addEventListener("pointerdown", () => {
  sorenessTouched = true;
  prepareButton.disabled = false;
});

sorenessInput.addEventListener("keydown", (event) => {
  if (["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home", "PageDown", "PageUp"].includes(event.key)) {
    sorenessTouched = true;
    prepareButton.disabled = false;
  }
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
    initializeProgressionSettings();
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
const progressionSettingsChanged = initializeProgressionSettings();
for (const radio of document.querySelectorAll('input[name="practice-frequency"]')) {
  radio.checked = Number(radio.value) === training.settings.practiceFrequency;
}
document.querySelector("#practice-day").value = training.settings.practiceDay;
setSyncStatus(settings.token && settings.gistId ? "Connected to your GitHub Gist." : "Training logs are saved on this device.");
render();
if (cycleSettingsChanged || progressionSettingsChanged) {
  persistTraining("Automatic cycle and safety tracking initialized.", trainingFeedback);
}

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
