import { useEffect, useState } from 'react';
import {
  createTutorSession,
  requestShowSolution,
  submitTutorMessage,
} from './api/tutorApi.ts';
import { BinarySearchProblem } from './components/BinarySearchProblem.tsx';
import { BinarySearchVisualizer } from './components/BinarySearchVisualizer.tsx';
import { EvidencePanel } from './components/EvidencePanel.tsx';
import { ReasoningForm } from './components/ReasoningForm.tsx';
import { SessionSummary } from './components/SessionSummary.tsx';
import { TutorPanel } from './components/TutorPanel.tsx';
import { WorkbenchHeader } from './components/WorkbenchHeader.tsx';
import type { TutorSessionState } from './types/tutor.ts';

const SORTED_ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56] as const;
const TARGET_VALUE = 31;

const EXERCISE_INSTRUCTIONS = [
  'Initial low and high boundaries.',
  'Midpoint index and value in every iteration.',
  'Boundary updates after each comparison.',
  'Final index.',
  'Number of middle elements inspected.',
] as const;

const WELCOME_MESSAGE =
  'Welcome to TRACE. Inspect the sorted array and target, then write and submit your step-by-step reasoning. Feedback will appear here after you submit.';

// Deduplicates the initial session creation across React StrictMode double-mounts.
let initialSessionPromise: Promise<TutorSessionState> | null = null;

function getOrCreateInitialSession(): Promise<TutorSessionState> {
  if (!initialSessionPromise) {
    initialSessionPromise = createTutorSession().catch((error) => {
      initialSessionPromise = null;
      throw error;
    });
  }
  return initialSessionPromise;
}

function App() {
  const [session, setSession] = useState<TutorSessionState | null>(null);
  const [explanation, setExplanation] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStartingNewRun, setIsStartingNewRun] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [runCounter, setRunCounter] = useState(0);

  useEffect(() => {
    let active = true;
    getOrCreateInitialSession()
      .then((freshSession) => {
        if (active) {
          setSession(freshSession);
          setErrorMessage(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Unable to initialize tutoring session.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const ensureSessionId = async (): Promise<string> => {
    if (session) {
      return session.sessionId;
    }
    const freshSession = await getOrCreateInitialSession();
    setSession(freshSession);
    return freshSession.sessionId;
  };

  const isCompleted = session?.status === 'completed';

  const handleSubmit = async () => {
    if (isSubmitting || isStartingNewRun || isCompleted) {
      return;
    }
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const sessionId = await ensureSessionId();
      const updated = await submitTutorMessage(sessionId, explanation);
      setSession(updated);
      setExplanation('');
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to submit reasoning.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleShowSolution = async () => {
    if (isSubmitting || isStartingNewRun || isCompleted) {
      return;
    }
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const sessionId = await ensureSessionId();
      const updated = await requestShowSolution(sessionId);
      setSession(updated);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load solution.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartNewRun = async () => {
    if (isStartingNewRun || isSubmitting) {
      return;
    }
    setErrorMessage(null);
    setIsStartingNewRun(true);
    try {
      const freshSession = await createTutorSession();
      initialSessionPromise = Promise.resolve(freshSession);
      setSession(freshSession);
      setExplanation('');
      setRunCounter((prev) => prev + 1);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to start a new run.'
      );
    } finally {
      setIsStartingNewRun(false);
    }
  };

  return (
    <div className="wb-shell">
      <WorkbenchHeader
        lessonTitle="Binary Search"
        turnCount={session?.turnCount ?? 0}
        maxTurns={session?.maxTurns ?? 3}
        hintCount={session?.hintsUsed ?? 0}
        maxHints={session?.maxHints ?? 2}
      />

      <main className="wb-grid">
        <div className="wb-column">
          <BinarySearchProblem values={SORTED_ARRAY} target={TARGET_VALUE} />
          <BinarySearchVisualizer
            key={runCounter}
            values={SORTED_ARRAY}
            target={TARGET_VALUE}
          />
          <ReasoningForm
            instructions={EXERCISE_INSTRUCTIONS}
            value={explanation}
            onChange={setExplanation}
            onSubmit={handleSubmit}
            onShowSolution={handleShowSolution}
            isSubmitting={isSubmitting || isStartingNewRun}
            isCompleted={isCompleted}
          />
        </div>

        <aside className="wb-column" aria-label="Tutor and evidence sidebar">
          {isCompleted && session?.latestTutorResponse && (
            <SessionSummary
              summaryLabel={session.latestTutorResponse.summaryLabel}
              completionReason={session.completionReason}
              assessment={session.latestAssessment}
              explanationMessage={session.latestTutorResponse.message}
              nextStep={session.latestTutorResponse.nextStep}
              onStartNewRun={handleStartNewRun}
              isStartingNewRun={isStartingNewRun}
            />
          )}

          <TutorPanel
            welcomeMessage={WELCOME_MESSAGE}
            latestResponse={session?.latestTutorResponse ?? null}
            history={session?.history ?? []}
            isSubmitting={isSubmitting}
            errorMessage={errorMessage}
          />

          <EvidencePanel assessment={session?.latestAssessment ?? null} />
        </aside>
      </main>
    </div>
  );
}

export default App;
