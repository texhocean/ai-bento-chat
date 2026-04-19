'use client';

import { create } from 'zustand';
import { deleteSessionById, getAllSessions, putSession } from '@/lib/idb';
import { guessTitle, uid } from '@/lib/utils';
import type { Attachment, ChatMessage, ChatSession } from '@/types/chat';

interface ChatState {
  sessions: ChatSession[];
  activeSessionId: string | null;
  isHydrated: boolean;
  createSession: () => ChatSession;
  setActiveSession: (id: string) => void;
  deleteSession: (id: string) => Promise<void>;
  addUserMessage: (content: string, attachments: Attachment[]) => ChatMessage | null;
  startAssistantMessage: () => ChatMessage | null;
  appendAssistantChunk: (messageId: string, chunk: string) => void;
  finalizeAssistantMessage: (messageId: string) => void;
  loadSessions: () => Promise<void>;
}

function now() {
  return new Date().toISOString();
}

function persistSession(session: ChatSession) {
  void putSession(session);
}

export const useChatStore = create<ChatState>((set, get) => ({
  sessions: [],
  activeSessionId: null,
  isHydrated: false,
  createSession: () => {
    const created: ChatSession = {
      id: uid('session'),
      title: '新会话',
      createdAt: now(),
      updatedAt: now(),
      messages: []
    };
    set((state) => ({
      sessions: [created, ...state.sessions],
      activeSessionId: created.id
    }));
    persistSession(created);
    return created;
  },
  setActiveSession: (id) => set({ activeSessionId: id }),
  deleteSession: async (id) => {
    await deleteSessionById(id);
    set((state) => {
      const sessions = state.sessions.filter((session) => session.id !== id);
      const nextActive = state.activeSessionId === id ? sessions[0]?.id ?? null : state.activeSessionId;
      return { sessions, activeSessionId: nextActive };
    });
  },
  addUserMessage: (content, attachments) => {
    let active = get().sessions.find((session) => session.id === get().activeSessionId);
    if (!active) {
      active = get().createSession();
    }

    const message: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      content,
      attachments,
      createdAt: now()
    };

    const updated: ChatSession = {
      ...active,
      title: active.messages.length === 0 ? guessTitle(content) : active.title,
      updatedAt: now(),
      messages: [...active.messages, message]
    };

    set((state) => ({
      sessions: state.sessions.map((session) => (session.id === active.id ? updated : session))
    }));
    persistSession(updated);
    return message;
  },
  startAssistantMessage: () => {
    const active = get().sessions.find((session) => session.id === get().activeSessionId);
    if (!active) return null;

    const message: ChatMessage = {
      id: uid('msg'),
      role: 'assistant',
      content: '',
      createdAt: now(),
      isStreaming: true
    };

    const updated: ChatSession = {
      ...active,
      updatedAt: now(),
      messages: [...active.messages, message]
    };

    set((state) => ({
      sessions: state.sessions.map((session) => (session.id === active.id ? updated : session))
    }));
    persistSession(updated);
    return message;
  },
  appendAssistantChunk: (messageId, chunk) => {
    const active = get().sessions.find((session) => session.id === get().activeSessionId);
    if (!active) return;

    const updated: ChatSession = {
      ...active,
      updatedAt: now(),
      messages: active.messages.map((message) =>
        message.id === messageId ? { ...message, content: message.content + chunk } : message
      )
    };

    set((state) => ({
      sessions: state.sessions.map((session) => (session.id === active.id ? updated : session))
    }));
    persistSession(updated);
  },
  finalizeAssistantMessage: (messageId) => {
    const active = get().sessions.find((session) => session.id === get().activeSessionId);
    if (!active) return;

    const updated: ChatSession = {
      ...active,
      updatedAt: now(),
      messages: active.messages.map((message) =>
        message.id === messageId ? { ...message, isStreaming: false } : message
      )
    };

    set((state) => ({
      sessions: state.sessions
        .map((session) => (session.id === active.id ? updated : session))
        .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
    }));
    persistSession(updated);
  },
  loadSessions: async () => {
    const sessions = await getAllSessions().catch(() => []);
    set({
      sessions,
      activeSessionId: sessions[0]?.id ?? null,
      isHydrated: true
    });
  }
}));
