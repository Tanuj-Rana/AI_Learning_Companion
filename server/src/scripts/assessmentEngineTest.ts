import assert from 'node:assert/strict';
import {
  AssessmentError,
  evaluateLearnerAttempt,
  parseAndValidateTutorOutput,
} from '../services/assessmentEngine.js';
import { GeminiServiceError } from '../services/geminiClient.js';
import type { TutorContext, TutorStructuredOutput } from '../services/tutorPrompt.js';

const SAMPLE_CONTEXT: TutorContext = {
  learnerMessage: 'low=0, high=8, mid=4 (23 < 31) -> low=5, mid=6 (38 > 31) -> high=5, mid=5 (31).',
  currentTurn: 1,
  hintsUsed: 0,
  clarificationUsed: false,
  priorTutorMessages: [],
  showSolutionRequested: false,
};

function makeValidPayload(
  overrides: Partial<TutorStructuredOutput> = {}
): TutorStructuredOutput {
  return {
    inputType: 'attempt',
    assessment: {
      status: 'partially_correct',
      checkpoints: {
        sorted_input: true,
        midpoint_calculation: true,
        discarded_half_reasoning: null,
        boundary_updates: true,
        termination: false,
      },
      evidence: ['Correctly traced mid=4, mid=6, and mid=5.'],
      gaps: ['Did not state the count of middle elements inspected.'],
    },
    tutorAction: 'hint',
    message: 'You traced the indices accurately. How many middle elements were inspected in total?',
    hintLevel: 1,
    summaryLabel: null,
    nextStep: null,
    ...overrides,
  };
}

function expectAssessmentError(
  fn: () => unknown,
  expectedCode: AssessmentError['code'],
  description: string
) {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(
    caught instanceof AssessmentError,
    `Expected AssessmentError for ${description}`
  );
  assert.equal(
    caught.code,
    expectedCode,
    `Expected error code ${expectedCode} for ${description}, got ${caught.code}`
  );
}

async function expectAsyncAssessmentError(
  fn: () => Promise<unknown>,
  expectedCode: AssessmentError['code'],
  description: string
) {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(
    caught instanceof AssessmentError,
    `Expected AssessmentError for ${description}`
  );
  assert.equal(
    caught.code,
    expectedCode,
    `Expected error code ${expectedCode} for ${description}, got ${caught.code}`
  );
}

