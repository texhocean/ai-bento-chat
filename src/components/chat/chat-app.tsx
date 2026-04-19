'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Image from 'next/image';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Camera,
  FolderPlus,
  LoaderCircle,
  Paperclip,
  Plus,
  Send,
  Settings,
  StopCircle,
  Trash2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { fetchModels, streamChatCompletion } from '@/lib/openai';
import { cn, formatDateLabel, uid } from '@/lib/utils';
import { useChatStore } from '@/store/use-chat-store';
import { useSettingsStore } from '@/store/use-settings-store';
import type { ApiMode, Attachment, ChatMessage, ThemeMode } from '@/types/chat';

const API_MODE_OPTIONS: Array<{ value: ApiMode; label: string; hint: string; placeholder: string }> = [
  {
    value: 'openai-chat',
    label: 'OpenAI Chat Completions',
    hint: '兼容 /v1/chat/completions 和 /v1/models',
    placeholder: 'https://api.openai.com'
  },
  {
    value: 'openai-responses',
    label: 'OpenAI Responses API',
    hint: '兼容 /v1/responses，并使用 /v1/models 拉取模型',
    placeholder: 'https://api.openai.com'
  },
  {
    value: 'gemini-openai',
    label: 'Gemini OpenAI 兼容',
    hint: '会自动补到 /v1beta/openai，无需手动填写后缀',
    placeholder: 'https://generativelanguage.googleapis.com'
  }
];

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function toAttachment(file: File): Promise<Attachment> {
  const isImage = file.type.startsWith('image/');
  return {
    id: uid('att'),
    kind: isImage ? 'image' : 'document',
    name: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    dataUrl: isImage ? await readAsDataUrl(file) : undefined
  };
}

function themeToChecked(theme: ThemeMode) {
  if (theme === 'system') {
    return typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false;
  }
  return theme === 'dark';
}

function isAbortError(error: unknown) {
  return error instanceof DOMException
    ? error.name === 'AbortError'
    : error instanceof Error && error.name === 'AbortError';
}

function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24 }}
      className={cn('flex w-full', isUser ? 'justify-end' : 'justify-center')}
    >
      <div
        className={cn(
          isUser
            ? 'max-w-[82%] rounded-[1.6rem] bg-accent px-5 py-3 text-white md:max-w-[72%]'
            : 'relative w-full max-w-[680px] px-4 text-left md:px-8',
          !isUser ? 'pt-11' : ''
        )}
      >
        {!isUser ? (
          <div
            className={cn(
              'absolute left-0 top-0 flex items-center gap-3 px-1 text-left sm:left-[-0.5rem] md:left-[-2rem]',
              message.isStreaming ? 'stream-status-mask overflow-hidden rounded-2xl' : ''
            )}
          >
            <Image
              src="/psyduck-rounded.png"
              alt={message.isStreaming ? '正在输出' : '输出完成'}
              width={28}
              height={28}
              className="rounded-xl"
            />
            <span className="text-sm font-medium text-muted">{message.isStreaming ? '正在输出' : '输出完成'}</span>
          </div>
        ) : null}

        {message.attachments?.length ? (
          <div className={cn('mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2', isUser ? '' : 'mx-auto max-w-[480px]')}>
            {message.attachments.map((item) =>
              item.kind === 'image' && item.dataUrl ? (
                <img key={item.id} src={item.dataUrl} alt={item.name} className="h-28 w-full rounded-2xl object-cover" />
              ) : (
                <div key={item.id} className={cn('rounded-2xl px-3 py-2 text-sm', isUser ? 'bg-white/16' : 'bg-black/5 dark:bg-white/10')}>
                  {item.name}
                </div>
              )
            )}
          </div>
        ) : null}

        <div className={cn('markdown', isUser ? 'text-white [&_code]:bg-white/20' : 'text-text [&>*]:mx-auto [&>*]:max-w-[680px] [&>*]:text-left [&_pre]:text-left [&_ul]:text-left [&_ol]:text-left [&_blockquote]:text-left')}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content || (message.isStreaming ? '...' : '')}</ReactMarkdown>
        </div>
        <div className={cn('mt-2 text-xs', isUser ? 'text-right text-white/80' : 'text-left text-muted')}>{formatDateLabel(message.createdAt)}</div>
      </div>
    </motion.div>
  );
}

