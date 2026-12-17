// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {pickupLength} from './pickup.mjs';

// The bounded pre-render window is shared by the planner and the audio transport.
export const maxTransitionSeconds = 30;
// A late mix waits at most one more beat (3 s at 20 BPM). Reserve a
// second for the worker clock and scheduling. A pickup waits a full
// bar instead, but its two bars together last at most eight seconds.
export const maxDeckAhead = maxTransitionSeconds + 4;

export function isTransitionPlan(plan) {
  return plan?.version === 1 && (['cut', 'blend', 'echo'].includes(plan.strategy) ||
    (plan.strategy === 'pickup' && Number.isFinite(plan.barSeconds) && plan.duration <= 8 &&
      Math.abs(plan.barSeconds - 240 / plan.outgoingBpm) < 1e-6 &&
      Math.abs(plan.duration - 2 * plan.barSeconds) < 1e-6 &&
      Number.isInteger(plan.pickupBars) && plan.pickupBars === pickupLength(plan.outgoingBpm, plan.incomingBpm))) &&
    [plan.at, plan.incomingAt].every(n => Number.isFinite(n) && n >= 0) &&
    (plan.outgoingSeconds === undefined || (Number.isFinite(plan.outgoingSeconds) && plan.outgoingSeconds > 0)) &&
    Number.isFinite(plan.duration) && plan.duration > 0 && plan.duration <= maxTransitionSeconds &&
    [plan.outgoingBpm, plan.incomingBpm].every(bpm => Number.isFinite(bpm) && bpm >= 20 && bpm <= 300);
}
