export interface TutorialProgress {
  rankingsViewed: boolean;
  quizCompleted: boolean;
  completedLessons: number[];
}

export const TUTORIAL_PROGRESS_STORAGE_KEY = 'side_holdem_tutorial_progress_v1';

export const DEFAULT_TUTORIAL_PROGRESS: TutorialProgress = {
  rankingsViewed: false,
  quizCompleted: false,
  completedLessons: [],
};

interface ChromeStorageLocalLike {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
}

function getChromeStorageLocal(): ChromeStorageLocalLike | null {
  const g = globalThis as unknown as {
    chrome?: {
      storage?: {
        local?: ChromeStorageLocalLike;
      };
    };
  };
  return g.chrome?.storage?.local ?? null;
}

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

  return {
    rankingsViewed: Boolean(record.rankingsViewed),
    quizCompleted: Boolean(record.quizCompleted),
    completedLessons: lessons,
  };
}

export async function loadTutorialProgress(): Promise<TutorialProgress> {
  try {
    const chromeLocal = getChromeStorageLocal();
    if (chromeLocal) {
      const result = await chromeLocal.get(TUTORIAL_PROGRESS_STORAGE_KEY);
      return normalizeTutorialProgress(result?.[TUTORIAL_PROGRESS_STORAGE_KEY]);
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TUTORIAL_PROGRESS_STORAGE_KEY);
      if (raw) {
        return normalizeTutorialProgress(JSON.parse(raw));
      }
    }
  } catch {
    // Ignore storage read failures
  }

  return { ...DEFAULT_TUTORIAL_PROGRESS, completedLessons: [] };
}

export async function saveTutorialProgress(progress: TutorialProgress): Promise<void> {
  const normalized = normalizeTutorialProgress(progress);

  try {
    const chromeLocal = getChromeStorageLocal();
    if (chromeLocal) {
      await chromeLocal.set({ [TUTORIAL_PROGRESS_STORAGE_KEY]: normalized });
      return;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TUTORIAL_PROGRESS_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage write failures
  }
}
