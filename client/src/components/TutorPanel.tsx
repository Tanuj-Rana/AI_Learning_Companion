import type {
  TutorAction,
  TutorHistoryEntry,
  TutorStructuredOutput,
} from '../types/tutor.ts';

interface TutorPanelProps {
  welcomeMessage: string;
  latestResponse: TutorStructuredOutput | null;
  history?: readonly TutorHistoryEntry[];
  isSubmitting?: boolean;
  errorMessage?: string | null;
}

interface ActionBadge {
  label: string;
  tone: 'success' | 'accent' | 'neutral';
}

export function getTutorActionBadge(
  action: TutorAction,
  hintLevel: number
): ActionBadge {
  switch (action) {
    case 'hint':
      return {
        label: hintLevel > 0 ? `Hint ${hintLevel}` : 'Hint',
        tone: 'accent',
      };
    case 'clarification':
      return { label: 'Clarification', tone: 'neutral' };
    case 'redirect':
      return { label: 'Redirect', tone: 'neutral' };
    case 'solution':
      return { label: 'Worked Solution', tone: 'accent' };
    case 'summary':
      return { label: 'Summary', tone: 'success' };
  }
}

export function TutorPanel({
  welcomeMessage,
  latestResponse,
  history = [],
  isSubmitting = false,
  errorMessage = null,
}: TutorPanelProps) {
  const badge: ActionBadge = isSubmitting
    ? { label: 'Evaluating', tone: 'neutral' }
    : latestResponse
      ? getTutorActionBadge(latestResponse.tutorAction, latestResponse.hintLevel)
      : { label: 'Ready', tone: 'neutral' };

  const tutorEntries = history.filter((entry) => entry.role === 'tutor');
  const priorTutorEntries = tutorEntries.slice(0, -1);

  return (
    <section
      className="trace-card trace-card--elevated trace-stack"
      aria-labelledby="tutor-heading"
    >
      <div className="trace-header-top">
        <div>
          <span className="trace-eyebrow">Tutor</span>
          <h2 id="tutor-heading">Reasoning Check</h2>
        </div>
        <span className={`trace-status trace-status--${badge.tone}`}>
          {badge.label}
        </span>
      </div>

      {errorMessage && (
        <div className="wb-error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="trace-panel">
        <p className="wb-tutor-message">
          {latestResponse ? latestResponse.message : welcomeMessage}
        </p>
      </div>

      {priorTutorEntries.length > 0 && (
        <div className="wb-prior-responses">
          <span className="wb-detail-heading">Earlier Turns</span>
          <ul className="wb-prior-list">
            {priorTutorEntries.map((entry) => (
              <li className="wb-prior-item" key={`turn-${entry.turn}`}>
                <span className="wb-prior-turn">
                  Turn {entry.turn}
                  {entry.action ? ` (${entry.action})` : ''}
                </span>
                <p className="wb-prior-text">{entry.content}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
