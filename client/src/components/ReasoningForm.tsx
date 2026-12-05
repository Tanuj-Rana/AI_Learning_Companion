interface ReasoningFormProps {
  instructions: readonly string[];
  value: string;
  onChange: (nextValue: string) => void;
  onSubmit: () => void;
  onShowSolution: () => void;
  isSubmitting?: boolean;
  isCompleted?: boolean;
}

export function ReasoningForm({
  instructions,
  value,
  onChange,
  onSubmit,
  onShowSolution,
  isSubmitting = false,
  isCompleted = false,
}: ReasoningFormProps) {
  const controlsDisabled = isSubmitting || isCompleted;

  return (
    <section className="trace-card trace-stack" aria-labelledby="response-heading">
      <div>
        <span className="trace-eyebrow">Your Reasoning</span>
        <h2 id="response-heading">Trace the Search</h2>
      </div>

      <div>
        <p className="trace-label">In your explanation, include:</p>
        <ul className="wb-prompt-list">
          {instructions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>

      <form
        className="trace-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!controlsDisabled) {
            onSubmit();
          }
        }}
      >
        <div>
          <label className="trace-label" htmlFor="learner-explanation">
            Written Explanation
          </label>
          <textarea
            id="learner-explanation"
            className="wb-textarea"
            placeholder="Write your step-by-step Binary Search trace here..."
            value={value}
            disabled={controlsDisabled}
            onChange={(event) => onChange(event.target.value)}
          />
          {isCompleted && (
            <p className="trace-helper">
              This run is complete. Use Start New Run in the summary panel to try again.
            </p>
          )}
        </div>

        <div className="wb-form-actions">
          <button
            type="submit"
            className="trace-btn trace-btn--primary"
            disabled={controlsDisabled}
          >
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </button>
          <button
            type="button"
            className="trace-btn trace-btn--secondary"
            disabled={controlsDisabled}
            onClick={onShowSolution}
          >
            Show Solution
          </button>
        </div>
      </form>
    </section>
  );
}
