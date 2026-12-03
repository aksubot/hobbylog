const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadScripts() {
  const context = vm.createContext({ window: {} });
  for (const filename of ["volleyball-plan.js", "volleyball-progression.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, filename), "utf8"), context);
  }
  return {
    plan: context.window.VolleyballTrainingPlan,
    engine: context.window.VolleyballProgressionEngine,
  };
}

const { plan, engine } = loadScripts();
const cycleStartDate = "2025-01-01";
const allTargets = Object.fromEntries(plan.getBaselineTemplates().map((baseline) => [baseline.id, baseline]));

function makeStrengthSession(exerciseName, date, week, overrides = {}) {
  const day = plan.days.find((item) => item.exercises.some((exercise) => exercise.name === exerciseName));
  const exercise = day.exercises.find((item) => item.name === exerciseName);
  const baseline = allTargets[plan.getBaselineId(day.id, exerciseName)];
  const firstWeekLog = { sets: exercise.sets, reps: "10", weightKg: exercise.weightKg };
  const target = plan.getExercisePlan(exercise, week, week === 2 ? firstWeekLog : null, baseline);
  const repMatch = /(\d+)(?:[–-](\d+))?/.exec(target.reps);
  const session = {
    id: `${date}-${exerciseName}`,
    date,
    dayType: day.id,
    cycleNumber: 1,
    week,
    kneeSoreness: 0,
    tendonAlert: false,
    recoveryStatus: "good",
    createdAt: Date.parse(`${date}T12:00:00.000Z`),
    exercises: [{
      exerciseId: plan.getBaselineId(day.id, exerciseName),
      name: exerciseName,
      sets: target.sets,
      reps: repMatch[2] || repMatch[1],
      weightKg: target.weightKg,
      prescribedSets: target.sets,
      prescribedReps: target.reps,
      prescribedWeightKg: target.weightKg,
      rpe: 7,
      techniqueQuality: "good",
      painStatus: "none",
    }],
    runPaceSecondsPerKm: null,
    runDurationMinutes: null,
    modifications: [],
  };
  return { ...session, ...overrides };
}

function assess(sessions, options = {}) {
  return engine.getProgressionAssessments({
    activeTargets: options.activeTargets || allTargets,
    sessions,
    cycleNumber: 1,
    currentWeek: options.currentWeek ?? 2,
    cycleStartDate,
    kneeRestriction: options.kneeRestriction || { active: false, reason: "" },
    progressionBlocks: options.progressionBlocks || [],
    progressionHistory: options.progressionHistory || [],
    prescriptionOverrides: options.prescriptionOverrides || [],
  });
}

function assessmentFor(assessments, exerciseName) {
  return assessments.find((assessment) => assessment.exerciseName === exerciseName);
}

test("requires two successful exposures and proposes only a future load target", () => {
  const exercise = "Incline dumbbell bench press";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2),
  ];
  const result = assessmentFor(assess(sessions), exercise);

  assert.equal(result.status, "eligible");
  assert.deepEqual({ ...result.proposedTarget }, { weightKg: 16 });
  assert.equal(result.performance.length, 2);
  assert.match(result.reason, /Cycle 2/);
});

test("refuses progression for incomplete reps, high RPE, technique breakdown, pain, or poor recovery", () => {
  const exercise = "Incline dumbbell bench press";
  const first = makeStrengthSession(exercise, "2025-01-02", 1);
  const failures = [
    { logged: { reps: "9" }, expected: "noProgression" },
    { logged: { rpe: 9 }, expected: "noProgression" },
    { logged: { weightKg: 16 }, expected: "noProgression" },
    { logged: { techniqueQuality: "breakdown" }, expected: "blockedTechnique" },
    { logged: { painStatus: "knee" }, expected: "blockedKnee" },
    { recoveryStatus: "poor", expected: "noProgression" },
    { recoveryStatus: "mixed", expected: "noProgression" },
  ];

  for (const [index, failure] of failures.entries()) {
    const latest = makeStrengthSession(exercise, `2025-01-${String(9 + index).padStart(2, "0")}`, 2);
    if (failure.logged) latest.exercises[0] = { ...latest.exercises[0], ...failure.logged };
    if (failure.recoveryStatus) latest.recoveryStatus = failure.recoveryStatus;
    assert.equal(assessmentFor(assess([first, latest]), exercise).status, failure.expected);
  }
});

