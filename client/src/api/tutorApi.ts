import type { TutorSessionState } from '../types/tutor.ts';

export function buildApiUrl(
  path: string,
  baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? ''
): string {
  const normalizedBase = baseUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => null)) as
    | { error?: unknown }
    | T
    | null;

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  if (!payload || typeof payload !== 'object') {
    throw new Error('Server returned an unexpected empty response.');
  }

  return payload as T;
}

export async function createTutorSession(): Promise<TutorSessionState> {
  const response = await fetch(buildApiUrl('/api/tutor/sessions'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return parseJsonResponse<TutorSessionState>(response);
}

export async function submitTutorMessage(
  sessionId: string,
  message: string
): Promise<TutorSessionState> {
  const response = await fetch(
    buildApiUrl(`/api/tutor/sessions/${encodeURIComponent(sessionId)}/turn`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }
  );
  return parseJsonResponse<TutorSessionState>(response);
}

export async function requestShowSolution(
  sessionId: string
): Promise<TutorSessionState> {
  const response = await fetch(
    buildApiUrl(`/api/tutor/sessions/${encodeURIComponent(sessionId)}/turn`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'show_solution' }),
    }
  );
  return parseJsonResponse<TutorSessionState>(response);
}
