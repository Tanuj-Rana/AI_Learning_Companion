export type ComparisonChoice = 'greater' | 'smaller' | 'match';

export interface IterationRecord {
  stepNumber: number;
  low: number;
  high: number;
  mid: number;
  midValue: number;
  comparison: ComparisonChoice;
  nextLow: number;
  nextHigh: number;
  markedFound: boolean;
}

export interface VisualizerState {
  low: number;
  high: number;
  selectedMid: number | null;
  foundIndex: number | null;
  iterations: IterationRecord[];
  reviewIndex: number | null;
}

export interface DisplaySnapshot {
  low: number;
  high: number;
  mid: number | null;
  foundIndex: number | null;
  comparison: ComparisonChoice | null;
  isReviewing: boolean;
  isRangeEmpty: boolean;
}

export function createInitialVisualizerState(length: number): VisualizerState {
  return {
    low: 0,
    high: Math.max(0, length - 1),
    selectedMid: null,
    foundIndex: null,
    iterations: [],
    reviewIndex: null,
  };
}

export function selectMidpoint(state: VisualizerState, index: number): VisualizerState {
  if (state.reviewIndex !== null || state.foundIndex !== null) {
    return state;
  }
  if (state.low > state.high) {
    return state;
  }
  if (index < state.low || index > state.high) {
    return state;
  }
  return {
    ...state,
    selectedMid: index,
  };
}

export function applyComparison(
  state: VisualizerState,
  values: readonly number[],
  choice: ComparisonChoice
): VisualizerState {
  if (
    state.reviewIndex !== null ||
    state.foundIndex !== null ||
    state.selectedMid === null ||
    state.low > state.high
  ) {
    return state;
  }

  const mid = state.selectedMid;
  const nextLow = choice === 'greater' ? mid + 1 : state.low;
  const nextHigh = choice === 'smaller' ? mid - 1 : state.high;
  const markedFound = choice === 'match';

  const record: IterationRecord = {
    stepNumber: state.iterations.length + 1,
    low: state.low,
    high: state.high,
    mid,
    midValue: values[mid],
    comparison: choice,
    nextLow,
    nextHigh,
    markedFound,
  };

  return {
    low: nextLow,
    high: nextHigh,
    selectedMid: null,
    foundIndex: markedFound ? mid : null,
    iterations: [...state.iterations, record],
    reviewIndex: null,
  };
}

export function stepPrevious(state: VisualizerState): VisualizerState {
  if (state.iterations.length === 0) {
    return state;
  }
  if (state.reviewIndex === null) {
    return {
      ...state,
      reviewIndex: state.iterations.length - 1,
    };
  }
  if (state.reviewIndex > 0) {
    return {
      ...state,
      reviewIndex: state.reviewIndex - 1,
    };
  }
  return state;
}

export function stepNext(state: VisualizerState): VisualizerState {
  if (state.reviewIndex === null) {
    return state;
  }
  if (state.reviewIndex < state.iterations.length - 1) {
    return {
      ...state,
      reviewIndex: state.reviewIndex + 1,
    };
  }
  return {
    ...state,
    reviewIndex: null,
  };
}

export function getDisplaySnapshot(state: VisualizerState): DisplaySnapshot {
  if (state.reviewIndex !== null && state.iterations[state.reviewIndex]) {
    const record = state.iterations[state.reviewIndex];
    return {
      low: record.low,
      high: record.high,
      mid: record.mid,
      foundIndex: record.markedFound ? record.mid : null,
      comparison: record.comparison,
      isReviewing: true,
      isRangeEmpty: record.low > record.high,
    };
  }

  return {
    low: state.low,
    high: state.high,
    mid: state.selectedMid ?? state.foundIndex,
    foundIndex: state.foundIndex,
    comparison: null,
    isReviewing: false,
    isRangeEmpty: state.low > state.high,
  };
}

export function formatComparisonLabel(choice: ComparisonChoice): string {
  switch (choice) {
    case 'greater':
      return 'Target is greater';
    case 'smaller':
      return 'Target is smaller';
    case 'match':
      return 'Values match';
  }
}
