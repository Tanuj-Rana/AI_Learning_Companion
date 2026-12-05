import type {
  CompletionReason,
  SummaryLabel,
  TutorAssessment,
} from '../types/tutor.ts';

interface SessionSummaryProps {
  summaryLabel: SummaryLabel | null;
  completionReason: CompletionReason | null;
  assessment: TutorAssessment | null;
  explanationMessage: string;
  nextStep: string | null;
  onStartNewRun: () => void;
  isStartingNewRun?: boolean;
}

function getSummaryTone(
  label: SummaryLabel | null
): 'success' | 'accent' | 'neutral' {
  switch (label) {
    case 'Demonstrated Understanding':
      return 'success';
    case 'Developing':
      return 'accent';
    case 'Getting Started':
    case null:
      return 'neutral';
  }
}

export function SessionSummary({
  summaryLabel,
  completionReason,
  assessment,
  explanationMessage,
  nextStep,
  onStartNewRun,
  isStartingNewRun = false,
}: SessionSummaryProps) {
  const isClosedWithoutAssessment =
    summaryLabel === null && completionReason === 'max_turns_closed';
  const badgeText = summaryLabel ?? 'Not assessed';
  const tone = getSummaryTone(summaryLabel);
  const evidence = assessment?.evidence ?? [];

  return (
    <section
      className="trace-card trace-card--elevated trace-stack"
      aria-labelledby="summary-heading"
    >
      <div className="trace-header-top">
        <div>
          <span className="trace-eyebrow">Run Summary</span>
          <h2 id="summary-heading">Session Complete</h2>
        </div>
        <span className={`trace-status trace-status--${tone}`}>{badgeText}</span>
      </div>

      <div className="trace-panel trace-stack">
        {isClosedWithoutAssessment ? (
          <p className="wb-tutor-message">
            This run ended after 3 turns without a valid Binary Search assessment.
          </p>
        ) : (
          <p className="wb-tutor-message">{explanationMessage}</p>
        )}

        {evidence.length > 0 && (
          <div className="wb-detail-group">
            <h3 className="wb-detail-heading">Evidence Observed</h3>
            <ul className="wb-detail-list">
              {evidence.map((item, idx) => (
                <li key={`sum-ev-${idx}`}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {nextStep && (
        <div className="wb-next-step">
          <span className="wb-detail-heading">Recommended Next Step</span>
          <p className="wb-next-step-text">{nextStep}</p>
        </div>
      )}

      <div>
        <button
          type="button"
          className="trace-btn trace-btn--primary"
          disabled={isStartingNewRun}
          onClick={onStartNewRun}
        >
          {isStartingNewRun ? 'Starting...' : 'Start New Run'}
        </button>
      </div>
    </section>
  );
}
