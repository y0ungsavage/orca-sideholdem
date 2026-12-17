import { readStored, writeStored } from '../lib/storage';

export interface TutorialProgress {
  rankingsViewed: boolean;
  quizCompleted: boolean;
  completedLessons: number[];
  sandboxHandsPlayed?: number;
}

export const TUTORIAL_PROGRESS_STORAGE_KEY = 'side_holdem_tutorial_progress_v1';

export const DEFAULT_TUTORIAL_PROGRESS: TutorialProgress = {
  rankingsViewed: false,
  quizCompleted: false,
  completedLessons: [],
  sandboxHandsPlayed: 0,
};

export function normalizeTutorialProgress(raw: unknown): TutorialProgress {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_TUTORIAL_PROGRESS, completedLessons: [] };
  }

  const record = raw as Partial<TutorialProgress>;
  const lessons = Array.isArray(record.completedLessons)
    ? Array.from(
        new Set(
          record.completedLessons.filter(
            (id): id is number => Number.isInteger(id) && id >= 1 && id <= 3
          )
        )
      ).sort((a, b) => a - b)
    : [];

  const normalized: TutorialProgress = {
    rankingsViewed: Boolean(record.rankingsViewed),
    quizCompleted: Boolean(record.quizCompleted),
    completedLessons: lessons,
  };

  if (record.sandboxHandsPlayed !== undefined) {
    const rawCount = Number(record.sandboxHandsPlayed);
    normalized.sandboxHandsPlayed =
      Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
  }

  return normalized;
}

export async function loadTutorialProgress(): Promise<TutorialProgress> {
  const raw = await readStored<unknown>(TUTORIAL_PROGRESS_STORAGE_KEY);
  return normalizeTutorialProgress(raw);
}

export async function saveTutorialProgress(progress: TutorialProgress): Promise<void> {
  await writeStored(TUTORIAL_PROGRESS_STORAGE_KEY, normalizeTutorialProgress(progress));
}
