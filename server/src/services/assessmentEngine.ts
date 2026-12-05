import { GeminiServiceError } from './geminiClient.js';
import {
  requestTutorModelResponse,
  type AssessmentCheckpoints,
  type AssessmentStatus,
  type CheckpointValue,
  type SummaryLabel,
  type TutorAction,
  type TutorContext,
  type TutorInputType,
  type TutorStructuredOutput,
} from './tutorPrompt.js';

export type AssessmentErrorCode =
  | 'INVALID_MODEL_OUTPUT'
  | 'PROVIDER_CONFIG_ERROR'
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_NETWORK_ERROR'
  | 'PROVIDER_ERROR';

export class AssessmentError extends Error {
  readonly code: AssessmentErrorCode;

  constructor(code: AssessmentErrorCode, message: string) {
    super(message);
    this.name = 'AssessmentError';
    this.code = code;
  }
}

const VALID_INPUT_TYPES = new Set<TutorInputType>([
  'attempt',
  'show_solution',
  'empty',
  'off_topic',
  'prompt_injection',
  'unsupported',
]);

const VALID_ASSESSMENT_STATUSES = new Set<AssessmentStatus>([
  'correct',
  'partially_correct',
  'incorrect',
  'insufficient',
  'not_assessed',
]);

const VALID_TUTOR_ACTIONS = new Set<TutorAction>([
  'clarification',
  'hint',
  'redirect',
  'solution',
  'summary',
]);

const VALID_SUMMARY_LABELS = new Set<SummaryLabel>([
  'Demonstrated Understanding',
  'Developing',
  'Getting Started',
]);

const EXPECTED_ROOT_KEYS = new Set([
  'inputType',
  'assessment',
  'tutorAction',
  'message',
  'hintLevel',
  'summaryLabel',
  'nextStep',
]);

const EXPECTED_ASSESSMENT_KEYS = new Set([
  'status',
  'checkpoints',
  'evidence',
  'gaps',
]);

const EXPECTED_CHECKPOINT_KEYS: readonly (keyof AssessmentCheckpoints)[] = [
  'sorted_input',
  'midpoint_calculation',
  'discarded_half_reasoning',
  'boundary_updates',
  'termination',
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertExactKeys(
  obj: Record<string, unknown>,
  expectedKeys: Set<string>,
  label: string
): void {
  for (const key of expectedKeys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        `Missing required field "${key}" in ${label}.`
      );
    }
  }
  for (const key of Object.keys(obj)) {
    if (!expectedKeys.has(key)) {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        `Unexpected field "${key}" in ${label}.`
      );
    }
  }
}

function validateCheckpointValue(value: unknown, key: string): CheckpointValue {
  if (value === true || value === false || value === null) {
    return value;
  }
  throw new AssessmentError(
    'INVALID_MODEL_OUTPUT',
    `Invalid checkpoint value for "${key}": expected boolean or null.`
  );
}

function validateStringArray(value: unknown, fieldName: string): string[] {
  if (!Array.isArray(value)) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      `Invalid "${fieldName}": expected an array of strings.`
    );
  }
  for (const item of value) {
    if (typeof item !== 'string') {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        `Invalid entry in "${fieldName}": expected string.`
      );
    }
  }
  return [...value];
}

function validateCheckpoints(value: unknown): AssessmentCheckpoints {
  if (!isPlainObject(value)) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "assessment.checkpoints": expected an object.'
    );
  }

  assertExactKeys(
    value,
    new Set<string>(EXPECTED_CHECKPOINT_KEYS),
    'assessment.checkpoints'
  );

  return {
    sorted_input: validateCheckpointValue(value.sorted_input, 'sorted_input'),
    midpoint_calculation: validateCheckpointValue(
      value.midpoint_calculation,
      'midpoint_calculation'
    ),
    discarded_half_reasoning: validateCheckpointValue(
      value.discarded_half_reasoning,
      'discarded_half_reasoning'
    ),
    boundary_updates: validateCheckpointValue(
      value.boundary_updates,
      'boundary_updates'
    ),
    termination: validateCheckpointValue(value.termination, 'termination'),
  };
}

