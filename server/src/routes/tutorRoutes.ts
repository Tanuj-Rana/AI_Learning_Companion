import { Router, type NextFunction, type Request, type Response } from 'express';
import { AssessmentError } from '../services/assessmentEngine.js';
import {
  SessionServiceError,
  TutorSessionService,
  defaultTutorSessionService,
  type TurnSubmission,
} from '../services/tutorSessionService.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTurnSubmission(body: unknown): TurnSubmission {
  if (!isPlainObject(body)) {
    throw new SessionServiceError(
      'INVALID_SUBMISSION',
      'Request body must be a JSON object.'
    );
  }

  const hasMessage = Object.prototype.hasOwnProperty.call(body, 'message');
  const hasAction = Object.prototype.hasOwnProperty.call(body, 'action');

  if (!hasMessage && !hasAction) {
    throw new SessionServiceError(
      'INVALID_SUBMISSION',
      'Request body must include either "message" or "action".'
    );
  }

  if (hasMessage && hasAction) {
    throw new SessionServiceError(
      'INVALID_SUBMISSION',
      'Request body cannot include both "message" and "action".'
    );
  }

  if (hasAction) {
    if (body.action !== 'show_solution') {
      throw new SessionServiceError(
        'INVALID_SUBMISSION',
        'Invalid action. Supported action is "show_solution".'
      );
    }
    return { kind: 'show_solution' };
  }

  if (typeof body.message !== 'string') {
    throw new SessionServiceError(
      'INVALID_SUBMISSION',
      '"message" must be a string.'
    );
  }

  // Note: Any client-supplied counters (turnCount, hintsUsed, etc.) are intentionally ignored.
  return { kind: 'message', message: body.message };
}

function mapRouteError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof SessionServiceError) {
    switch (error.code) {
      case 'SESSION_NOT_FOUND':
        res.status(404).json({ error: error.message, code: error.code });
        return;
      case 'SESSION_COMPLETED':
      case 'MAX_TURNS_REACHED':
      case 'TURN_IN_PROGRESS':
        res.status(409).json({ error: error.message, code: error.code });
        return;
      case 'INVALID_SUBMISSION':
        res.status(400).json({ error: error.message, code: error.code });
        return;
    }
  }

  if (error instanceof AssessmentError) {
    switch (error.code) {
      case 'PROVIDER_RATE_LIMITED':
        res.status(429).json({ error: error.message, code: error.code });
        return;
      case 'PROVIDER_CONFIG_ERROR':
      case 'PROVIDER_UNAVAILABLE':
        res.status(503).json({ error: error.message, code: error.code });
        return;
      case 'INVALID_MODEL_OUTPUT':
      case 'PROVIDER_NETWORK_ERROR':
      case 'PROVIDER_ERROR':
        res.status(502).json({ error: error.message, code: error.code });
        return;
    }
  }

  next(error);
}

export function createTutorRouter(
  sessionService: TutorSessionService = defaultTutorSessionService
): Router {
  const router = Router();

  router.post('/sessions', (_req: Request, res: Response) => {
    const session = sessionService.createSession();
    res.status(201).json(session);
  });

  router.post(
    '/sessions/:sessionId/turn',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawSessionId = req.params.sessionId;
        const sessionId = typeof rawSessionId === 'string' ? rawSessionId.trim() : '';
        if (!sessionId) {
          throw new SessionServiceError(
            'INVALID_SUBMISSION',
            'A valid sessionId parameter is required.'
          );
        }

        const submission = parseTurnSubmission(req.body);
        const updatedSession = await sessionService.submitTurn(
          sessionId,
          submission
        );
        res.status(200).json(updatedSession);
      } catch (error) {
        mapRouteError(error, res, next);
      }
    }
  );

  return router;
}
