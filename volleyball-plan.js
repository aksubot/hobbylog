(() => {
  const profile = {
    age: 15,
    sex: "Male",
    heightCm: 176,
    weightKg: 68,
    sport: "Volleyball",
    netHeightCm: 235,
    approachReachNote: "Slightly over elbow mark; log an exact reach when measured.",
    goals: ["Vertical jump", "Upper-body hypertrophy", "Hybrid endurance", "Knee and patellar tendon health"],
    nutrition: { proteinMinG: 120, proteinMaxG: 145, caloriesMin: 2700, caloriesMax: 3000 },
  };

  const days = [
    {
      id: "jump-strength",
      title: "Max jump power + lower-body strength",
      kind: "Jump + legs",
      category: "jump",
      emoji: "⚡",
      warmup: "10 min: 3 min easy bike/jog, leg swings, ankle rocks, 2×5 low pogo hops, 2×3 sub-max approach jumps.",
      exercises: [
        { name: "Approach vertical jumps", sets: 4, reps: "3", weightKg: null, restSeconds: 180, rpe: null, note: "Max intent while fresh; target 1–2 cm above the elbow mark on a 235 cm net.", impact: true, primary: false },
        { name: "Box jumps (step down)", sets: 3, reps: "4", weightKg: null, restSeconds: 150, rpe: null, note: "Land softly in a quarter squat; step down, never jump down.", impact: true, primary: false },
        { name: "Back squat", sets: 3, reps: "5", weightKg: 75, restSeconds: 150, rpe: "7–8", note: "Use a coach-supervised, technically sound load.", linear: "squat", primary: true },
        { name: "Bulgarian split squats", sets: 3, reps: "8/leg", weightKg: 11, equipment: "dumbbell", restSeconds: 90, rpe: null, note: "10–12 kg total; keep shin mostly vertical.", primary: false },
        { name: "Isometric wall sit", sets: 2, reps: "45 sec", weightKg: null, restSeconds: 60, rpe: null, note: "Bodyweight, comfortable 60–75° knee bend; stop if painful.", primary: false },
      ],
      soreAlternatives: ["Easy stationary bike", "Upper-body mobility", "Pain-free wall sit only if cleared and comfortable"],
    },
    {
      id: "push",
      title: "Push hypertrophy + volleyball core",
      kind: "Upper body",
      category: "upper",
      emoji: "🏋️",
      exercises: [
        { name: "Incline dumbbell bench press", sets: 3, reps: "8–10", weightKg: 15, restSeconds: 120, rpe: "8", note: "14–16 kg each hand.", primary: true, addSetInWeek2: true, doubleProgression: true },
        { name: "Seated dumbbell overhead press", sets: 3, reps: "8–10", weightKg: 11, restSeconds: 90, rpe: "8", note: "10–12 kg each hand.", primary: false, doubleProgression: true },
        { name: "Dumbbell lateral raises", sets: 4, reps: "12–15", weightKg: 6, restSeconds: 60, rpe: "8–9", note: "5–7 kg each hand.", primary: false, doubleProgression: true },
        { name: "Overhead rope triceps extensions", sets: 3, reps: "10–12", weightKg: null, restSeconds: 60, rpe: "8", note: "", primary: false, doubleProgression: true },
        { name: "Hanging knee/leg raises", sets: 3, reps: "10–12", weightKg: null, tags: ["core"], restSeconds: 60, rpe: null, note: "", primary: false, doubleProgression: true },
        { name: "Pallof press", sets: 3, reps: "10/side", weightKg: null, tags: ["core"], restSeconds: 45, rpe: null, note: "Anti-rotation core.", primary: false, doubleProgression: true },
      ],
    },
    {
      id: "run",
      title: "Hybrid run 1 · Zone 2",
      kind: "Run",
      category: "run",
      emoji: "🏃",
      run: { id: "run::easy-zone-2", name: "Easy aerobic run", progressionRule: "steady-state", minutes: 30, paceMinSeconds: 290, paceMaxSeconds: 315, heartRate: "about 135–155 bpm", note: "Conversational pace; prefer grass or track over concrete." },
      exercises: [],
      soreAlternatives: ["Easy stationary cycling", "Upper-body or mobility session"],
    },
    {
      id: "practice",
      title: "Volleyball practice",
      kind: "Court practice",
      category: "jump",
      emoji: "🏐",
      exercises: [{ name: "Team volleyball practice", sets: 1, reps: "Duration as coached", weightKg: null, restSeconds: null, rpe: null, note: "Counts as reactive jumping and court agility.", impact: true, primary: false }],
      soreAlternatives: ["Skip jumping practice; tell your coach/guardian and choose rest or gentle mobility"],
    },
    {
      id: "pull",
      title: "Pull hypertrophy + hitting shoulder durability",
      kind: "Upper body",
      category: "upper",
      emoji: "🏋️",
      exercises: [
        { name: "Pull-ups", sets: 3, reps: "6–8", weightKg: null, tags: ["bodyweight"], restSeconds: 120, rpe: "8", note: "Bodyweight; stop 1–2 reps before failure.", primary: true, doubleProgression: true },
        { name: "Chest-supported dumbbell row", sets: 3, reps: "8–10", weightKg: 15, restSeconds: 90, rpe: "8", note: "14–16 kg each hand.", primary: true, addSetInWeek2: true, doubleProgression: true },
        { name: "Face pulls", sets: 3, reps: "15", weightKg: null, restSeconds: 60, rpe: "7", note: "Focus on external rotation.", primary: false, doubleProgression: true },
        { name: "Incline dumbbell bicep curls", sets: 3, reps: "10–12", weightKg: 9, restSeconds: 60, rpe: "8", note: "8–10 kg each hand.", primary: false, doubleProgression: true },
        { name: "Rear delt flyes", sets: 3, reps: "12–15", weightKg: 5, equipment: "dumbbell", restSeconds: 60, rpe: "8", note: "4–6 kg each hand.", primary: false, doubleProgression: true },
      ],
    },
    {
      id: "posterior",
      title: "Posterior-chain strength",
      kind: "Legs",
      category: "leg",
      emoji: "🏋️",
      exercises: [
        { name: "Romanian deadlifts", sets: 3, reps: "6–8", weightKg: 60, restSeconds: 150, rpe: "7–8", note: "Use a coach-supervised, technically sound load.", linear: "rdl", primary: true },
        { name: "Seated/lying hamstring curls", sets: 3, reps: "10–12", weightKg: null, restSeconds: 90, rpe: "8", note: "", primary: false, doubleProgression: true },
        { name: "Standing calf raises", sets: 4, reps: "10–12", weightKg: 35, restSeconds: 60, rpe: null, note: "30–40 kg; 2-sec pause at the bottom.", primary: false, doubleProgression: true },
      ],
      optionalConditioning: "15–20 min easy stationary bike or incline walk; skip if legs feel fatigued.",
      soreAlternatives: ["Easy stationary bike", "Upper-body mobility"],
    },
    {
      id: "rest",
      title: "Complete rest + mobility",
      kind: "Rest",
      category: "rest",
      emoji: "🌿",
      exercises: [],
    },
  ];

  const weekNames = ["Baseline", "Overload", "Peak & tendon deload"];
  const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  function getBaselineId(dayId, exerciseName) {
    const slug = exerciseName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return `${dayId}::${slug}`;
  }

  function classifyProgression(exercise) {
    const name = exercise.name.toLowerCase();
    if (/\bsplit squats?\b/.test(name)) {
      return Number.isFinite(exercise.weightKg) ? "upper-weighted" : "bodyweight-reps";
    }
    if (/\b(squats?|deadlifts?|leg presses?)\b/.test(name)) return "heavy-lower";
    if (exercise.tags?.includes("core")) return "core-reps";
    if (/\b(jumps?|plyometrics?|pogo hops?)\b/.test(name)) return "explosive-reps";
    if (exercise.tags?.includes("bodyweight")) return "bodyweight-reps";
    if (/\bcalf\b/.test(name)) return "none";
    if (
      Number.isFinite(exercise.weightKg) &&
      /\b(press(?:es)?|rows?|cleans?|curls?|raises?|flyes|weighted pull[- ]?ups?)\b/.test(name)
    ) return "upper-weighted";
    if (Number.isFinite(exercise.minutes)) return "steady-state";
    if (Number.isFinite(exercise.rounds)) return "interval";
    return "none";
  }

  function getBaselineTemplates() {
    const baselines = days.flatMap((day) => day.exercises.map((exercise) => ({
      id: getBaselineId(day.id, exercise.name),
      name: exercise.name,
      dayType: day.id,
      progressionRule: classifyProgression(exercise),
      equipment: exercise.equipment || (/\bdumbbell\b/i.test(exercise.name) ? "dumbbell" : "other"),
      sets: exercise.sets,
      reps: exercise.reps,
      weightKg: exercise.weightKg,
      heightCm: null,
      minutes: null,
      rounds: null,
      capturedFromLog: false,
    })));
    baselines.push({
      id: days.find((day) => day.id === "run").run.id,
      name: days.find((day) => day.id === "run").run.name,
      dayType: "run",
      progressionRule: "steady-state",
      equipment: "none",
      sets: null,
      reps: null,
      weightKg: null,
      heightCm: null,
      minutes: days.find((day) => day.id === "run").run.minutes,
      rounds: null,
      capturedFromLog: false,
    });
    return baselines;
  }

  function incrementReps(value, amount) {
    const match = /^(\d+)(?:[–-](\d+))?((?:\/(?:leg|side))?)$/.exec(value || "");
    if (!match) return value;
    const low = Number(match[1]) + amount;
    const high = match[2] ? Number(match[2]) + amount : null;
    return `${high ? `${low}–${high}` : low}${match[3]}`;
  }

  function getProgressedBaseline(baseline, completedProgressions) {
    const result = { ...baseline };
    for (let step = 0; step < completedProgressions; step += 1) {
      if (result.progressionRule === "heavy-lower" && result.weightKg !== null) {
        result.weightKg += 5;
      } else if (result.progressionRule === "upper-weighted" && result.weightKg !== null) {
        result.weightKg += result.equipment === "dumbbell" ? 2 : 2.5;
      } else if (result.progressionRule === "core-reps") {
        result.reps = incrementReps(result.reps, 2);
      } else if (result.progressionRule === "bodyweight-reps" || result.progressionRule === "explosive-reps") {
        if (result.heightCm !== null) result.heightCm += 5;
        else result.reps = incrementReps(result.reps, 1);
      } else if (result.progressionRule === "steady-state" && result.minutes !== null) {
        result.minutes = Math.min(60, result.minutes + 5);
      } else if (result.progressionRule === "interval" && result.rounds !== null) {
        result.rounds = Math.min(10, result.rounds + 1);
      }
    }
    return result;
  }

  function getProgressionTargets(baselines, completedProgressions) {
    return Object.fromEntries(baselines.map((baseline) => [
      baseline.id,
      getProgressedBaseline(baseline, completedProgressions),
    ]));
  }

  function getProgressionProposals(baselines, completedProgressions) {
    return baselines
      .filter((baseline) => baseline.progressionRule !== "none")
      .map((baseline) => ({
        baseline,
        proposed: getProgressedBaseline(baseline, completedProgressions + 1),
      }));
  }

  function getExercisePlan(exercise, week, week1Log = null, cycleBaseline = null) {
    const base = cycleBaseline || exercise;
    let sets = week1Log?.sets ?? base.sets;
    let reps = base.reps;
    let weightKg = week1Log?.weightKg ?? base.weightKg;

    if (week === 2) {
      if (exercise.linear === "squat" || exercise.linear === "rdl") weightKg += 2.5;
      if (exercise.doubleProgression) {
        if (exercise.addSetInWeek2) sets += 1;
        const loggedReps = Number(week1Log?.reps);
        reps = Number.isInteger(loggedReps) && loggedReps >= 0
          ? `${loggedReps + 1}–${loggedReps + 2}`
          : addReps(reps, 2);
      }
    } else if (week === 3) {
      const overload = getExercisePlan(exercise, 2, week1Log, cycleBaseline);
      sets = Math.max(2, Math.floor(overload.sets * 0.67));
      reps = overload.reps;
      weightKg = overload.weightKg;
    }

    return { ...exercise, sets, reps, weightKg };
  }

  function findWeek1ExerciseLog(sessions, dayId, exerciseName, beforeDate = "9999-12-31", afterDate = "0000-01-01") {
    const matchingSessions = [...sessions]
      .filter((session) => session.dayType === dayId && session.week === 1 && session.date <= beforeDate && session.date >= afterDate)
      .sort((first, second) => second.date.localeCompare(first.date));
    for (const session of matchingSessions) {
      const exercise = session.exercises.find((entry) => entry.name === exerciseName && entry.sets !== null);
      if (exercise) return exercise;
    }
    return null;
  }

  function addReps(range, increment) {
    const match = /^(\d+)(?:[–-](\d+))?$/.exec(range);
    if (!match) return range;
    const first = Number(match[1]) + increment;
    const last = match[2] ? Number(match[2]) + increment : null;
    return last ? `${first}–${last}` : String(first);
  }

  function getSchedule(frequency, practiceDay) {
    if (frequency === 3) {
      return [
        { day: "Monday", items: ["push"], detail: "Upper body" },
        { day: "Tuesday", items: ["practice"], detail: "Court practice" },
        { day: "Wednesday", items: ["run", "pull"], detail: "Easy run + upper body" },
        { day: "Thursday", items: ["practice"], detail: "Court practice" },
        { day: "Friday", items: ["practice"], detail: "Court practice" },
        { day: "Saturday", items: ["jump-strength", "posterior"], detail: "Consolidated lower-body session · no gym plyometrics" },
        { day: "Sunday", items: ["rest"], detail: "Complete rest" },
      ];
    }

    const practiceIndex = { tue: 1, thu: 3, fri: 4 }[practiceDay];
    if (practiceIndex === undefined) throw new Error("Choose Tuesday, Thursday, or Friday for volleyball practice.");
    const assignment = Array(7).fill(null);
    assignment[6] = ["rest"];
    assignment[practiceIndex] = ["practice"];

    const lowerDays = practiceDay === "tue" ? [2, 5] : practiceDay === "thu" ? [0, 5] : [0, 2];
    assignment[lowerDays[0]] = ["jump-strength"];
    assignment[lowerDays[1]] = ["posterior"];

    const upperDays = practiceDay === "tue" ? [0, 3] : practiceDay === "thu" ? [1, 2] : [1, 3];
    assignment[upperDays[0]] = ["push"];
    assignment[upperDays[1]] = ["pull"];
    const runDay = assignment.findIndex((items, index) => !items && index !== 6);
    assignment[runDay] = ["run"];

    return assignment.map((items, index) => ({
      day: weekdays[index],
      items: items || ["rest"],
      detail: (items || ["rest"]).map((id) => days.find((item) => item.id === id).kind).join(" + "),
    }));
  }

  function getEffectiveSession(day, soreness, frequency, week, sessionLogs = [], beforeDate = "9999-12-31", cycleStartDate = "0000-01-01", progressionTargets = {}) {
    const disableGymPlyometrics = frequency === 3 && (day.id === "jump-strength" || day.id === "posterior");
    const planned = day.exercises.map((exercise) => getExercisePlan(
      exercise,
      week,
      findWeek1ExerciseLog(sessionLogs, day.id, exercise.name, beforeDate, cycleStartDate),
      progressionTargets[getBaselineId(day.id, exercise.name)]
    ));
    if (soreness <= 2 || day.category === "upper") {
      return {
        exercises: planned.filter((exercise) => !(disableGymPlyometrics && exercise.impact)),
        modifications: disableGymPlyometrics ? ["Gym plyometrics removed; volleyball practice supplies jump volume."] : [],
        tendonAlert: false,
        run: day.run
          ? {
              ...day.run,
              minutes: Math.min(60, (progressionTargets[day.run.id]?.minutes ?? day.run.minutes) + (week === 2 ? 5 : 0)),
            }
          : null,
        optionalConditioning: week === 3 ? null : day.optionalConditioning || null,
        warmup: frequency === 3 && day.id === "jump-strength"
          ? "10 min: 3 min easy bike, leg swings, ankle rocks, and gentle dynamic mobility; skip pogo hops and approach jumps because court practice supplies jump volume."
          : day.warmup || null,
      };
    }

    const alternatives = (day.soreAlternatives || ["Upper-body and mobility session"]).map((name) => ({
      name,
      sets: null,
      reps: "Easy, comfortable effort",
      weightKg: null,
      restSeconds: null,
      rpe: null,
      note: "Stop if discomfort increases; check with a coach, parent/guardian, or clinician.",
      primary: false,
    }));
    return {
      exercises: alternatives,
      modifications: ["Planned jumps, running, and leg exercises are replaced due to knee soreness above 2/10."],
      tendonAlert: true,
      run: null,
      optionalConditioning: null,
      warmup: null,
    };
  }

  window.VolleyballTrainingPlan = {
    profile,
    days,
    weekNames,
    weekdays,
    getExercisePlan,
    getBaselineId,
    classifyProgression,
    getBaselineTemplates,
    getProgressedBaseline,
    getProgressionTargets,
    getProgressionProposals,
    findWeek1ExerciseLog,
    getSchedule,
    getEffectiveSession,
  };
})();