export function parseAndValidateTutorOutput(
  rawResponse: string
): TutorStructuredOutput {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawResponse);
  } catch {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'AI tutor returned malformed JSON.'
    );
  }

  if (!isPlainObject(parsed)) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'AI tutor response must be a JSON object.'
    );
  }

  assertExactKeys(parsed, EXPECTED_ROOT_KEYS, 'tutor output');

  if (
    typeof parsed.inputType !== 'string' ||
    !VALID_INPUT_TYPES.has(parsed.inputType as TutorInputType)
  ) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "inputType" enum value.'
    );
  }

  if (!isPlainObject(parsed.assessment)) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "assessment": expected an object.'
    );
  }

  assertExactKeys(parsed.assessment, EXPECTED_ASSESSMENT_KEYS, 'assessment');

  if (
    typeof parsed.assessment.status !== 'string' ||
    !VALID_ASSESSMENT_STATUSES.has(parsed.assessment.status as AssessmentStatus)
  ) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "assessment.status" enum value.'
    );
  }

  const checkpoints = validateCheckpoints(parsed.assessment.checkpoints);
  const evidence = validateStringArray(
    parsed.assessment.evidence,
    'assessment.evidence'
  );
  const gaps = validateStringArray(parsed.assessment.gaps, 'assessment.gaps');

  if (
    typeof parsed.tutorAction !== 'string' ||
    !VALID_TUTOR_ACTIONS.has(parsed.tutorAction as TutorAction)
  ) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "tutorAction" enum value.'
    );
  }

  if (typeof parsed.message !== 'string' || parsed.message.trim().length === 0) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "message": expected a non-empty string.'
    );
  }

  if (
    typeof parsed.hintLevel !== 'number' ||
    !Number.isInteger(parsed.hintLevel) ||
    parsed.hintLevel < 0 ||
    parsed.hintLevel > 2
  ) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "hintLevel": expected an integer from 0 to 2.'
    );
  }

  if (
    parsed.summaryLabel !== null &&
    (typeof parsed.summaryLabel !== 'string' ||
      !VALID_SUMMARY_LABELS.has(parsed.summaryLabel as SummaryLabel))
  ) {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "summaryLabel" enum value.'
    );
  }

  if (parsed.nextStep !== null && typeof parsed.nextStep !== 'string') {
    throw new AssessmentError(
      'INVALID_MODEL_OUTPUT',
      'Invalid "nextStep": expected a string or null.'
    );
  }

  const normalizedNextStep =
    parsed.nextStep === null ? null : parsed.nextStep.trim();

  if (parsed.tutorAction === 'summary') {
    if (parsed.assessment.status === 'not_assessed') {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        'A summary response must include a valid assessment status.'
      );
    }
    const nonEmptyEvidence = evidence.filter((item) => item.trim().length > 0);
    if (nonEmptyEvidence.length === 0) {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        'A summary response must include non-empty evidence.'
      );
    }
    if (!normalizedNextStep || normalizedNextStep.length === 0) {
      throw new AssessmentError(
        'INVALID_MODEL_OUTPUT',
        'A summary response must include exactly one non-empty nextStep.'
      );
    }
  }

  return {
    inputType: parsed.inputType as TutorInputType,
    assessment: {
      status: parsed.assessment.status as AssessmentStatus,
      checkpoints,
      evidence,
      gaps,
    },
    tutorAction: parsed.tutorAction as TutorAction,
    message: parsed.message.trim(),
    hintLevel: parsed.hintLevel,
    summaryLabel: parsed.summaryLabel as SummaryLabel | null,
    nextStep: normalizedNextStep && normalizedNextStep.length > 0 ? normalizedNextStep : null,
  };
}

function mapProviderFailure(error: unknown): AssessmentError {
  if (error instanceof AssessmentError) {
    return error;
  }

  if (error instanceof GeminiServiceError) {
    switch (error.code) {
      case 'MISSING_API_KEY':
      case 'INVALID_API_KEY':
      case 'INVALID_REQUEST_CONFIG':
        return new AssessmentError(
          'PROVIDER_CONFIG_ERROR',
          'AI tutor service or model is not properly configured.'
        );
      case 'RATE_LIMITED':
        return new AssessmentError(
          'PROVIDER_RATE_LIMITED',
          'AI tutor service is temporarily rate-limited. Please try again later.'
        );
      case 'PROVIDER_UNAVAILABLE':
        return new AssessmentError(
          'PROVIDER_UNAVAILABLE',
          'AI tutor service is temporarily unavailable. Please try again shortly.'
        );
      case 'NETWORK_ERROR':
        return new AssessmentError(
          'PROVIDER_NETWORK_ERROR',
          'Unable to reach the AI tutor service due to a network error.'
        );
      case 'EMPTY_RESPONSE':
        return new AssessmentError(
          'INVALID_MODEL_OUTPUT',
          'AI tutor returned an empty response.'
        );
      case 'PROVIDER_ERROR':
      default:
        return new AssessmentError(
          'PROVIDER_ERROR',
          'AI tutor request failed due to a provider error.'
        );
    }
  }

  return new AssessmentError(
    'PROVIDER_ERROR',
    'AI tutor request failed due to an unexpected error.'
  );
}

/**
 * Evaluates a learner turn using Gemini and validates the structured output.
 */
export async function evaluateLearnerAttempt(
  context: TutorContext,
  modelRequester: (ctx: TutorContext) => Promise<string> = requestTutorModelResponse
): Promise<TutorStructuredOutput> {
  let rawResponse: string;
  try {
    rawResponse = await modelRequester(context);
  } catch (error) {
    throw mapProviderFailure(error);
  }

  return parseAndValidateTutorOutput(rawResponse);
}