test("legacy logs without quality fields and one-exposure logs are not treated as successful", () => {
  const exercise = "Incline dumbbell bench press";
  const recent = makeStrengthSession(exercise, "2025-01-09", 2);
  const legacy = makeStrengthSession(exercise, "2025-01-02", 1);
  for (const field of ["rpe", "techniqueQuality", "painStatus"]) delete legacy.exercises[0][field];
  delete legacy.recoveryStatus;

  assert.equal(assessmentFor(assess([recent]), exercise).status, "insufficient");
  assert.equal(assessmentFor(assess([legacy, recent]), exercise).status, "insufficient");
});

test("persistent knee restrictions block lower-body proposals without blocking upper-body review", () => {
  const upper = "Incline dumbbell bench press";
  const lower = "Romanian deadlifts";
  const sessions = [
    makeStrengthSession(upper, "2025-01-02", 1),
    makeStrengthSession(upper, "2025-01-09", 2),
    makeStrengthSession(lower, "2025-01-03", 1),
    makeStrengthSession(lower, "2025-01-10", 2),
  ];
  const results = assess(sessions, {
    kneeRestriction: { active: true, reason: "Knee restriction is active." },
  });

  assert.equal(assessmentFor(results, lower).status, "blockedKnee");
  assert.equal(assessmentFor(results, upper).status, "eligible");
});

test("knee soreness above the threshold blocks lower-body progression exposures", () => {
  const exercise = "Romanian deadlifts";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2, { kneeSoreness: 3 }),
  ];

  assert.equal(assessmentFor(assess(sessions), exercise).status, "blockedKnee");
});

test("the pre-existing squat technique block requires explicit clearance", () => {
  const exercise = "Back squat";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2),
  ];
  const block = {
    exerciseId: plan.getBaselineId("jump-strength", exercise),
    active: true,
    reason: "Coach review required.",
  };

  assert.equal(assessmentFor(assess(sessions, { progressionBlocks: [block] }), exercise).status, "blockedTechnique");
});

test("clearing a technique block requires fresh exercise exposures before progression resumes", () => {
  const exercise = "Back squat";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2),
  ];
  const clearedBlock = {
    exerciseId: plan.getBaselineId("jump-strength", exercise),
    active: false,
    clearedAt: "2025-01-08T00:00:00.000Z",
  };

  assert.equal(assessmentFor(assess(sessions, { progressionBlocks: [clearedBlock] }), exercise).status, "insufficient");
});

test("bodyweight pull-ups propose a small added load only after successful exposures", () => {
  const exercise = "Pull-ups";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2),
  ];

  assert.deepEqual(
    { ...assessmentFor(assess(sessions), exercise).proposedTarget },
    { weightKg: 1.25 }
  );
});

test("Week 3 deload logs do not count as progression exposures", () => {
  const exercise = "Incline dumbbell bench press";
  const weekOne = makeStrengthSession(exercise, "2025-01-02", 1);
  const deload = makeStrengthSession(exercise, "2025-01-16", 3);

  assert.equal(assessmentFor(assess([weekOne, deload], { currentWeek: 3 }), exercise).status, "insufficient");
});

test("Zone 2 progression requires easy pace and RPE and observes the duration cap", () => {
  const run = plan.days.find((day) => day.id === "run").run;
  const target = { ...run, minutes: 59 };
  const runSession = (date, week, pace = 300, rpe = 6) => ({
    id: `run-${date}`,
    date,
    dayType: "run",
    cycleNumber: 1,
    week,
    kneeSoreness: 0,
    tendonAlert: false,
    recoveryStatus: "good",
    createdAt: Date.parse(`${date}T12:00:00.000Z`),
    exercises: [],
    runPaceSecondsPerKm: pace,
    runDurationMinutes: 59,
    runTargetDurationMinutes: 59,
    runRpe: rpe,
    runTechniqueQuality: "good",
    runPainStatus: "none",
    modifications: [],
  });
  const assessments = assess(
    [runSession("2025-01-02", 1), runSession("2025-01-09", 2)],
    { activeTargets: { ...allTargets, [run.id]: target } }
  );
  const result = assessmentFor(assessments, "Easy aerobic run");

  assert.equal(result.status, "eligible");
  assert.deepEqual({ ...result.proposedTarget }, { minutes: 60 });
  assert.equal(assessmentFor(assess([
    runSession("2025-01-02", 1),
    runSession("2025-01-09", 2, 282),
  ]), "Easy aerobic run").status, "noProgression");
});

