export const SETUP_STEPS = ["currency", "stages", "team", "data"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type MarkedSetupSteps = Partial<Record<SetupStep, true>>;
