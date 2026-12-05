import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createTutorRouter } from './routes/tutorRoutes.js';
import {
  TutorSessionService,
  defaultTutorSessionService,
} from './services/tutorSessionService.js';

export function buildAllowedOrigins(configuredOrigin = process.env.CLIENT_ORIGIN): Set<string> {
  const allowedOrigins = new Set<string>(['http://localhost:5173']);
  const trimmed = configuredOrigin?.trim();
  if (trimmed) {
    allowedOrigins.add(trimmed.replace(/\/+$/, ''));
  }
  return allowedOrigins;
}

export function createApp(
  sessionService: TutorSessionService = defaultTutorSessionService,
  configuredOrigin = process.env.CLIENT_ORIGIN
): Express {
  const app = express();
  const allowedOrigins = buildAllowedOrigins(configuredOrigin);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        callback(null, allowedOrigins.has(normalized));
      },
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/tutor', createTutorRouter(sessionService));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      'status' in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }

    console.error(
      'Unhandled server error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const port = Number(process.env.PORT) || 3001;
  const host = '0.0.0.0';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`TRACE server listening on http://${host}:${port}`);
  });
}
