export type ThemeMode = 'light' | 'dark' | 'system';
export type ApiMode = 'openai-chat' | 'openai-responses' | 'gemini-openai';

export type AttachmentKind = 'image' | 'document';

export interface Attachment {
  id: string;
  kind: AttachmentKind;
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  url?: string;
}

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  attachments?: Attachment[];
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ModelOption {
  id: string;
  ownedBy?: string;
}

export interface AppSettings {
  baseUrl: string;
  apiKey: string;
  selectedModel: string;
  apiMode: ApiMode;
  theme: ThemeMode;
}
