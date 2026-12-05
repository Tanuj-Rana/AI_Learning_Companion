import { useEffect, useState } from 'react';
import {
  applyComparison,
  createInitialVisualizerState,
  formatComparisonLabel,
  getDisplaySnapshot,
  selectMidpoint,
  stepNext,
  stepPrevious,
  type ComparisonChoice,
  type VisualizerState,
} from './visualizerState.ts';

interface BinarySearchVisualizerProps {
  values: readonly number[];
  target: number;
}

export function BinarySearchVisualizer({ values, target }: BinarySearchVisualizerProps) {
  const [state, setState] = useState<VisualizerState>(() =>
    createInitialVisualizerState(values.length)
  );
  const [isPlaying, setIsPlaying] = useState(false);

  const snapshot = getDisplaySnapshot(state);
  const inspectedCount = state.iterations.length;
  const canInteract =
    !snapshot.isReviewing &&
    !isPlaying &&
    state.foundIndex === null &&
    !snapshot.isRangeEmpty;

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    if (state.iterations.length === 0) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setInterval(() => {
      setState((prev) => {
        if (prev.reviewIndex === null) {
          return { ...prev, reviewIndex: 0 };
        }
        if (prev.reviewIndex < prev.iterations.length - 1) {
          return { ...prev, reviewIndex: prev.reviewIndex + 1 };
        }
        setIsPlaying(false);
        return { ...prev, reviewIndex: null };
      });
    }, 1100);

    return () => window.clearInterval(timer);
  }, [isPlaying, state.iterations.length]);

  const handleTileClick = (index: number) => {
    if (!canInteract) {
      return;
    }
    setState((prev) => selectMidpoint(prev, index));
  };

  const handleComparison = (choice: ComparisonChoice) => {
    setState((prev) => applyComparison(prev, values, choice));
  };

  const handlePrevious = () => {
    setIsPlaying(false);
    setState((prev) => stepPrevious(prev));
  };

  const handleNext = () => {
    setIsPlaying(false);
    setState((prev) => stepNext(prev));
  };

  const handlePlayToggle = () => {
    if (state.iterations.length === 0) {
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    setState((prev) => ({ ...prev, reviewIndex: 0 }));
    setIsPlaying(true);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setState(createInitialVisualizerState(values.length));
  };

  const canGoPrevious =
    state.iterations.length > 0 && (state.reviewIndex === null || state.reviewIndex > 0);
  const canGoNext = state.reviewIndex !== null;

  return (
    <section className="trace-card trace-stack" aria-labelledby="visualizer-heading">
      <div className="viz-header">
        <div>
          <span className="trace-eyebrow">2D Visualizer</span>
          <h2 id="visualizer-heading">Search Range &amp; Midpoint Trace</h2>
        </div>

        <div className="viz-stats">
          <span className="viz-stat-pill">Target: {target}</span>
          <span className="viz-stat-pill">
            Range: {snapshot.isRangeEmpty ? 'Empty' : `${snapshot.low}–${snapshot.high}`}
          </span>
          <span className="viz-stat-pill">Inspected: {inspectedCount}</span>
        </div>
      </div>

      <div className="viz-board-scroll">
        <div className="viz-board" role="region" aria-label="Binary Search 2D pointer tracks">
          {/* LOW Track */}
          <div className="viz-track" aria-label="LOW pointer track">
            <span className="viz-track-label">LOW</span>
            {values.map((_, index) => (
              <div className="viz-pointer-slot" key={`low-${index}`}>
                {snapshot.low === index && (
                  <span className="viz-pointer viz-pointer--low">LOW</span>
                )}
              </div>
            ))}
          </div>

          {/* MID Track */}
          <div className="viz-track" aria-label="MID pointer track">
            <span className="viz-track-label">MID</span>
            {values.map((_, index) => (
              <div className="viz-pointer-slot" key={`mid-${index}`}>
                {snapshot.mid === index && (
                  <span className="viz-pointer viz-pointer--mid">MID</span>
                )}
              </div>
            ))}
          </div>

          {/* HIGH Track */}
          <div className="viz-track" aria-label="HIGH pointer track">
            <span className="viz-track-label">HIGH</span>
            {values.map((_, index) => (
              <div className="viz-pointer-slot" key={`high-${index}`}>
                {snapshot.high === index && (
                  <span className="viz-pointer viz-pointer--high">HIGH</span>
                )}
              </div>
            ))}
          </div>

          {/* Array Values */}
          <div className="viz-track" aria-label="Array values">
            <span className="viz-track-label">VAL</span>
            {values.map((value, index) => {
              const inRange = index >= snapshot.low && index <= snapshot.high;
              const isSelected = snapshot.mid === index;
              const isFound = snapshot.foundIndex === index;

              const tileClasses = [
                'viz-tile',
                inRange ? 'viz-tile--in-range' : 'viz-tile--out-of-range',
                isSelected && !isFound ? 'viz-tile--selected' : '',
                isFound ? 'viz-tile--found' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <button
                  key={`val-${index}`}
                  type="button"
                  className={tileClasses}
                  disabled={!canInteract || !inRange}
                  onClick={() => handleTileClick(index)}
                  aria-label={`Index ${index}, value ${value}${inRange ? '' : ', outside active range'}`}
                  aria-pressed={isSelected}
                >
                  {value}
                </button>
              );
            })}
          </div>

          {/* Index Labels */}
          <div className="viz-track" aria-label="Array indices">
            <span className="viz-track-label">IDX</span>
            {values.map((_, index) => {
              const inRange = index >= snapshot.low && index <= snapshot.high;
              return (
                <span
                  key={`idx-${index}`}
                  className={`viz-index-cell ${inRange ? '' : 'viz-index-cell--muted'}`}
                >
                  {index}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Decision / Status Box */}
      <div className="viz-action-box" aria-live="polite">
        {snapshot.isReviewing ? (
          <>
            <p className="viz-action-title">
              Reviewing Iteration {(state.reviewIndex ?? 0) + 1} of {state.iterations.length}
            </p>
            <p className="viz-action-desc">
              Range [{snapshot.low}..{snapshot.high}], selected MID idx {snapshot.mid} (value{' '}
              {snapshot.mid !== null ? values[snapshot.mid] : ''}) —{' '}
              {snapshot.comparison ? formatComparisonLabel(snapshot.comparison) : ''}.
            </p>
          </>
        ) : state.foundIndex !== null ? (
          <>
            <p className="viz-action-title">
              Position idx {state.foundIndex} (value {values[state.foundIndex]}) marked as found
            </p>
            <p className="viz-action-desc">
              You have recorded {inspectedCount} midpoint{' '}
              {inspectedCount === 1 ? 'inspection' : 'inspections'}. Review your steps or reset
              to trace again.
            </p>
          </>
        ) : snapshot.isRangeEmpty ? (
          <>
            <p className="viz-action-title">
              Search range is empty (LOW {snapshot.low} &gt; HIGH {snapshot.high})
            </p>
            <p className="viz-action-desc">
              No indices remain in the active range. Use Previous, Next, or Reset to review or
              restart your trace.
            </p>
          </>
        ) : state.selectedMid !== null ? (
          <>
            <p className="viz-action-title">
              Selected MID: idx {state.selectedMid} (value {values[state.selectedMid]})
            </p>
            <p className="viz-action-desc">
              Compare the selected value ({values[state.selectedMid]}) with target {target}:
            </p>
            <div className="viz-decision-row">
              <button
                type="button"
                className="trace-btn trace-btn--secondary"
                onClick={() => handleComparison('greater')}
              >
                Target is greater
              </button>
              <button
                type="button"
                className="trace-btn trace-btn--secondary"
                onClick={() => handleComparison('smaller')}
              >
                Target is smaller
              </button>
              <button
                type="button"
                className="trace-btn trace-btn--primary"
                onClick={() => handleComparison('match')}
              >
                Values match
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="viz-action-title">Select your proposed MID</p>
            <p className="viz-action-desc">
              Click any highlighted array tile between index {snapshot.low} and index{' '}
              {snapshot.high}.
            </p>
          </>
        )}
      </div>

      {/* Review & Playback Controls */}
      <div className="viz-controls">
        <div className="viz-control-group">
          <button
            type="button"
            className="trace-btn trace-btn--secondary"
            disabled={!canGoPrevious}
            onClick={handlePrevious}
          >
            Previous
          </button>
          <button
            type="button"
            className="trace-btn trace-btn--secondary"
            disabled={!canGoNext}
            onClick={handleNext}
          >
            Next
          </button>
          <button
            type="button"
            className="trace-btn trace-btn--secondary"
            disabled={state.iterations.length === 0}
            onClick={handlePlayToggle}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
        </div>

        <button
          type="button"
          className="trace-btn trace-btn--ghost"
          onClick={handleReset}
        >
          Reset
        </button>
      </div>

      {/* Iteration History */}
      <div className="trace-stack">
        <span className="trace-label" style={{ marginBottom: 0 }}>
          Iteration History
        </span>
        {state.iterations.length === 0 ? (
          <p className="trace-helper" style={{ marginTop: 0 }}>
            No iterations recorded yet. Select a midpoint and choose a comparison to record
            your first step.
          </p>
        ) : (
          <ul className="viz-history-list">
            {state.iterations.map((item, idx) => {
              const isActive = state.reviewIndex === idx;
              return (
                <li
                  key={item.stepNumber}
                  className={`viz-history-item ${isActive ? 'viz-history-item--active' : ''}`}
                >
                  <span className="viz-history-step">Step {item.stepNumber}</span>
                  <span className="viz-history-meta">
                    LOW={item.low}, HIGH={item.high}, MID={item.mid} (val {item.midValue})
                  </span>
                  <span>{formatComparisonLabel(item.comparison)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
