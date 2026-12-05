import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'EMPTY_RESPONSE'
  | 'PROVIDER_ERROR';

export class GeminiServiceError extends Error {
  readonly code: GeminiErrorCode;

  constructor(code: GeminiErrorCode, message: string) {
    super(message);
    this.name = 'GeminiServiceError';
    this.code = code;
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

function mapProviderError(error: unknown): GeminiServiceError {
  if (error instanceof GeminiServiceError) {
    return error;
  }

  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;
  const rawMessage = error instanceof Error ? error.message.toLowerCase() : '';

  if (
    status === 401 ||
    status === 403 ||
    rawMessage.includes('api_key_invalid') ||
    rawMessage.includes('api key not valid') ||
    rawMessage.includes('unauthorized') ||
    rawMessage.includes('permission denied')
  ) {
    return new GeminiServiceError(
      'INVALID_API_KEY',
      'Gemini API key is invalid or lacks permission.'
    );
  }

  if (
    status === 429 ||
    rawMessage.includes('resource_exhausted') ||
    rawMessage.includes('quota') ||
    rawMessage.includes('rate limit')
  ) {
    return new GeminiServiceError(
      'RATE_LIMITED',
      'Gemini API quota or rate limit exceeded. Please try again later.'
    );
  }

  return new GeminiServiceError(
    'PROVIDER_ERROR',
    'Gemini request failed due to a provider error.'
  );
}

export interface GenerateTextOptions {
  systemInstruction?: string;
  responseMimeType?: string;
}

/**
 * Sends a text prompt to Gemini and returns the generated text.
 */
export async function generateText(
  prompt: string,
  options?: GenerateTextOptions
): Promise<string> {
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new GeminiServiceError('PROVIDER_ERROR', 'Prompt must not be empty.');
  }

  const client = getGeminiClient();
  const model = getGeminiModel();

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
        'Gemini returned an empty text response.'
      );
    }
    return text;
  } catch (error) {
    throw mapProviderError(error);
  }
}