test("approval batches include only eligible targets and preserve the next-cycle effective date", () => {
  const first = "Incline dumbbell bench press";
  const second = "Chest-supported dumbbell row";
  const assessments = assess([
    makeStrengthSession(first, "2025-01-02", 1),
    makeStrengthSession(first, "2025-01-09", 2),
    makeStrengthSession(second, "2025-01-03", 1),
    makeStrengthSession(second, "2025-01-10", 2),
  ]);
  const batch = engine.createApprovalBatch(
    assessments,
    "batch-1",
    "2025-01-11T12:00:00.000Z",
    2
  );

  assert.equal(batch.length, 2);
  assert.ok(batch.every((entry) => entry.effectiveCycle === 2 && entry.batchId === "batch-1"));
  assert.ok(batch.every((entry) => !("sets" in entry.newTarget) && !("reps" in entry.newTarget)));
  assert.ok(batch.every((entry) => entry.performance.length === 2));
});

test("approved targets require new exposures after approval", () => {
  const exercise = "Incline dumbbell bench press";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2),
  ];
  const override = {
    exerciseId: plan.getBaselineId("push", exercise),
    approvedAt: "2025-01-08T00:00:00.000Z",
  };

  assert.equal(assessmentFor(assess(sessions, { prescriptionOverrides: [override] }), exercise).status, "insufficient");
});

test("an exercise cannot be approved twice for the same future cycle", () => {
  const exercise = "Incline dumbbell bench press";
  const sessions = [
    makeStrengthSession(exercise, "2025-01-02", 1),
    makeStrengthSession(exercise, "2025-01-09", 2),
  ];
  const override = {
    exerciseId: plan.getBaselineId("push", exercise),
    effectiveCycle: 2,
    approvedAt: "2025-01-08T00:00:00.000Z",
  };

  assert.equal(assessmentFor(assess(sessions, { prescriptionOverrides: [override] }), exercise).status, "noProgression");
});

test("storage keeps legacy records and round-trips quality, recovery, overrides, and permanent history", () => {
  const values = new Map();
  const context = vm.createContext({
    window: {},
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "storage.js"), "utf8"), context);
  const store = context.window.HobbylogStore;
  const legacySession = {
    id: "legacy",
    date: "2025-01-02",
    dayType: "push",
    cycleNumber: 1,
    week: 1,
    kneeSoreness: 0,
    exercises: [{ name: "Incline dumbbell bench press", sets: 3, reps: "10", weightKg: 15 }],
    runPaceSecondsPerKm: null,
    runDurationMinutes: null,
    modifications: [],
    tendonAlert: false,
  };
  const newSession = {
    ...legacySession,
    id: "new",
    date: "2025-01-09",
    recoveryStatus: "good",
    recoveryNotes: "Normal recovery",
    exercises: [{
      exerciseId: "push::incline-dumbbell-bench-press",
      name: "Incline dumbbell bench press",
      sets: 3,
      reps: "10",
      weightKg: 15,
      prescribedSets: 3,
      prescribedReps: "8–10",
      prescribedWeightKg: 15,
      rpe: 7,
      techniqueQuality: "good",
      painStatus: "none",
    }],
  };
  const historyEntry = {
    id: "history-1",
    batchId: "batch-1",
    exerciseId: "push::incline-dumbbell-bench-press",
    exerciseName: "Incline dumbbell bench press",
    dayType: "push",
    previousTarget: { weightKg: 15 },
    newTarget: { weightKg: 16 },
    approvedAt: "2025-01-10T12:00:00.000Z",
    effectiveCycle: 2,
    reason: "Two successful exposures.",
    performance: [{ date: "2025-01-09", rpe: 7 }],
  };
  const data = {
    settings: {
      progressionHistory: [historyEntry],
      activePrescriptionOverrides: [{
        id: "history-1",
        exerciseId: historyEntry.exerciseId,
        exerciseName: historyEntry.exerciseName,
        dayType: "push",
        target: { weightKg: 16 },
        effectiveCycle: 2,
        approvedAt: historyEntry.approvedAt,
        batchId: "batch-1",
        historyId: "history-1",
      }],
    },
    sessions: [legacySession, newSession],
    metrics: [],
  };

  store.saveTrainingData(data);
  const loaded = store.loadTrainingData();

  assert.equal(loaded.sessions.length, 2);
  assert.equal(loaded.sessions[0].exercises[0].rpe, undefined);
  assert.equal(loaded.sessions[1].exercises[0].rpe, 7);
  assert.equal(loaded.sessions[1].recoveryNotes, "Normal recovery");
  assert.equal(loaded.settings.activePrescriptionOverrides[0].effectiveCycle, 2);
  assert.equal(loaded.settings.progressionHistory[0].performance[0].date, "2025-01-09");
});
