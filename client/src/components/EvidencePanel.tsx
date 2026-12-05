import type {
  AssessmentCheckpoints,
  CheckpointValue,
  TutorAssessment,
} from '../types/tutor.ts';

interface CheckpointDefinition {
  key: keyof AssessmentCheckpoints;
  label: string;
}

export const CHECKPOINT_DEFINITIONS: readonly CheckpointDefinition[] = [
  { key: 'sorted_input', label: 'Sorted input' },
  { key: 'midpoint_calculation', label: 'Midpoint calculation' },
  { key: 'discarded_half_reasoning', label: 'Discarded-half reasoning' },
  { key: 'boundary_updates', label: 'Boundary updates' },
  { key: 'termination', label: 'Termination' },
];

export interface CheckpointDisplay {
  label: string;
  tone: 'success' | 'accent' | 'neutral';
}

export function formatCheckpointStatus(
  value: CheckpointValue,
  hasAssessment: boolean
): CheckpointDisplay {
  if (!hasAssessment) {
    return { label: 'Not assessed', tone: 'neutral' };
  }
  if (value === true) {
    return { label: 'Demonstrated', tone: 'success' };
  }
  if (value === false) {
    return { label: 'Needs work', tone: 'accent' };
  }
  return { label: 'Not enough evidence', tone: 'neutral' };
}

interface EvidencePanelProps {
  assessment: TutorAssessment | null;
}

export function EvidencePanel({ assessment }: EvidencePanelProps) {
  const hasAssessment = assessment !== null;

  return (
    <section className="trace-card trace-stack" aria-labelledby="evidence-heading">
      <div>
        <span className="trace-eyebrow">Evidence</span>
        <h2 id="evidence-heading">Assessment Checkpoints</h2>
      </div>

      <ul className="wb-checkpoint-list">
        {CHECKPOINT_DEFINITIONS.map((checkpoint) => {
          const rawValue = assessment ? assessment.checkpoints[checkpoint.key] : null;
          const display = formatCheckpointStatus(rawValue, hasAssessment);

          return (
            <li className="wb-checkpoint-item" key={checkpoint.key}>
              <span className="wb-checkpoint-label">{checkpoint.label}</span>
              <span className={`trace-status trace-status--${display.tone}`}>
                {display.label}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="wb-evidence-details">
        <div className="wb-detail-group">
          <h3 className="wb-detail-heading">Evidence</h3>
          {assessment === null ? (
            <p className="wb-detail-empty">
              Submit your reasoning to see recorded evidence.
            </p>
          ) : assessment.evidence.length === 0 ? (
            <p className="wb-detail-empty">No evidence recorded for this turn.</p>
          ) : (
            <ul className="wb-detail-list">
              {assessment.evidence.map((item, idx) => (
                <li key={`ev-${idx}`}>{item}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="wb-detail-group">
          <h3 className="wb-detail-heading">Identified Gaps</h3>
          {assessment === null ? (
            <p className="wb-detail-empty">
              Identified gaps will appear here after assessment.
            </p>
          ) : assessment.gaps.length === 0 ? (
            <p className="wb-detail-empty">No gaps identified.</p>
          ) : (
            <ul className="wb-detail-list">
              {assessment.gaps.map((item, idx) => (
                <li key={`gap-${idx}`}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
