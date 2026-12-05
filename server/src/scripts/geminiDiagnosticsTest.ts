import assert from 'node:assert/strict';
import { ApiError } from '@google/genai';
import {
  AssessmentError,
  evaluateLearnerAttempt,
} from '../services/assessmentEngine.js';
import {
  GeminiServiceError,
  generateTextWithClient,
  mapProviderError,
  type GenerateContentClient,
} from '../services/geminiClient.js';
import type { TutorContext } from '../services/tutorPrompt.js';

const SAMPLE_CONTEXT: TutorContext = {
  learnerMessage: 'LEARNER_SENSITIVE_TEXT_DO_NOT_LOG',
  currentTurn: 1,
  hintsUsed: 0,
  clarificationUsed: false,
  priorTutorMessages: [],
  showSolutionRequested: false,
};

async function runDiagnosticsTests() {
  const model = 'gemini-3.8-flash';

  const cases: Array<{
    name: string;
    error: unknown;
    expectedCode: GeminiServiceError['code'];
    expectedHttpStatus: number | null;
    expectedProviderStatus: string | null;
    expectedErrorName: string;
  }> = [
    {
      name: 'HTTP 400 INVALID_ARGUMENT',
      error: new ApiError({
        status: 400,
        message: JSON.stringify({
          error: {
            code: 400,
            message: 'SECRET_RAW_DETAIL AIzaSySecretKey123 invalid model argument',
            status: 'INVALID_ARGUMENT',
          },
        }),
      }),
      expectedCode: 'INVALID_REQUEST_CONFIG',
      expectedHttpStatus: 400,
      expectedProviderStatus: 'INVALID_ARGUMENT',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'HTTP 401 UNAUTHENTICATED',
      error: new ApiError({
        status: 401,
        message: JSON.stringify({
          error: {
            code: 401,
            message: 'SECRET_RAW_DETAIL AIzaSySecretKey123 unauthorized',
            status: 'UNAUTHENTICATED',
          },
        }),
      }),
      expectedCode: 'INVALID_API_KEY',
      expectedHttpStatus: 401,
      expectedProviderStatus: 'UNAUTHENTICATED',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'HTTP 403 PERMISSION_DENIED',
      error: new ApiError({
        status: 403,
        message: JSON.stringify({
          error: {
            code: 403,
            message: 'SECRET_RAW_DETAIL permission denied for AIzaSySecretKey123',
            status: 'PERMISSION_DENIED',
          },
        }),
      }),
      expectedCode: 'INVALID_API_KEY',
      expectedHttpStatus: 403,
      expectedProviderStatus: 'PERMISSION_DENIED',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'HTTP 404 NOT_FOUND',
      error: new ApiError({
        status: 404,
        message: JSON.stringify({
          error: {
            code: 404,
            message: 'SECRET_RAW_DETAIL model not found',
            status: 'NOT_FOUND',
          },
        }),
      }),
      expectedCode: 'INVALID_REQUEST_CONFIG',
      expectedHttpStatus: 404,
      expectedProviderStatus: 'NOT_FOUND',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'HTTP 429 RESOURCE_EXHAUSTED',
      error: new ApiError({
        status: 429,
        message: JSON.stringify({
          error: {
            code: 429,
            message: 'SECRET_RAW_DETAIL quota exceeded',
            status: 'RESOURCE_EXHAUSTED',
          },
        }),
      }),
      expectedCode: 'RATE_LIMITED',
      expectedHttpStatus: 429,
      expectedProviderStatus: 'RESOURCE_EXHAUSTED',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'HTTP 500 INTERNAL',
      error: new ApiError({
        status: 500,
        message: JSON.stringify({
          error: {
            code: 500,
            message: 'SECRET_RAW_DETAIL internal backend failure',
            status: 'INTERNAL',
          },
        }),
      }),
      expectedCode: 'PROVIDER_UNAVAILABLE',
      expectedHttpStatus: 500,
      expectedProviderStatus: 'INTERNAL',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'HTTP 503 UNAVAILABLE',
      error: new ApiError({
        status: 503,
        message: JSON.stringify({
          error: {
            code: 503,
            message: 'SECRET_RAW_DETAIL service unavailable',
            status: 'UNAVAILABLE',
          },
        }),
      }),
      expectedCode: 'PROVIDER_UNAVAILABLE',
      expectedHttpStatus: 503,
      expectedProviderStatus: 'UNAVAILABLE',
      expectedErrorName: 'ApiError',
    },
    {
      name: 'Network failure ECONNREFUSED',
      error: new TypeError('fetch failed: SECRET_RAW_DETAIL AIzaSySecretKey123', {
        cause: Object.assign(new Error('connect ECONNREFUSED'), {
          code: 'ECONNREFUSED',
        }),
      }),
      expectedCode: 'NETWORK_ERROR',
      expectedHttpStatus: null,
      expectedProviderStatus: 'ECONNREFUSED',
      expectedErrorName: 'TypeError',
    },
  ];

  // 1. Direct error classification checks
  for (const testCase of cases) {
    const mapped = mapProviderError(testCase.error, model);
    assert.equal(mapped.code, testCase.expectedCode, `${testCase.name}: code`);
    assert.deepEqual(
      mapped.diagnostics,
      {
        httpStatus: testCase.expectedHttpStatus,
        providerStatus: testCase.expectedProviderStatus,
        model,
        errorName: testCase.expectedErrorName,
      },
      `${testCase.name}: diagnostics`
    );
    assert.ok(!mapped.message.includes('AIza'), `${testCase.name}: no key in message`);
    assert.ok(
      !mapped.message.includes('SECRET_RAW_DETAIL'),
      `${testCase.name}: no raw message in error`
    );
  }

  // 2. Verify generateTextWithClient logs ONLY safe diagnostic metadata and no secrets/raw text
  const capturedLogs: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    capturedLogs.push(args.map((arg) => String(arg)).join(' '));
  };

  try {
    for (const testCase of cases) {
      const mockClient: GenerateContentClient = {
        models: {
          generateContent: async () => {
            throw testCase.error;
          },
        },
      };

      await assert.rejects(
        () =>
          generateTextWithClient(
            mockClient,
            model,
            'TOP_SECRET_PROMPT_DO_NOT_LOG LEARNER_SENSITIVE_TEXT_DO_NOT_LOG'
          ),
        (err: unknown) => {
          assert.ok(err instanceof GeminiServiceError);
          assert.equal(err.code, testCase.expectedCode);
          return true;
        }
      );
    }
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(capturedLogs.length, cases.length);
  for (let i = 0; i < cases.length; i += 1) {
    const logLine = capturedLogs[i];
    const testCase = cases[i];
    assert.ok(
      logLine.includes(`"code":"${testCase.expectedCode}"`),
      `Log missing code for ${testCase.name}`
    );
    assert.ok(
      logLine.includes(`"httpStatus":${JSON.stringify(testCase.expectedHttpStatus)}`),
      `Log missing httpStatus for ${testCase.name}`
    );
    assert.ok(
      logLine.includes(`"providerStatus":${JSON.stringify(testCase.expectedProviderStatus)}`),
      `Log missing providerStatus for ${testCase.name}`
    );
    assert.ok(
      logLine.includes(`"model":"${model}"`),
      `Log missing model for ${testCase.name}`
    );
    assert.ok(
      logLine.includes(`"errorName":"${testCase.expectedErrorName}"`),
      `Log missing errorName for ${testCase.name}`
    );

    for (const forbidden of [
      'AIza',
      'SECRET_RAW_DETAIL',
      'TOP_SECRET_PROMPT_DO_NOT_LOG',
      'LEARNER_SENSITIVE_TEXT_DO_NOT_LOG',
      'at runDiagnosticsTests',
    ]) {
      assert.ok(
        !logLine.includes(forbidden),
        `Forbidden string "${forbidden}" leaked in log for ${testCase.name}`
      );
    }
  }

  // 3. Verify AssessmentError mapping for new provider error codes
  for (const [geminiCode, expectedAssessmentCode] of [
    ['INVALID_REQUEST_CONFIG', 'PROVIDER_CONFIG_ERROR'],
    ['PROVIDER_UNAVAILABLE', 'PROVIDER_UNAVAILABLE'],
    ['NETWORK_ERROR', 'PROVIDER_NETWORK_ERROR'],
  ] as const) {
    await assert.rejects(
      () =>
        evaluateLearnerAttempt(SAMPLE_CONTEXT, async () => {
          throw new GeminiServiceError(geminiCode, 'Safe message');
        }),
      (err: unknown) => {
        assert.ok(err instanceof AssessmentError);
        assert.equal(err.code, expectedAssessmentCode);
        return true;
      }
    );
  }

  console.log('ALL_GEMINI_DIAGNOSTICS_TESTS_PASSED');
}

void runDiagnosticsTests();
