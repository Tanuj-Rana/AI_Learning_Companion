import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'INVALID_REQUEST_CONFIG'
  | 'PROVIDER_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'EMPTY_RESPONSE'
  | 'PROVIDER_ERROR';

export interface GeminiDiagnostics {
  httpStatus: number | null;
  providerStatus: string | null;
  model: string;
  errorName: string;
}

export class GeminiServiceError extends Error {
  readonly code: GeminiErrorCode;
  readonly diagnostics?: GeminiDiagnostics;

  constructor(
    code: GeminiErrorCode,
    message: string,
    diagnostics?: GeminiDiagnostics
  ) {
    super(message);
    this.name = 'GeminiServiceError';
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedKeyFingerprint: string | null = null;

function getApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'MISSING_API_KEY',
      'GEMINI_API_KEY is missing. Set it in server/.env or your environment.'
    );
  }
  return apiKey;
}

export function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_GEMINI_MODEL;
}

/**
 * Returns a reusable GoogleGenAI client instance configured from GEMINI_API_KEY.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = getApiKey();
  // Recreate only if the env key length/value changed during runtime.
  if (!cachedClient || cachedKeyFingerprint !== `${apiKey.length}:${apiKey.slice(-4)}`) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKeyFingerprint = `${apiKey.length}:${apiKey.slice(-4)}`;
  }
  return cachedClient;
}

const KNOWN_PROVIDER_STATUSES = [
  'API_KEY_INVALID',
  'INVALID_ARGUMENT',
  'FAILED_PRECONDITION',
  'NOT_FOUND',
  'PERMISSION_DENIED',
  'UNAUTHENTICATED',
  'RESOURCE_EXHAUSTED',
  'UNAVAILABLE',
  'INTERNAL',
  'DEADLINE_EXCEEDED',
] as const;

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNABORTED',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
  'ERR_NETWORK',
]);

function extractHttpStatus(error: unknown): number | null {
  const candidates: unknown[] = [];
  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    candidates.push(obj.status, obj.statusCode);
    if (typeof obj.cause === 'object' && obj.cause !== null) {
      const cause = obj.cause as Record<string, unknown>;
      candidates.push(cause.status, cause.statusCode);
    }
  }

  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) {
      return candidate;
    }
  }
  return null;
}

function extractProviderStatus(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    if (typeof obj.code === 'string' && obj.code.trim().length > 0) {
      return obj.code.trim();
    }
    if (typeof obj.cause === 'object' && obj.cause !== null) {
      const cause = obj.cause as Record<string, unknown>;
      if (typeof cause.code === 'string' && cause.code.trim().length > 0) {
        return cause.code.trim();
      }
    }
    if (typeof obj.status === 'string' && obj.status.trim().length > 0) {
      return obj.status.trim();
    }
  }

  if (error instanceof Error && error.message) {
    // Extract Google RPC status token if embedded in SDK JSON message without keeping raw text.
    const jsonStatusMatch = error.message.match(/"status"\s*:\s*"([A-Z0-9_]+)"/);
    if (jsonStatusMatch?.[1]) {
      return jsonStatusMatch[1];
    }
    const upperMsg = error.message.toUpperCase();
    for (const token of KNOWN_PROVIDER_STATUSES) {
      if (upperMsg.includes(token)) {
        return token;
      }
    }
    for (const netCode of NETWORK_ERROR_CODES) {
      if (upperMsg.includes(netCode)) {
        return netCode;
      }
    }
  }

  return null;
}

export function extractSafeDiagnostics(
  error: unknown,
  model: string
): GeminiDiagnostics {
  return {
    httpStatus: extractHttpStatus(error),
    providerStatus: extractProviderStatus(error),
    model,
    errorName: error instanceof Error ? error.name : typeof error,
  };
}

function isNetworkFailure(
  error: unknown,
  diagnostics: GeminiDiagnostics
): boolean {
  if (
    diagnostics.providerStatus &&
    NETWORK_ERROR_CODES.has(diagnostics.providerStatus)
  ) {
    return true;
  }

  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    diagnostics.httpStatus === null &&
    (msg.includes('fetch failed') ||
      msg.includes('network error') ||
      msg.includes('network request failed') ||
      msg.includes('socket hang up'))
  );
}

export function mapProviderError(
  error: unknown,
  model: string = getGeminiModel()
): GeminiServiceError {
  if (error instanceof GeminiServiceError) {
    return error;
  }

  const diagnostics = extractSafeDiagnostics(error, model);
  const { httpStatus, providerStatus } = diagnostics;
  const normalizedProviderStatus = providerStatus?.toUpperCase() ?? '';
  const rawMessage = error instanceof Error ? error.message.toLowerCase() : '';

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    normalizedProviderStatus === 'API_KEY_INVALID' ||
    normalizedProviderStatus === 'UNAUTHENTICATED' ||
    normalizedProviderStatus === 'PERMISSION_DENIED' ||
    rawMessage.includes('api_key_invalid') ||
    rawMessage.includes('api key not valid') ||
    rawMessage.includes('unauthorized') ||
    rawMessage.includes('permission denied')
  ) {
    return new GeminiServiceError(
      'INVALID_API_KEY',
      'Gemini API key is invalid or unauthorized.',
      diagnostics
    );
  }

  if (
    httpStatus === 429 ||
    normalizedProviderStatus === 'RESOURCE_EXHAUSTED' ||
    rawMessage.includes('resource_exhausted') ||
    rawMessage.includes('quota') ||
    rawMessage.includes('rate limit')
  ) {
    return new GeminiServiceError(
      'RATE_LIMITED',
      'Gemini API quota or rate limit exceeded. Please try again later.',
      diagnostics
    );
  }

  if (
    httpStatus === 400 ||
    httpStatus === 404 ||
    normalizedProviderStatus === 'INVALID_ARGUMENT' ||
    normalizedProviderStatus === 'NOT_FOUND' ||
    normalizedProviderStatus === 'FAILED_PRECONDITION'
  ) {
    return new GeminiServiceError(
      'INVALID_REQUEST_CONFIG',
      'Gemini model or request configuration is invalid.',
      diagnostics
    );
  }

  if (
    (httpStatus !== null && httpStatus >= 500 && httpStatus <= 599) ||
    normalizedProviderStatus === 'UNAVAILABLE' ||
    normalizedProviderStatus === 'INTERNAL' ||
    normalizedProviderStatus === 'DEADLINE_EXCEEDED'
  ) {
    return new GeminiServiceError(
      'PROVIDER_UNAVAILABLE',
      'Gemini service is temporarily unavailable. Please try again shortly.',
      diagnostics
    );
  }

  if (isNetworkFailure(error, diagnostics)) {
    return new GeminiServiceError(
      'NETWORK_ERROR',
      'Unable to reach the Gemini API due to a network error.',
      diagnostics
    );
  }

  return new GeminiServiceError(
    'PROVIDER_ERROR',
    'Gemini request failed due to a provider error.',
    diagnostics
  );
}

export function logSafeProviderError(error: GeminiServiceError): void {
  if (!error.diagnostics) {
    console.error(
      'Gemini provider failure:',
      JSON.stringify({ code: error.code })
    );
    return;
  }

  console.error(
    'Gemini provider failure:',
    JSON.stringify({
      code: error.code,
      httpStatus: error.diagnostics.httpStatus,
      providerStatus: error.diagnostics.providerStatus,
      model: error.diagnostics.model,
      errorName: error.diagnostics.errorName,
    })
  );
}

export interface GenerateTextOptions {
  systemInstruction?: string;
  responseMimeType?: string;
}

export interface GenerateContentClient {
  models: {
    generateContent: (params: {
      model: string;
      contents: string;
      config?: {
        systemInstruction?: string;
        responseMimeType?: string;
      };
    }) => Promise<{ text?: string }>;
  };
}

/**
 * Sends a text prompt to Gemini using a provided or default client and logs only safe diagnostics on failure.
 */
