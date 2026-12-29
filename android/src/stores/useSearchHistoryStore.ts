import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';

const STORAGE_KEY = 'aura_search_history_v1';
const MAX_HISTORY_ITEMS = 50;

interface SearchHistoryState {
  history: string[];
  isLoaded: boolean;
  loadHistory: () => Promise<void>;
  addQuery: (rawQuery: string) => Promise<void>;
  removeQuery: (queryToRemove: string) => Promise<void>;
  clearHistory: () => Promise<void>;
}

export const useSearchHistoryStore = create<SearchHistoryState>((set, get) => ({
  history: [],
  isLoaded: false,

  loadHistory: async () => {
    try {
      const stored = await idbGet<string[]>(STORAGE_KEY);
      if (Array.isArray(stored)) {
        set({ history: stored.slice(0, MAX_HISTORY_ITEMS), isLoaded: true });
      } else {
        set({ history: [], isLoaded: true });
      }
    } catch (err) {
      console.warn('[useSearchHistoryStore] Failed to load search history:', err);
      set({ history: [], isLoaded: true });
    }
  },

  addQuery: async (rawQuery: string) => {
    const trimmed = (rawQuery || '').trim();
    // Do not record empty queries or single character keystrokes
    if (trimmed.length < 2) return;

    const current = get().history;
    const lower = trimmed.toLowerCase();

    // Deduplicate case-insensitively and move latest to top
    const filtered = current.filter((item) => item.toLowerCase() !== lower);
    const updated = [trimmed, ...filtered].slice(0, MAX_HISTORY_ITEMS);

    set({ history: updated });

    try {
      await idbSet(STORAGE_KEY, updated);
    } catch (err) {
      console.warn('[useSearchHistoryStore] Failed to persist search history:', err);
    }
  },

  removeQuery: async (queryToRemove: string) => {
    const lower = queryToRemove.toLowerCase().trim();
    const updated = get().history.filter((item) => item.toLowerCase() !== lower);

    set({ history: updated });

    try {
      await idbSet(STORAGE_KEY, updated);
    } catch (err) {
      console.warn('[useSearchHistoryStore] Failed to update search history:', err);
    }
  },

  clearHistory: async () => {
    set({ history: [] });

    try {
      await idbSet(STORAGE_KEY, []);
    } catch (err) {
      console.warn('[useSearchHistoryStore] Failed to clear search history:', err);
    }
  },
}));

// Initialize eagerly on module load
useSearchHistoryStore.getState().loadHistory().catch(() => {});