async function runTests() {
  // 1. Valid structured AI output (attempt + summary)
  const validHint = makeValidPayload();
  const parsedValid = await evaluateLearnerAttempt(SAMPLE_CONTEXT, async () =>
    JSON.stringify(validHint)
  );
  assert.deepEqual(parsedValid, validHint);

  const validSummary = makeValidPayload({
    assessment: {
      status: 'correct',
      checkpoints: {
        sorted_input: true,
        midpoint_calculation: true,
        discarded_half_reasoning: true,
        boundary_updates: true,
        termination: true,
      },
      evidence: ['Covered initial bounds, all 3 midpoints, final index 5, and count 3.'],
      gaps: [],
    },
    tutorAction: 'summary',
    message: 'You explained every iteration and termination condition clearly.',
    hintLevel: 0,
    summaryLabel: 'Demonstrated Understanding',
    nextStep: 'Practice explaining what happens when the target is absent and low > high.',
  });
  const parsedSummary = await evaluateLearnerAttempt(SAMPLE_CONTEXT, async () =>
    JSON.stringify(validSummary)
  );
  assert.equal(parsedSummary.summaryLabel, 'Demonstrated Understanding');
  assert.equal(parsedSummary.tutorAction, 'summary');

  // 2. Invalid JSON
  expectAssessmentError(
    () => parseAndValidateTutorOutput('{not-valid-json'),
    'INVALID_MODEL_OUTPUT',
    'malformed JSON'
  );
  expectAssessmentError(
    () => parseAndValidateTutorOutput('["not", "an", "object"]'),
    'INVALID_MODEL_OUTPUT',
    'non-object JSON root'
  );

  // 3. Missing required fields & unexpected extra fields
  const missingAssessment = { ...makeValidPayload() } as Record<string, unknown>;
  delete missingAssessment.assessment;
  expectAssessmentError(
    () => parseAndValidateTutorOutput(JSON.stringify(missingAssessment)),
    'INVALID_MODEL_OUTPUT',
    'missing assessment field'
  );

  const missingCheckpoint = makeValidPayload();
  const cpRecord = missingCheckpoint.assessment.checkpoints as unknown as Record<
    string,
    unknown
  >;
  delete cpRecord.termination;
  expectAssessmentError(
    () => parseAndValidateTutorOutput(JSON.stringify(missingCheckpoint)),
    'INVALID_MODEL_OUTPUT',
    'missing checkpoint key'
  );

  const extraField = { ...makeValidPayload(), extra: 'unexpected' };
  expectAssessmentError(
    () => parseAndValidateTutorOutput(JSON.stringify(extraField)),
    'INVALID_MODEL_OUTPUT',
    'unexpected extra field'
  );

  // 4. Invalid enum values
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({ ...makeValidPayload(), inputType: 'cheat' })
      ),
    'INVALID_MODEL_OUTPUT',
    'invalid inputType enum'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({
          ...makeValidPayload(),
          assessment: {
            ...makeValidPayload().assessment,
            status: 'unknown_status',
          },
        })
      ),
    'INVALID_MODEL_OUTPUT',
    'invalid assessment.status enum'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({ ...makeValidPayload(), tutorAction: 'lecture' })
      ),
    'INVALID_MODEL_OUTPUT',
    'invalid tutorAction enum'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({ ...makeValidPayload(), summaryLabel: 'Mastered' })
      ),
    'INVALID_MODEL_OUTPUT',
    'invalid summaryLabel enum'
  );

  // 5. Invalid checkpoint values
  for (const badVal of ['true', 1, undefined]) {
    const payload = makeValidPayload();
    (payload.assessment.checkpoints as unknown as Record<string, unknown>).sorted_input =
      badVal;
    expectAssessmentError(
      () => parseAndValidateTutorOutput(JSON.stringify(payload)),
      'INVALID_MODEL_OUTPUT',
      `invalid checkpoint value ${String(badVal)}`
    );
  }

  // 6. Invalid hint level
  for (const badHint of [-1, 3, 1.5, '1', null]) {
    expectAssessmentError(
      () =>
        parseAndValidateTutorOutput(
          JSON.stringify({ ...makeValidPayload(), hintLevel: badHint })
        ),
      'INVALID_MODEL_OUTPUT',
      `invalid hintLevel ${String(badHint)}`
    );
  }

  // 7. Empty tutor message
  for (const badMsg of ['', '   ', 123, null]) {
    expectAssessmentError(
      () =>
        parseAndValidateTutorOutput(
          JSON.stringify({ ...makeValidPayload(), message: badMsg })
        ),
      'INVALID_MODEL_OUTPUT',
      `empty/invalid message ${String(badMsg)}`
    );
  }

  // 8. Invalid evidence / gaps types and invalid nextStep type
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({
          ...makeValidPayload(),
          assessment: {
            ...makeValidPayload().assessment,
            evidence: 'not an array',
          },
        })
      ),
    'INVALID_MODEL_OUTPUT',
    'non-array evidence'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({
          ...makeValidPayload(),
          assessment: {
            ...makeValidPayload().assessment,
            gaps: [42],
          },
        })
      ),
    'INVALID_MODEL_OUTPUT',
    'non-string item in gaps'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify({
          ...makeValidPayload(),
          nextStep: 99,
        })
      ),
    'INVALID_MODEL_OUTPUT',
    'non-string nextStep'
  );

  // 8b. Summary validation: requires valid status, non-empty evidence, and non-empty nextStep
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify(
          makeValidPayload({
            tutorAction: 'summary',
            assessment: {
              ...makeValidPayload().assessment,
              status: 'correct',
              evidence: [],
            },
            nextStep: 'Practice with an absent target.',
          })
        )
      ),
    'INVALID_MODEL_OUTPUT',
    'summary with empty evidence'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify(
          makeValidPayload({
            tutorAction: 'summary',
            assessment: {
              ...makeValidPayload().assessment,
              status: 'correct',
              evidence: ['   '],
            },
            nextStep: 'Practice with an absent target.',
          })
        )
      ),
    'INVALID_MODEL_OUTPUT',
    'summary with whitespace-only evidence'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify(
          makeValidPayload({
            tutorAction: 'summary',
            assessment: {
              ...makeValidPayload().assessment,
              status: 'correct',
              evidence: ['Traced all midpoints.'],
            },
            nextStep: null,
          })
        )
      ),
    'INVALID_MODEL_OUTPUT',
    'summary with null nextStep'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify(
          makeValidPayload({
            tutorAction: 'summary',
            assessment: {
              ...makeValidPayload().assessment,
              status: 'correct',
              evidence: ['Traced all midpoints.'],
            },
            nextStep: '   ',
          })
        )
      ),
    'INVALID_MODEL_OUTPUT',
    'summary with blank nextStep'
  );
  expectAssessmentError(
    () =>
      parseAndValidateTutorOutput(
        JSON.stringify(
          makeValidPayload({
            tutorAction: 'summary',
            assessment: {
              ...makeValidPayload().assessment,
              status: 'not_assessed',
              evidence: ['Something'],
            },
            nextStep: 'Practice with an absent target.',
          })
        )
      ),
    'INVALID_MODEL_OUTPUT',
    'summary with not_assessed status'
  );

  // 9. Provider failure mapping (safe codes, no secret leakage)
  await expectAsyncAssessmentError(
    () =>
      evaluateLearnerAttempt(SAMPLE_CONTEXT, async () => {
        throw new GeminiServiceError('MISSING_API_KEY', 'missing key');
      }),
    'PROVIDER_CONFIG_ERROR',
    'missing API key mapping'
  );
  await expectAsyncAssessmentError(
    () =>
      evaluateLearnerAttempt(SAMPLE_CONTEXT, async () => {
        throw new GeminiServiceError('RATE_LIMITED', 'rate limited');
      }),
    'PROVIDER_RATE_LIMITED',
    'rate limit mapping'
  );
  await expectAsyncAssessmentError(
    () =>
      evaluateLearnerAttempt(SAMPLE_CONTEXT, async () => {
        throw new GeminiServiceError('EMPTY_RESPONSE', 'empty');
      }),
    'INVALID_MODEL_OUTPUT',
    'empty response mapping'
  );
  await expectAsyncAssessmentError(
    () =>
      evaluateLearnerAttempt(SAMPLE_CONTEXT, async () => {
        throw new GeminiServiceError('PROVIDER_ERROR', 'upstream failure');
      }),
    'PROVIDER_ERROR',
    'provider error mapping'
  );

  console.log('ALL_ASSESSMENT_ENGINE_TESTS_PASSED');
}

void runTests();
