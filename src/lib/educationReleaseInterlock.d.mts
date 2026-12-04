export const EDUCATION_STAGING_URL: string;
export const EDUCATION_OFFLINE_URL: string;
export const EDUCATION_FLAGS: readonly string[];
export function educationProtectedTarget(url: unknown, key: unknown): "staging" | "offline" | "blocked";
export function assertEducationReleaseConfig(env: Record<string, string | undefined>): "dormant" | "staging" | "offline";
