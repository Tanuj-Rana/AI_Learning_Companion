interface BinarySearchProblemProps {
  values: readonly number[];
  target: number;
}

export function BinarySearchProblem({ values, target }: BinarySearchProblemProps) {
  return (
    <section className="trace-card" aria-labelledby="practice-heading">
      <div className="wb-problem-top">
        <div>
          <span className="trace-eyebrow">Practice Array</span>
          <h2 id="practice-heading">Sorted Search Space</h2>
        </div>

        <div className="wb-target-badge" aria-label={`Target value ${target}`}>
          <span>Target</span>
          <span>{target}</span>
        </div>
      </div>

      <div className="wb-array-scroll">
        <div className="wb-array-row" role="list" aria-label="Sorted array elements">
          {values.map((value, index) => (
            <div className="wb-cell" role="listitem" key={index}>
              <div className="wb-cell-value">{value}</div>
              <span className="wb-cell-index">idx {index}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
