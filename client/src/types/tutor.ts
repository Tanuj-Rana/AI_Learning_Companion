export type CheckpointValue = boolean | null;

export interface AssessmentCheckpoints {
  sorted_input: CheckpointValue;
  midpoint_calculation: CheckpointValue;
  discarded_half_reasoning: CheckpointValue;
  boundary_updates: CheckpointValue;
  termination: CheckpointValue;
}

export type AssessmentStatus =
  | 'correct'
  | 'partially_correct'
  | 'incorrect'
  | 'insufficient'
  | 'not_assessed';

export interface TutorAssessment {
  status: AssessmentStatus;
  checkpoints: AssessmentCheckpoints;
  evidence: string[];
  gaps: string[];
}

export type TutorAction =
  | 'clarification'
  | 'hint'
  | 'redirect'
  | 'solution'
  | 'summary';

export type SummaryLabel =
  | 'Demonstrated Understanding'
  | 'Developing'
  | 'Getting Started';

export interface TutorStructuredOutput {
  inputType:
    | 'attempt'
    | 'show_solution'
    | 'empty'
    | 'off_topic'
    | 'prompt_injection'
    | 'unsupported';
  assessment: TutorAssessment;
  tutorAction: TutorAction;
  message: string;
  hintLevel: number;
  summaryLabel: SummaryLabel | null;
  nextStep: string | null;
}

export interface TutorHistoryEntry {
  turn: number;
  role: 'learner' | 'tutor';
  content: string;
  action?: TutorAction | 'show_solution';
}

export type SessionStatus = 'active' | 'completed';

export type CompletionReason =
  | 'solved'
  | 'show_solution'
  | 'max_turns_solution'
  | 'max_turns_closed';

export interface TutorSessionState {
  sessionId: string;
  turnCount: number;
  maxTurns: number;
  hintsUsed: number;
  maxHints: number;
  clarificationUsed: boolean;
  maxClarifications: number;
  status: SessionStatus;
  completionReason: CompletionReason | null;
  history: TutorHistoryEntry[];
  latestAssessment: TutorAssessment | null;
  latestTutorResponse: TutorStructuredOutput | null;
}