export function ChatApp() {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const latestSettingsRef = useRef({
    baseUrl: '',
    apiKey: '',
    apiMode: 'openai-chat' as ApiMode,
    selectedModel: ''
  });

  const {
    sessions,
    activeSessionId,
    isHydrated,
    createSession,
    setActiveSession,
    deleteSession,
    addUserMessage,
    appendAssistantChunk,
    finalizeAssistantMessage,
    loadSessions,
    startAssistantMessage
  } = useChatStore();

  const {
    baseUrl,
    apiKey,
    selectedModel,
    apiMode,
    theme,
    models,
    isSettingsOpen,
    setModels,
    setSetting,
    setIsSettingsOpen,
    loadSettings,
    saveSettings,
    setTheme
  } = useSettingsStore();

  const activeSession = useMemo(
    () => sessions.find((session) => session.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const activeApiMode = useMemo(
    () => API_MODE_OPTIONS.find((item) => item.value === apiMode) ?? API_MODE_OPTIONS[0],
    [apiMode]
  );

  const isModelAvailable = useMemo(
    () => Boolean(selectedModel && !modelsError && models.some((model) => model.id === selectedModel)),
    [models, modelsError, selectedModel]
  );

  useEffect(() => {
    latestSettingsRef.current = {
      baseUrl,
      apiKey,
      apiMode,
      selectedModel
    };
  }, [baseUrl, apiKey, apiMode, selectedModel]);

  const syncModels = async (overrides?: Partial<typeof latestSettingsRef.current>) => {
    const current = {
      ...latestSettingsRef.current,
      ...overrides
    };

    if (!current.baseUrl || !current.apiKey) return;
    setModelsLoading(true);
    setModelsError('');
    try {
      const list = await fetchModels(current.baseUrl, current.apiKey, current.apiMode);
      setModels(list);
      if (!list.find((model) => model.id === current.selectedModel)) {
        setSetting('selectedModel', list[0]?.id ?? '');
      }
    } catch (error) {
      setModelsError(error instanceof Error ? error.message : '模型拉取失败');
    } finally {
      setModelsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.all([loadSessions(), loadSettings()]);
  }, [loadSessions, loadSettings]);

  useEffect(() => {
    if (!isHydrated) return;
    if (!activeSessionId) createSession();
  }, [isHydrated, activeSessionId, createSession]);

  useEffect(() => {
    if (!isSettingsOpen || !baseUrl || !apiKey) return;
    const timer = setTimeout(() => {
      void syncModels({ baseUrl, apiKey, apiMode, selectedModel });
    }, 500);
    return () => clearTimeout(timer);
  }, [isSettingsOpen, baseUrl, apiKey, apiMode, selectedModel]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    container.scrollTo({
      top: container.scrollHeight,
      behavior: 'smooth'
    });
  }, [activeSession?.messages, isSending]);

  const onPickFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const next = await Promise.all(files.map(toAttachment));
    setAttachments((prev) => [...prev, ...next]);
  };

  const onSend = async () => {
    if (isSending) return;
    if (!input.trim() && attachments.length === 0) return;
    if (!baseUrl || !apiKey || !selectedModel) {
      setIsSettingsOpen(true);
      return;
    }

    const userMessage = addUserMessage(input, attachments);
    setInput('');
    setAttachments([]);
    if (!userMessage) return;

    const assistantMessage = startAssistantMessage();
    if (!assistantMessage) return;

    setIsSending(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      const state = useChatStore.getState();
      const current = state.sessions.find((session) => session.id === state.activeSessionId);
      if (!current) throw new Error('会话不存在');

      await streamChatCompletion({
        apiMode: latestSettingsRef.current.apiMode,
        baseUrl: latestSettingsRef.current.baseUrl,
        apiKey: latestSettingsRef.current.apiKey,
        model: latestSettingsRef.current.selectedModel,
        messages: current.messages,
        signal: controller.signal,
        onDelta: (chunk) => appendAssistantChunk(assistantMessage.id, chunk)
      });
    } catch (error) {
      if (isAbortError(error)) {
        return;
      }

      appendAssistantChunk(
        assistantMessage.id,
        `\n\n> 请求失败：${error instanceof Error ? error.message : '未知错误'}`
      );
    } finally {
      abortControllerRef.current = null;
      finalizeAssistantMessage(assistantMessage.id);
      setIsSending(false);
    }
  };

  const onToggleSend = async () => {
    if (isSending) {
      abortControllerRef.current?.abort();
      return;
    }

    await onSend();
  };

  return (
    <div className="mx-auto flex h-dvh max-w-[1280px] flex-col gap-3 overflow-hidden px-3 py-3 md:h-screen md:flex-row md:justify-center md:gap-5 md:px-6 md:py-6">
      <AnimatePresence>
        {(sidebarOpen || typeof window === 'undefined') && (
          <motion.aside
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -20, opacity: 0 }}
            className="fixed inset-y-3 left-3 z-40 w-[calc(100vw-1.5rem)] max-w-sm rounded-[2rem] border border-border bg-card/95 p-4 shadow-float backdrop-blur md:static md:inset-auto md:z-auto md:block md:w-80 md:max-w-none"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">会话</h2>
              <Button size="sm" variant="soft" onClick={() => createSession()}>
                <Plus className="h-[18px] w-[18px]" />新建
              </Button>
            </div>
            <div className="space-y-2.5 overflow-y-auto pr-1" style={{ maxHeight: 'calc(100vh - 10rem)' }}>
              {sessions.map((session) => (
                <button
                  key={session.id}
                  onClick={() => {
                    setActiveSession(session.id);
                    setSidebarOpen(false);
                  }}
                  className={cn(
                    'w-full rounded-[1.35rem] border px-4 py-3 text-left transition',
                    session.id === activeSessionId
                      ? 'border-accent bg-accent/10'
                      : 'border-border bg-transparent hover:bg-black/5 dark:hover:bg-white/10'
                  )}
                >
                  <div className="truncate text-[15px] font-medium">{session.title}</div>
                  <div className="mt-2 flex items-center justify-between text-sm text-muted">
                    <span>{formatDateLabel(session.updatedAt)}</span>
                    <Trash2
                      className="h-[18px] w-[18px]"
                      onClick={(event) => {
                        event.stopPropagation();
                        void deleteSession(session.id);
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[2rem] bg-card/80 p-3 shadow-float backdrop-blur md:max-w-[880px] md:flex-[0_1_880px] md:p-5">
        <div className="mb-3 flex items-center gap-2 md:mb-4 md:gap-3">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSidebarOpen((v) => !v)}>
            <FolderPlus className="h-[22px] w-[22px]" />
          </Button>
          <h1 className="min-w-0 truncate text-sm font-semibold sm:text-base md:text-lg">AI Bento Chat</h1>
          <div className="ml-auto flex items-center gap-2 md:gap-3">
            <span className="hidden text-sm text-muted sm:inline">深色</span>
            <Switch
              checked={themeToChecked(theme)}
              onCheckedChange={(checked) => {
                setTheme(checked ? 'dark' : 'light');
                void saveSettings();
              }}
            />
            <Button variant="outline" size="icon" onClick={() => setIsSettingsOpen(true)}>
              <Settings className="h-[18px] w-[18px]" />
            </Button>
          </div>
        </div>

        <div ref={messagesContainerRef} className="chat-scroll flex-1 space-y-4 overflow-y-auto rounded-[2rem] bg-surface/60 p-3 sm:p-4 md:space-y-5 md:p-6">
          <AnimatePresence mode="popLayout">
            {activeSession?.messages.map((message) => (
              <ChatBubble key={message.id} message={message} />
            ))}
          </AnimatePresence>
        </div>

        <div className="mt-3 rounded-[2rem] bg-card px-2 py-2 shadow-card md:mt-4">
          {attachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2.5 px-3 pt-2">
              {attachments.map((item) => (
                <div key={item.id} className="flex items-center gap-2 rounded-2xl bg-black/5 px-3 py-2 text-sm dark:bg-white/10">
                  <span className="max-w-36 truncate">{item.name}</span>
                  <button onClick={() => setAttachments((prev) => prev.filter((v) => v.id !== item.id))}>x</button>
                </div>
              ))}
            </div>
          )}
          <div className="rounded-[1.7rem] bg-surface px-3 pb-3 pt-4 sm:px-4 md:px-5 md:pb-4 md:pt-5">
            <Textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && event.ctrlKey) {
                  event.preventDefault();
                  void onSend();
                }
              }}
              placeholder="输入你的消息，支持 Markdown..."
              className="min-h-28 resize-none border-0 bg-transparent px-3 pb-2 pt-3 leading-7 shadow-none"
            />
            <div className="mt-4 flex flex-wrap items-center gap-2 sm:gap-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.txt,.md"
              className="hidden"
              onChange={(event) => void onPickFiles(event.target.files)}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(event) => void onPickFiles(event.target.files)}
            />
            <Button variant="soft" size="icon" onClick={() => fileInputRef.current?.click()}>
              <Paperclip className="h-[18px] w-[18px]" />
            </Button>
            <Button variant="soft" size="icon" onClick={() => cameraInputRef.current?.click()}>
              <Camera className="h-[18px] w-[18px]" />
            </Button>
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:min-w-[220px] sm:flex-none">
              <span
                className={cn(
                  'h-2.5 w-2.5 rounded-full transition-colors',
                  isModelAvailable ? 'bg-green-500 shadow-[0_0_12px_rgba(34,197,94,0.6)]' : 'bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.55)]'
                )}
              />
              <Button
                variant="soft"
                className="h-11 min-w-0 flex-1 justify-start overflow-hidden px-3 sm:w-44 sm:flex-none sm:px-4"
                onClick={() => setIsModelPickerOpen(true)}
                title={selectedModel ? `当前选择的模型：${selectedModel}` : '当前选择的模型：请选择模型'}
              >
                <span className="truncate">{selectedModel ? `当前选择模型：${selectedModel}` : '当前选择的模型：请选择模型'}</span>
              </Button>
            </div>
            <div className="hidden flex-1 sm:block" />
            <Button className="w-full justify-center sm:ml-auto sm:w-auto" onClick={() => void onToggleSend()}>
              {isSending ? <StopCircle className="h-[18px] w-[18px]" /> : <Send className="h-[18px] w-[18px]" />}
              {isSending ? '停止输出' : 'Ctrl + Enter 发送'}
            </Button>
            </div>
          </div>
        </div>
      </main>

      <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <DialogContent>
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <DialogHeader>
              <DialogTitle>模型与 API 设置</DialogTitle>
              <DialogDescription>填写 OpenAI 兼容接口地址和 Key，并自动拉取模型列表。</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm text-muted">API 模式</label>
                <Select
                  value={apiMode}
                  onValueChange={(value) => {
                    latestSettingsRef.current.apiMode = value as ApiMode;
                    setSetting('apiMode', value as ApiMode);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="请选择 API 模式" />
                  </SelectTrigger>
                  <SelectContent>
                    {API_MODE_OPTIONS.map((mode) => (
                      <SelectItem key={mode.value} value={mode.value}>
                        {mode.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted">{activeApiMode.hint}</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm text-muted">Base URL</label>
                <Input
                  value={baseUrl}
                  onChange={(event) => {
                    const value = event.target.value;
                    latestSettingsRef.current.baseUrl = value;
                    setSetting('baseUrl', value);
                  }}
                  placeholder={activeApiMode.placeholder}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm text-muted">API Key</label>
                <Input
                  type="password"
                  value={apiKey}
                  onChange={(event) => {
                    const value = event.target.value;
                    latestSettingsRef.current.apiKey = value;
                    setSetting('apiKey', value);
                  }}
                  placeholder="sk-..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm text-muted">模型</label>
                <Select
                  value={selectedModel}
                  onValueChange={(value) => {
                    latestSettingsRef.current.selectedModel = value;
                    setSetting('selectedModel', value);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="请选择模型" />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        {model.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-3 text-sm text-muted">
                <span>{modelsLoading ? '正在拉取模型...' : modelsError || `${models.length} 个模型`}</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void syncModels({
                      baseUrl: latestSettingsRef.current.baseUrl,
                      apiKey: latestSettingsRef.current.apiKey,
                      apiMode: latestSettingsRef.current.apiMode,
                      selectedModel: latestSettingsRef.current.selectedModel
                    })
                  }
                >
                  刷新模型
                </Button>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[15px]">跟随系统主题</span>
                <Switch
                  checked={theme === 'system'}
                  onCheckedChange={(checked) => setTheme(checked ? 'system' : theme === 'system' ? 'light' : theme)}
                />
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => {
                    void saveSettings();
                    setIsSettingsOpen(false);
                  }}
                >
                  保存
                </Button>
              </div>
            </div>
          </motion.div>
        </DialogContent>
      </Dialog>

      <Dialog open={isModelPickerOpen} onOpenChange={setIsModelPickerOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>切换模型</DialogTitle>
            <DialogDescription>直接选择已拉取到的模型，也可以在这里刷新模型列表。</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center gap-3 text-sm text-muted">
              <span>{modelsLoading ? '正在拉取模型...' : modelsError || `${models.length} 个模型`}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void syncModels({
                    baseUrl: latestSettingsRef.current.baseUrl,
                    apiKey: latestSettingsRef.current.apiKey,
                    apiMode: latestSettingsRef.current.apiMode,
                    selectedModel: latestSettingsRef.current.selectedModel
                  })
                }
              >
                刷新模型
              </Button>
            </div>

            <div className="chat-scroll max-h-[360px] space-y-2 overflow-y-auto pr-1">
              {models.length > 0 ? (
                models.map((model) => (
                  <button
                    key={model.id}
                    onClick={() => {
                      latestSettingsRef.current.selectedModel = model.id;
                      setSetting('selectedModel', model.id);
                      setIsModelPickerOpen(false);
                    }}
                    className={cn(
                      'w-full rounded-2xl border px-4 py-3 text-left transition',
                      model.id === selectedModel
                        ? 'border-accent bg-accent/10 text-text'
                        : 'border-border hover:bg-black/5 dark:hover:bg-white/10'
                    )}
                    title={model.id}
                  >
                    <div className="truncate text-[15px] font-medium">{model.id}</div>
                    {model.ownedBy ? <div className="mt-1 truncate text-sm text-muted">{model.ownedBy}</div> : null}
                  </button>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
                  {modelsLoading ? '正在拉取模型列表...' : '暂无可选模型，请先刷新模型列表。'}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
