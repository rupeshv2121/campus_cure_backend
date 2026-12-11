export interface FacultyAnswerSignal {
  id: string;
  hasFacultyVerifiedAnswer: boolean;
  hasFacultyApprovedAnswer: boolean;
  hasFacultyResponse: boolean;
}

/** Prioritise faculty-vetted threads without changing relevance order in each tier. */
export const rankByFacultyAnswerSignals = <T extends { id: string }>(
  doubts: T[],
  signals: FacultyAnswerSignal[],
): T[] => {
  const signalsById = new Map(signals.map((signal) => [signal.id, signal]));
  const priority = (id: string) => {
    const signal = signalsById.get(id);
    if (signal?.hasFacultyVerifiedAnswer || signal?.hasFacultyApprovedAnswer) {
      return 2;
    }
    if (signal?.hasFacultyResponse) return 1;
    return 0;
  };

  return [...doubts].sort((a, b) => priority(b.id) - priority(a.id));
};
