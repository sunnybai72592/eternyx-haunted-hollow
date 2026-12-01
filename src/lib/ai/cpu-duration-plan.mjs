export const cpuVideoDurations = [16, 30, 60];

export function readCpuDurationPlan(text) {
  const plan = JSON.parse(text);
  const fields = ["camera_strength", "motion_plan", "seconds", "subjects"];
  if (!plan || typeof plan !== "object" || Object.keys(plan).sort().join(",") !== fields.join(",") ||
      !cpuVideoDurations.includes(plan.seconds) || !Array.isArray(plan.subjects) ||
      plan.subjects.length < 1 || plan.subjects.length > 2 ||
      !Number.isFinite(plan.camera_strength) || plan.camera_strength < 0 || plan.camera_strength > 1 ||
      !plan.motion_plan || typeof plan.motion_plan !== "object" || Array.isArray(plan.motion_plan)) {
    throw new Error("Choose a V29 image animation plan.");
  }
  return plan;
}

export function durationPlanJson(plan, seconds) {
  if (!cpuVideoDurations.includes(seconds)) throw new Error("Unsupported duration.");
  return JSON.stringify({ ...plan, seconds }) + "\n";
}