export async function generateTextWithClient(
  client: GenerateContentClient,
  model: string,
  prompt: string,
  options?: GenerateTextOptions
): Promise<string> {
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new GeminiServiceError('PROVIDER_ERROR', 'Prompt must not be empty.');
  }

  const config =
    options?.systemInstruction || options?.responseMimeType
      ? {
          ...(options.systemInstruction
            ? { systemInstruction: options.systemInstruction }
            : {}),
          ...(options.responseMimeType
            ? { responseMimeType: options.responseMimeType }
            : {}),
        }
      : undefined;

  try {
    const response = await client.models.generateContent({
      model,
      contents: trimmedPrompt,
      ...(config ? { config } : {}),
    });

    const text = response.text?.trim();
    if (!text) {
      throw new GeminiServiceError(
        'EMPTY_RESPONSE',
        'Gemini returned an empty text response.',
        {
          httpStatus: 200,
          providerStatus: 'EMPTY_RESPONSE',
          model,
          errorName: 'EmptyResponse',
        }
      );
    }
    return text;
  } catch (error) {
    const mapped = mapProviderError(error, model);
    logSafeProviderError(mapped);
    throw mapped;
  }
}

/**
 * Sends a text prompt to Gemini and returns the generated text.
 */
export async function generateText(
  prompt: string,
  options?: GenerateTextOptions
): Promise<string> {
  const client = getGeminiClient();
  const model = getGeminiModel();
  return generateTextWithClient(client, model, prompt, options);
}
