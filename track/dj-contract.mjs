// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The bounded pre-render window is shared by the planner and the audio transport.
export const maxTransitionSeconds = 30;

export function isTransitionPlan(plan) {
  return plan?.version === 1 && ['cut', 'blend', 'echo'].includes(plan.strategy) &&
    [plan.at, plan.incomingAt].every(n => Number.isFinite(n) && n >= 0) &&
    Number.isFinite(plan.duration) && plan.duration > 0 && plan.duration <= maxTransitionSeconds &&
    [plan.outgoingBpm, plan.incomingBpm].every(bpm => Number.isFinite(bpm) && bpm >= 20 && bpm <= 300);
}
