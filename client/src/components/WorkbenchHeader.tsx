interface WorkbenchHeaderProps {
  lessonTitle: string;
  turnCount: number;
  maxTurns: number;
  hintCount: number;
  maxHints: number;
}

export function WorkbenchHeader({
  lessonTitle,
  turnCount,
  maxTurns,
  hintCount,
  maxHints,
}: WorkbenchHeaderProps) {
  return (
    <header className="wb-header">
      <div className="wb-brand">
        <span className="wb-logo">TRACE</span>
        <span className="wb-divider" aria-hidden="true">
          /
        </span>
        <span className="wb-lesson-title">{lessonTitle}</span>
      </div>

      <div className="wb-progress" aria-label="Learner progress">
        <span className="wb-metric">
          Turn {turnCount}/{maxTurns}
        </span>
        <span className="wb-metric">
          Hints {hintCount}/{maxHints}
        </span>
      </div>
    </header>
  );
}
