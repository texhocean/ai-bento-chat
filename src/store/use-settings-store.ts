'use client';

import { create } from 'zustand';
import { getSettings, putSettings } from '@/lib/idb';
import type { AppSettings, ModelOption, ThemeMode } from '@/types/chat';

const defaultSettings: AppSettings = {
  baseUrl: 'https://api.openai.com',
  apiKey: '',
  selectedModel: '',
  apiMode: 'openai-chat',
  theme: 'system'
};

interface SettingsState extends AppSettings {
  models: ModelOption[];
  isSettingsOpen: boolean;
  setSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  setModels: (models: ModelOption[]) => void;
  setIsSettingsOpen: (open: boolean) => void;
  loadSettings: () => Promise<void>;
  saveSettings: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
}

function applyTheme(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...defaultSettings,
  models: [],
  isSettingsOpen: false,
  setSetting: (key, value) => set({ [key]: value } as Partial<SettingsState>),
  setModels: (models) => set({ models }),
  setIsSettingsOpen: (isSettingsOpen) => set({ isSettingsOpen }),
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },
  loadSettings: async () => {
    const saved = await getSettings().catch(() => null);
    const merged = { ...defaultSettings, ...(saved ?? {}) };
    applyTheme(merged.theme);
    set(merged);
  },
  saveSettings: async () => {
    const snapshot: AppSettings = {
      baseUrl: get().baseUrl,
      apiKey: get().apiKey,
      selectedModel: get().selectedModel,
      apiMode: get().apiMode,
      theme: get().theme
    };
    await putSettings(snapshot);
  }
}));
