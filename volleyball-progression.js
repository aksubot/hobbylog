(() => {
  const plan = window.VolleyballTrainingPlan;
  const statusLabels = {
    eligible: "Eligible for review",
    insufficient: "Not enough data",
    blockedKnee: "Blocked by knee restriction",
    blockedTechnique: "Blocked by technique concern",
    noProgression: "No progression recommended",
  };
  const kneePainStatuses = new Set(["knee", "swelling", "instability", "worsening"]);

  function cycleNumberForDate(date, cycleStartDate) {
    if (!date || !cycleStartDate) return null;
    const parse = (value) => {
      const [year, month, day] = value.split("-").map(Number);
      return Date.UTC(year, month - 1, day);
    };
    return Math.max(0, Math.floor((parse(date) - parse(cycleStartDate)) / 86_400_000 / 21)) + 1;
  }

  function repCeiling(value) {
    const match = /(\d+)(?:[–-](\d+))?/.exec(String(value ?? ""));
    if (!match) return null;
    return Number(match[2] || match[1]);
  }

  function isAfterLatestApproval(session, approvedAt) {
    if (!approvedAt) return true;
    const approvedTimestamp = Date.parse(approvedAt);
    if (Number.isFinite(session.createdAt) && Number.isFinite(approvedTimestamp)) {
      return session.createdAt > approvedTimestamp;
    }
    return session.date > approvedAt.slice(0, 10);
  }

  function getAttempt(session, exercise, day, exerciseId, isRun) {
    if (isRun) {
      if (session.dayType !== "run") return null;
      return {
        session,
        target: session.runTargetDurationMinutes,
        actual: session.runDurationMinutes,
        pace: session.runPaceSecondsPerKm,
        rpe: session.runRpe,
        techniqueQuality: session.runTechniqueQuality,
        painStatus: session.runPainStatus,
      };
    }
    if (session.dayType !== day.id) return null;
    const logged = session.exercises.find((entry) =>
      entry.exerciseId === exerciseId || (!entry.exerciseId && entry.name === exercise.name)
    );
    if (!logged) return null;
    return { session, logged };
  }

  function summarizeAttempt(attempt, isRun) {
    const { session } = attempt;
    if (isRun) {
      return {
        sessionId: session.id,
        date: session.date,
        week: session.week,
        durationMinutes: session.runDurationMinutes ?? null,
        targetDurationMinutes: session.runTargetDurationMinutes ?? null,
        paceSecondsPerKm: session.runPaceSecondsPerKm ?? null,
        rpe: session.runRpe ?? null,
        techniqueQuality: session.runTechniqueQuality ?? null,
        painStatus: session.runPainStatus ?? null,
        recoveryStatus: session.recoveryStatus ?? null,
        kneeSoreness: session.kneeSoreness,
      };
    }
    const { logged } = attempt;
    return {
      sessionId: session.id,
      date: session.date,
      week: session.week,
      sets: logged.sets ?? null,
      prescribedSets: logged.prescribedSets ?? null,
      reps: logged.reps ?? null,
      prescribedReps: logged.prescribedReps ?? null,
      weightKg: logged.weightKg ?? null,
      prescribedWeightKg: logged.prescribedWeightKg ?? null,
      rpe: logged.rpe ?? null,
      techniqueQuality: logged.techniqueQuality ?? null,
      painStatus: logged.painStatus ?? null,
      recoveryStatus: session.recoveryStatus ?? null,
      kneeSoreness: session.kneeSoreness,
    };
  }

  function checkAttempt(attempt, options) {
    const { isRun, kneeSensitive, target, exercise } = options;
    const { session } = attempt;
    const kneeRestricted = kneeSensitive && (session.kneeSoreness > 2 || session.tendonAlert);
    if (kneeRestricted) {
      return { success: false, status: "blockedKnee", reason: "Knee soreness exceeded 2/10 or the tendon recovery alert was active." };
    }

    if (isRun) {
      if (!Number.isFinite(session.runTargetDurationMinutes) ||
          !Number.isFinite(session.runDurationMinutes) ||
          !Number.isInteger(session.runRpe) ||
          !session.runTechniqueQuality ||
          !session.runPainStatus ||
          !session.recoveryStatus) {
        return { success: false, status: "insufficient", reason: "Run duration, RPE, technique, pain status, or recovery data is missing." };
      }
      if (session.runPainStatus !== "none") {
        return {
          success: false,
          status: kneePainStatuses.has(session.runPainStatus) ? "blockedKnee" : "noProgression",
          reason: `Run discomfort or symptom recorded: ${session.runPainStatus}.`,
        };
      }
      if (session.runTechniqueQuality !== "good") {
        return { success: false, status: "blockedTechnique", reason: "Run technique or comfort was marked as a concern." };
      }
      if (session.recoveryStatus !== "good") {
        return { success: false, status: "noProgression", reason: "Recovery was not marked good." };
      }
      if (session.runRpe > 6) {
        return { success: false, status: "noProgression", reason: "Run RPE was above 6; faster or harder running is not rewarded." };
      }
      if (session.runDurationMinutes < session.runTargetDurationMinutes) {
        return { success: false, status: "noProgression", reason: "The prescribed run duration was not completed." };
      }
      if (!Number.isInteger(session.runPaceSecondsPerKm) ||
          session.runPaceSecondsPerKm < 290 ||
          session.runPaceSecondsPerKm > 315) {
        return { success: false, status: "noProgression", reason: "Pace was outside the existing 4:50–5:15 min/km target." };
      }
      return { success: true };
    }

    const { logged } = attempt;
    if (!Number.isInteger(logged.rpe) ||
        !logged.techniqueQuality ||
        !logged.painStatus ||
        !session.recoveryStatus ||
        !Number.isInteger(logged.sets) ||
        !Number.isFinite(Number(logged.reps))) {
      return { success: false, status: "insufficient", reason: "Completed sets/reps, RPE, technique, pain, or recovery data is missing." };
    }
    if (logged.painStatus !== "none") {
      return {
        success: false,
        status: kneePainStatuses.has(logged.painStatus) ? "blockedKnee" : "noProgression",
        reason: `Pain or symptom recorded: ${logged.painStatus}.`,
      };
    }
    if (logged.techniqueQuality !== "good") {
      return { success: false, status: "blockedTechnique", reason: "Technique was marked as a breakdown or concern." };
    }
    if (session.recoveryStatus !== "good") {
      return { success: false, status: "noProgression", reason: "Recovery was not marked good." };
    }
    if (logged.rpe > 8) {
      return { success: false, status: "noProgression", reason: `RPE ${logged.rpe} was above the progression limit of 8.` };
    }

    const prescribedSets = logged.prescribedSets ?? target.sets;
    const prescribedReps = logged.prescribedReps ?? target.reps;
    const prescribedWeight = logged.prescribedWeightKg ?? target.weightKg;
    const requiredReps = repCeiling(prescribedReps);
    if (!Number.isInteger(prescribedSets) ||
        requiredReps === null ||
        logged.sets < prescribedSets ||
        Number(logged.reps) < requiredReps) {
      return { success: false, status: "noProgression", reason: "All prescribed sets and the top of the prescribed rep range were not completed." };
    }
    if ((prescribedWeight !== null && logged.weightKg !== prescribedWeight) ||
        (prescribedWeight === null && logged.weightKg !== null && logged.weightKg > 0)) {
      return { success: false, status: "noProgression", reason: "The logged load did not match the prescribed load." };
    }
    return { success: true };
  }

  function getProposedTarget(exercise, target, rule, isRun) {
    if (isRun) {
      if (!Number.isFinite(target.minutes) || target.minutes >= 60) return null;
      return { minutes: Math.min(60, target.minutes + 2) };
    }
    if (rule === "heavy-lower" && Number.isFinite(target.weightKg)) {
      return { weightKg: target.weightKg + 2.5 };
    }
    if (rule === "upper-weighted" && Number.isFinite(target.weightKg)) {
      return { weightKg: target.weightKg + (target.equipment === "dumbbell" ? 1 : 2.5) };
    }
    if (rule === "bodyweight-reps" &&
        /\bpull[- ]?ups?\b/i.test(exercise.name) &&
        target.weightKg === null) {
      return { weightKg: 1.25 };
    }
    return null;
  }

  function describePerformance(performance, isRun) {
    return performance.map((entry) => isRun
      ? `${entry.date}: ${entry.durationMinutes}/${entry.targetDurationMinutes} min @ RPE ${entry.rpe}, ${entry.techniqueQuality} technique, ${entry.painStatus} pain, ${entry.recoveryStatus} recovery`
      : `${entry.date}: ${entry.sets}/${entry.prescribedSets} sets × ${entry.reps}/${entry.prescribedReps} reps @ ${entry.weightKg === null ? "bodyweight" : `${entry.weightKg} kg`}, RPE ${entry.rpe}, ${entry.techniqueQuality} technique, ${entry.painStatus} pain, ${entry.recoveryStatus} recovery`
    ).join("; ");
  }

  function assessExercise(options) {
    const {
      day,
      exercise,
      target,
      sessions,
      cycleNumber,
      currentWeek,
      cycleStartDate,
      kneeRestriction,
      progressionBlocks,
      progressionHistory,
      prescriptionOverrides = [],
      isRun = false,
    } = options;
    const exerciseId = isRun ? exercise.id : plan.getBaselineId(day.id, exercise.name);
    const weightedPullUp = /\bpull[- ]?ups?\b/i.test(exercise.name) && Number.isFinite(target.weightKg) && target.weightKg > 0;
    const rule = isRun
      ? "steady-state"
      : weightedPullUp ? "upper-weighted" : plan.classifyProgression(exercise);
    const proposedTarget = getProposedTarget(exercise, target, rule, isRun);
    const kneeSensitive = isRun || day.category === "jump" || day.category === "leg";
    const activeBlock = progressionBlocks.find((entry) => entry.exerciseId === exerciseId && entry.active);
    const futurePrescription = prescriptionOverrides.find((entry) =>
      entry.exerciseId === exerciseId && entry.effectiveCycle > cycleNumber
    );
    const latestApproval = [...progressionHistory, ...prescriptionOverrides]
      .filter((entry) => entry.exerciseId === exerciseId)
      .sort((first, second) => second.approvedAt.localeCompare(first.approvedAt))[0];
    const clearedBlock = progressionBlocks
      .filter((entry) => entry.exerciseId === exerciseId && entry.clearedAt)
      .sort((first, second) => second.clearedAt.localeCompare(first.clearedAt))[0];
    const evidenceCutoff = [
      latestApproval?.approvedAt,
      clearedBlock?.clearedAt,
      kneeSensitive ? kneeRestriction.clearedAt : null,
    ].filter(Boolean).sort().at(-1);
    const eligibleSessions = sessions
      .filter((session) =>
        session.dayType === day.id &&
        (session.cycleNumber ?? cycleNumberForDate(session.date, cycleStartDate)) === cycleNumber &&
        session.week < 3 &&
        isAfterLatestApproval(session, evidenceCutoff)
      )
      .sort((first, second) => first.date.localeCompare(second.date) ||
        (first.createdAt || 0) - (second.createdAt || 0));
    const uniqueDates = new Map();
    for (const session of eligibleSessions) uniqueDates.set(session.date, session);
    const attempts = [...uniqueDates.values()]
      .map((session) => getAttempt(session, exercise, day, exerciseId, isRun))
      .filter(Boolean)
      .slice(-2);
    const performance = attempts.map((attempt) => summarizeAttempt(attempt, isRun));
    const base = {
      exerciseId,
      exerciseName: exercise.name,
      dayType: day.id,
      rule,
      currentTarget: isRun ? { minutes: target.minutes } : { weightKg: target.weightKg },
      proposedTarget: null,
      performance,
      performanceSummary: describePerformance(performance, isRun),
    };

    if (kneeSensitive && kneeRestriction.active) {
      return { ...base, status: "blockedKnee", reason: kneeRestriction.reason || "A knee safety restriction is active." };
    }
    if (activeBlock) {
      return { ...base, status: "blockedTechnique", reason: activeBlock.reason };
    }
    if (futurePrescription) {
      return {
        ...base,
        status: "noProgression",
        reason: `A change is already approved for Cycle ${futurePrescription.effectiveCycle}; this exercise cannot be approved twice for the same future cycle.`,
      };
    }
    if (!proposedTarget) {
      return {
        ...base,
        status: "noProgression",
        reason: "No supported weight or duration target is available; prescribed sets, reps, exercise selection, and pace remain unchanged.",
      };
    }
    if (currentWeek === 1) {
      return {
        ...base,
        status: "insufficient",
        reason: "Week 1 is for baseline data. Progression review opens in Week 2 after additional exposures.",
      };
    }
    if (attempts.length < 2) {
      return {
        ...base,
        status: "insufficient",
        reason: attempts.length === 1
          ? "Only one exposure is recorded; two successful exposures are required."
          : "Not enough data to calculate a safe progression proposal.",
      };
    }

    const checked = attempts.map((attempt) => ({
      attempt,
      result: checkAttempt(attempt, { isRun, kneeSensitive, target, exercise }),
    }));
    const failed = checked.find(({ result }) => !result.success);
    if (failed) {
      return {
        ...base,
        status: failed.result.status,
        reason: failed.result.reason,
      };
    }
    return {
      ...base,
      status: "eligible",
      proposedTarget,
      reason: `Two consecutive prescribed exposures were completed with appropriate RPE, good technique, no reported pain, and good recovery. The change is for Cycle ${cycleNumber + 1}; no sets, reps, exercise selection, or pace target will change.`,
    };
  }

  function getProgressionAssessments(options) {
    const {
      days = plan.days,
      activeTargets,
      sessions = [],
      cycleNumber,
      currentWeek,
      cycleStartDate,
      kneeRestriction = { active: false, reason: "" },
      progressionBlocks = [],
      progressionHistory = [],
      prescriptionOverrides = [],
    } = options;
    return days
      .filter((day) => day.id !== "rest")
      .flatMap((day) => {
        if (day.run) {
          const target = activeTargets[day.run.id] || day.run;
          return [assessExercise({
            day,
            exercise: day.run,
            target,
            sessions,
            cycleNumber,
            currentWeek,
            cycleStartDate,
            kneeRestriction,
            progressionBlocks,
            progressionHistory,
            prescriptionOverrides,
            isRun: true,
          })];
        }
        return day.exercises.map((exercise) => {
          const exerciseId = plan.getBaselineId(day.id, exercise.name);
          const target = activeTargets[exerciseId] || exercise;
          return assessExercise({
            day,
            exercise,
            target,
            sessions,
            cycleNumber,
            currentWeek,
            cycleStartDate,
            kneeRestriction,
            progressionBlocks,
            progressionHistory,
            prescriptionOverrides,
          });
        });
      });
  }

  function createApprovalBatch(assessments, batchId, approvedAt, effectiveCycle) {
    return assessments
      .filter((assessment) => assessment.status === "eligible" && assessment.proposedTarget)
      .map((assessment) => ({
        id: `${batchId}-${assessment.exerciseId.replace(/[^a-z0-9]+/gi, "-")}`,
        batchId,
        exerciseId: assessment.exerciseId,
        exerciseName: assessment.exerciseName,
        dayType: assessment.dayType,
        previousTarget: assessment.currentTarget,
        newTarget: assessment.proposedTarget,
        approvedAt,
        effectiveCycle,
        reason: assessment.reason,
        performance: assessment.performance,
      }));
  }

  window.VolleyballProgressionEngine = {
    statusLabels,
    getProgressionAssessments,
    createApprovalBatch,
  };
})();
