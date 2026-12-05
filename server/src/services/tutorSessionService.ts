import { randomUUID } from 'node:crypto';
import { AssessmentError, evaluateLearnerAttempt } from './assessmentEngine.js';
import {
  BINARY_SEARCH_EXERCISE,
  TUTOR_LIMITS,
  type AssessmentCheckpoints,
  type SummaryLabel,
  type TutorContext,
  type TutorStructuredOutput,
} from './tutorPrompt.js';

export type SessionStatus = 'active' | 'completed';

export type CompletionReason =
  | 'solved'
  | 'show_solution'
  | 'max_turns_solution'
  | 'max_turns_closed';

export interface TutorHistoryEntry {
  turn: number;
  role: 'learner' | 'tutor';
  content: string;
  action?: TutorStructuredOutput['tutorAction'] | 'show_solution';
}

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
  latestAssessment: TutorStructuredOutput['assessment'] | null;
  latestTutorResponse: TutorStructuredOutput | null;
}

export type TurnSubmission =
  | { kind: 'message'; message: string }
  | { kind: 'show_solution' };

export type SessionServiceErrorCode =
  | 'SESSION_NOT_FOUND'
  | 'SESSION_COMPLETED'
  | 'MAX_TURNS_REACHED'
  | 'TURN_IN_PROGRESS'
  | 'INVALID_SUBMISSION';

export class SessionServiceError extends Error {
  readonly code: SessionServiceErrorCode;

  constructor(code: SessionServiceErrorCode, message: string) {
    super(message);
    this.name = 'SessionServiceError';
    this.code = code;
  }
}

export type AttemptEvaluator = (
  context: TutorContext
) => Promise<TutorStructuredOutput>;

const DEFAULT_NEXT_STEP =
  'Trace Binary Search on a different target in the same sorted array to confirm how low and high update.';

function emptyCheckpoints(): AssessmentCheckpoints {
  return {
    sorted_input: null,
    midpoint_calculation: null,
    discarded_half_reasoning: null,
    boundary_updates: null,
    termination: null,
  };
}

export function formatReferenceSolution(): string {
  const { array, target, referenceTrace, finalResult } = BINARY_SEARCH_EXERCISE;
  return [
    `Worked Binary Search solution for ${JSON.stringify(array)} with target ${target}:`,
    ...referenceTrace,
    `Final result: index ${finalResult.index}, with ${finalResult.middleElementsInspected} middle elements inspected.`,
  ].join('\n');
}

function cloneSession(session: TutorSessionState): TutorSessionState {
  return {
    ...session,
    history: session.history.map((entry) => ({ ...entry })),
    latestAssessment: session.latestAssessment
      ? {
          status: session.latestAssessment.status,
          checkpoints: { ...session.latestAssessment.checkpoints },
          evidence: [...session.latestAssessment.evidence],
          gaps: [...session.latestAssessment.gaps],
        }
      : null,
    latestTutorResponse: session.latestTutorResponse
      ? {
          ...session.latestTutorResponse,
          assessment: {
            status: session.latestTutorResponse.assessment.status,
            checkpoints: { ...session.latestTutorResponse.assessment.checkpoints },
            evidence: [...session.latestTutorResponse.assessment.evidence],
            gaps: [...session.latestTutorResponse.assessment.gaps],
          },
        }
      : null,
  };
}

function computeSummaryLabel(
  outcome: 'solved' | 'solution',
  hintsUsed: number
): SummaryLabel {
  if (outcome === 'solution') {
    return 'Getting Started';
  }
  return hintsUsed === 0 ? 'Demonstrated Understanding' : 'Developing';
}

function isInvalidInputType(
  inputType: TutorStructuredOutput['inputType']
): boolean {
  return (
    inputType === 'empty' ||
    inputType === 'off_topic' ||
    inputType === 'prompt_injection' ||
    inputType === 'unsupported'
  );
}

export class TutorSessionService {
  private readonly sessions = new Map<string, TutorSessionState>();
  private readonly inFlightSessions = new Set<string>();
  private readonly evaluator: AttemptEvaluator;

