// An assignment's phase as the console counts it, from the engine's state.

import { penaltyRate } from './policy';
import type { Assignment, AssignmentState } from './types';

/**
 * The step an assignment is on (decision 0037): one Marking step from the due date until
 * marks are returned, while late work still arrives in its first part (`late_window`); a
 * blocked hand out is still forming teams.
 */
export type Phase = 'declared' | 'teams_forming' | 'open' | 'marking' | 'returned';

const PHASE: Record<AssignmentState, Phase> = {
  declared: 'declared', teams_forming: 'teams_forming', blocked: 'teams_forming', open: 'open',
  late_window: 'marking', marking: 'marking', returned: 'returned',
};

export const phaseOf = (a: Pick<Assignment, 'state'>): Phase => PHASE[a.state];

/** Whether an assignment's due date has passed, by the engine's state. */
export const pastDue = (a: Pick<Assignment, 'state'>): boolean => phaseOf(a) === 'marking' || phaseOf(a) === 'returned';

/** Whether the assignment is done in teams (the engine reports a team count only then). */
export const isGroup = (a: Pick<Assignment, 'teams'>): boolean => a.teams !== null && a.teams !== undefined;

/** The late penalty the marks grid applies: the assignment's effective `late_penalty_per_day` as status states it (`status_json.run_settings`). */
export const penaltyOf = (a: Pick<Assignment, 'settings'>): number | null => penaltyRate(a.settings?.late_penalty_per_day?.value);

/** Submissions so far; a gradebook that does not say counts none. */
export const submissionsOf = (a: Pick<Assignment, 'submissions'>): number => a.submissions ?? 0;