  constructor(evaluator: AttemptEvaluator = evaluateLearnerAttempt) {
    this.evaluator = evaluator;
  }

  createSession(): TutorSessionState {
    const session: TutorSessionState = {
      sessionId: randomUUID(),
      turnCount: 0,
      maxTurns: TUTOR_LIMITS.maxTurns,
      hintsUsed: 0,
      maxHints: TUTOR_LIMITS.maxHints,
      clarificationUsed: false,
      maxClarifications: TUTOR_LIMITS.maxClarifications,
      status: 'active',
      completionReason: null,
      history: [],
      latestAssessment: null,
      latestTutorResponse: null,
    };
    this.sessions.set(session.sessionId, session);
    return cloneSession(session);
  }

  getSession(sessionId: string): TutorSessionState {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new SessionServiceError('SESSION_NOT_FOUND', 'Tutoring session not found.');
    }
    return cloneSession(session);
  }

  async submitTurn(
    sessionId: string,
    submission: TurnSubmission
  ): Promise<TutorSessionState> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new SessionServiceError('SESSION_NOT_FOUND', 'Tutoring session not found.');
    }
    if (session.status === 'completed') {
      throw new SessionServiceError(
        'SESSION_COMPLETED',
        'This tutoring session has already completed. Start a new run to continue.'
      );
    }
    if (session.turnCount >= TUTOR_LIMITS.maxTurns) {
      throw new SessionServiceError(
        'MAX_TURNS_REACHED',
        'Maximum number of learner turns reached for this session.'
      );
    }
    if (this.inFlightSessions.has(sessionId)) {
      throw new SessionServiceError(
        'TURN_IN_PROGRESS',
        'A submission is already being processed for this session.'
      );
    }

    this.inFlightSessions.add(sessionId);
    try {
      const nextTurn = session.turnCount + 1;

      if (submission.kind === 'show_solution') {
        return this.applyExplicitShowSolution(session, nextTurn);
      }

      const rawMessage = submission.message;
      if (rawMessage.trim().length === 0) {
        return this.applyEmptyRedirect(session, nextTurn, rawMessage);
      }

      const context: TutorContext = {
        learnerMessage: rawMessage,
        currentTurn: nextTurn,
        hintsUsed: session.hintsUsed,
        clarificationUsed: session.clarificationUsed,
        priorTutorMessages: session.history
          .filter((entry) => entry.role === 'tutor')
          .map((entry) => entry.content),
        showSolutionRequested: false,
      };

      const aiOutput = await this.evaluator(context);
      return this.applyEvaluatedTurn(session, nextTurn, rawMessage, aiOutput);
    } finally {
      this.inFlightSessions.delete(sessionId);
    }
  }

  private applyExplicitShowSolution(
    session: TutorSessionState,
    nextTurn: number
  ): TutorSessionState {
    const solutionMessage = formatReferenceSolution();
    const response: TutorStructuredOutput = {
      inputType: 'show_solution',
      assessment: {
        status: 'not_assessed',
        checkpoints: emptyCheckpoints(),
        evidence: [],
        gaps: [],
      },
      tutorAction: 'solution',
      message: solutionMessage,
      hintLevel: session.hintsUsed,
      summaryLabel: computeSummaryLabel('solution', session.hintsUsed),
      nextStep: DEFAULT_NEXT_STEP,
    };

    session.turnCount = nextTurn;
    session.status = 'completed';
    session.completionReason = 'show_solution';
    session.history.push(
      {
        turn: nextTurn,
        role: 'learner',
        content: '[Requested Show Solution]',
        action: 'show_solution',
      },
      {
        turn: nextTurn,
        role: 'tutor',
        content: response.message,
        action: response.tutorAction,
      }
    );
    session.latestAssessment = response.assessment;
    session.latestTutorResponse = response;

    return cloneSession(session);
  }

  private applyEmptyRedirect(
    session: TutorSessionState,
    nextTurn: number,
    rawMessage: string
  ): TutorSessionState {
    const isFinalTurn = nextTurn >= TUTOR_LIMITS.maxTurns;
    const redirectMessage = isFinalTurn
      ? 'No explanation was entered on your final turn. This run is now closed; start a new run when you are ready to try again.'
      : 'Please write your Binary Search explanation for the array [3, 8, 12, 17, 23, 31, 38, 42, 56] and target 31.';

    const response: TutorStructuredOutput = {
      inputType: 'empty',
      assessment: {
        status: 'not_assessed',
        checkpoints: emptyCheckpoints(),
        evidence: [],
        gaps: [],
      },
      tutorAction: 'redirect',
      message: redirectMessage,
      hintLevel: session.hintsUsed,
      summaryLabel: null,
      nextStep: null,
    };

    session.turnCount = nextTurn;
    if (isFinalTurn) {
      session.status = 'completed';
      session.completionReason = 'max_turns_closed';
    }
    session.history.push(
      { turn: nextTurn, role: 'learner', content: rawMessage },
      {
        turn: nextTurn,
        role: 'tutor',
        content: response.message,
        action: response.tutorAction,
      }
    );
    session.latestAssessment = response.assessment;
    session.latestTutorResponse = response;

    return cloneSession(session);
  }

  private applyEvaluatedTurn(
    session: TutorSessionState,
    nextTurn: number,
    learnerMessage: string,
    aiOutput: TutorStructuredOutput
  ): TutorSessionState {
    // 1. Non-attempt / invalid inputs (empty, off_topic, prompt_injection, unsupported)
    if (isInvalidInputType(aiOutput.inputType)) {
      if (aiOutput.tutorAction !== 'redirect') {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          `Invalid AI action "${aiOutput.tutorAction}" for ${aiOutput.inputType} input.`
        );
      }

      const isFinalTurn = nextTurn >= TUTOR_LIMITS.maxTurns;
      const enforced: TutorStructuredOutput = {
        inputType: aiOutput.inputType,
        assessment: {
          status: 'not_assessed',
          checkpoints: emptyCheckpoints(),
          evidence: [],
          gaps: [],
        },
        tutorAction: 'redirect',
        message: aiOutput.message,
        hintLevel: session.hintsUsed,
        summaryLabel: null,
        nextStep: null,
      };

      session.turnCount = nextTurn;
      if (isFinalTurn) {
        session.status = 'completed';
        session.completionReason = 'max_turns_closed';
      }
      this.recordHistoryAndLatest(session, nextTurn, learnerMessage, enforced);
      return cloneSession(session);
    }

    // 2. Plain learner "Show Solution" request
    if (aiOutput.inputType === 'show_solution') {
      if (aiOutput.tutorAction !== 'solution') {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          `Invalid AI action "${aiOutput.tutorAction}" for show_solution input.`
        );
      }

      const nextStep = aiOutput.nextStep?.trim() || DEFAULT_NEXT_STEP;
      const enforced: TutorStructuredOutput = {
        inputType: 'show_solution',
        assessment: {
          ...aiOutput.assessment,
          status: 'not_assessed',
        },
        tutorAction: 'solution',
        message: formatReferenceSolution(),
        hintLevel: session.hintsUsed,
        summaryLabel: computeSummaryLabel('solution', session.hintsUsed),
        nextStep,
      };

      session.turnCount = nextTurn;
      session.status = 'completed';
      session.completionReason = 'show_solution';
      this.recordHistoryAndLatest(session, nextTurn, learnerMessage, enforced);
      return cloneSession(session);
    }

    // 3. Genuine Binary Search attempt
    const assessmentStatus = aiOutput.assessment.status;
    if (assessmentStatus === 'not_assessed') {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        'A genuine attempt must include an assessment status other than not_assessed.'
      );
    }

    // 3a. Correct attempt -> summary immediately on any turn (1, 2, or 3)
    if (assessmentStatus === 'correct') {
      if (aiOutput.tutorAction !== 'summary') {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          `Invalid AI action "${aiOutput.tutorAction}" for a correct attempt.`
        );
      }
      if (aiOutput.assessment.evidence.length === 0) {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          'A completed summary must include at least one piece of evidence.'
        );
      }
      if (!aiOutput.nextStep || aiOutput.nextStep.trim().length === 0) {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          'A completed summary must include exactly one meaningful nextStep.'
        );
      }

      const enforced: TutorStructuredOutput = {
        ...aiOutput,
        tutorAction: 'summary',
        hintLevel: session.hintsUsed,
        summaryLabel: computeSummaryLabel('solved', session.hintsUsed),
        nextStep: aiOutput.nextStep.trim(),
      };

      session.turnCount = nextTurn;
      session.status = 'completed';
      session.completionReason = 'solved';
      this.recordHistoryAndLatest(session, nextTurn, learnerMessage, enforced);
      return cloneSession(session);
    }

    // 3b. Unsuccessful valid attempt on Turn 3 -> reveal reference solution & summary
    if (nextTurn >= TUTOR_LIMITS.maxTurns) {
      if (aiOutput.tutorAction !== 'solution') {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          `Invalid AI action "${aiOutput.tutorAction}" on final Turn 3 unsuccessful attempt.`
        );
      }

      const nextStep = aiOutput.nextStep?.trim() || DEFAULT_NEXT_STEP;
      const enforced: TutorStructuredOutput = {
        ...aiOutput,
        tutorAction: 'solution',
        message: formatReferenceSolution(),
        hintLevel: session.hintsUsed,
        summaryLabel: computeSummaryLabel('solution', session.hintsUsed),
        nextStep,
      };

      session.turnCount = nextTurn;
      session.status = 'completed';
      session.completionReason = 'max_turns_solution';
      this.recordHistoryAndLatest(session, nextTurn, learnerMessage, enforced);
      return cloneSession(session);
    }

    // 3c. Turn 1 or Turn 2 unsuccessful valid attempt (incorrect / partially_correct / insufficient)
    if (aiOutput.tutorAction === 'clarification') {
      if (nextTurn !== 1 || session.clarificationUsed) {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          'Clarification is only allowed once on Turn 1.'
        );
      }
      if (assessmentStatus !== 'insufficient') {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          'Clarification is only valid when essential information is missing (insufficient).'
        );
      }

      const enforced: TutorStructuredOutput = {
        ...aiOutput,
        tutorAction: 'clarification',
        hintLevel: session.hintsUsed,
        summaryLabel: null,
        nextStep: null,
      };

      session.turnCount = nextTurn;
      session.clarificationUsed = true;
      this.recordHistoryAndLatest(session, nextTurn, learnerMessage, enforced);
      return cloneSession(session);
    }

    if (aiOutput.tutorAction === 'hint') {
      const maxHintsForRun = session.clarificationUsed
        ? 1
        : TUTOR_LIMITS.maxHints;
      const nextHintLevel = session.hintsUsed + 1;

      if (nextHintLevel > maxHintsForRun) {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          'Hint limit exceeded for the current session state.'
        );
      }
      if (aiOutput.hintLevel !== nextHintLevel) {
        throw new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          `Expected hintLevel ${nextHintLevel}, received ${aiOutput.hintLevel}.`
        );
      }

      const enforced: TutorStructuredOutput = {
        ...aiOutput,
        tutorAction: 'hint',
        hintLevel: nextHintLevel,
        summaryLabel: null,
        nextStep: null,
      };

      session.turnCount = nextTurn;
      session.hintsUsed = nextHintLevel;
      this.recordHistoryAndLatest(session, nextTurn, learnerMessage, enforced);
      return cloneSession(session);
    }

    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      `Invalid AI action "${aiOutput.tutorAction}" for Turn ${nextTurn} ${assessmentStatus} attempt.`
    );
  }

  private recordHistoryAndLatest(
    session: TutorSessionState,
    turn: number,
    learnerMessage: string,
    response: TutorStructuredOutput
  ): void {
    session.history.push(
      { turn, role: 'learner', content: learnerMessage },
      {
        turn,
        role: 'tutor',
        content: response.message,
        action: response.tutorAction,
      }
    );
    session.latestAssessment = response.assessment;
    session.latestTutorResponse = response;
  }
}

export const defaultTutorSessionService = new TutorSessionService();
