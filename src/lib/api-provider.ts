import type { ApiMode, Attachment, ChatMessage } from '@/types/chat';

interface ResponsesInputPart {
  type: 'input_text' | 'input_image';
  text?: string;
  image_url?: string;
}

interface ResponsesInputMessage {
  role: 'system' | 'user' | 'assistant';
  content: ResponsesInputPart[];
}

export interface ProxyModelRequest {
  apiMode: ApiMode;
  baseUrl: string;
  apiKey: string;
}

export interface ProxyChatRequest extends ProxyModelRequest {
  model: string;
  messages: ChatMessage[];
}

export function trimUrl(value: string) {
  return value.trim().replace(/\/+$/, '');
}

export function trimApiKey(value: string) {
  return value.trim();
}

function stripKnownSuffixes(value: string) {
  return value
    .replace(/\/v1beta\/openai\/models$/i, '')
    .replace(/\/v1beta\/openai\/chat\/completions$/i, '')
    .replace(/\/v1\/models$/i, '')
    .replace(/\/v1\/chat\/completions$/i, '')
    .replace(/\/v1\/responses$/i, '')
    .replace(/\/models$/i, '')
    .replace(/\/chat\/completions$/i, '');
}

export function getApiBase(baseUrl: string, apiMode: ApiMode) {
  const trimmed = trimUrl(baseUrl);
  const stripped = stripKnownSuffixes(trimmed);

  if (!stripped) {
    return '';
  }

  if (apiMode === 'gemini-openai') {
    return stripped.endsWith('/v1beta/openai') ? stripped : `${stripped}/v1beta/openai`;
  }

  return stripped.replace(/\/v1$/i, '');
}

export function withProviderPath(baseUrl: string, apiMode: ApiMode, path: string) {
  return `${getApiBase(baseUrl, apiMode)}${path}`;
}

export function getAuthHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${trimApiKey(apiKey)}`
  };
}

export function assertRequestInputs(baseUrl: string, apiKey: string) {
  if (!trimUrl(baseUrl)) {
    throw new Error('请求失败：Base URL 不能为空。');
  }

  if (!trimApiKey(apiKey)) {
    throw new Error('请求失败：API Key 不能为空。');
  }
}

function toChatCompletionsContent(text: string, attachments: Attachment[] | undefined) {
  if (!attachments?.length) return text;

  const body: Array<Record<string, unknown>> = [{ type: 'text', text }];
  for (const item of attachments) {
    if (item.kind === 'image' && (item.dataUrl || item.url)) {
      body.push({
        type: 'image_url',
        image_url: {
          url: item.dataUrl ?? item.url
        }
      });
    } else {
      body.push({
        type: 'text',
        text: `[document] ${item.name} (${item.mime})`
      });
    }
  }
  return body;
}

function toResponsesContent(text: string, attachments: Attachment[] | undefined): ResponsesInputPart[] {
  const content: ResponsesInputPart[] = [];

  if (text.trim()) {
    content.push({
      type: 'input_text',
      text
    });
  }

  for (const item of attachments ?? []) {
    if (item.kind === 'image' && (item.dataUrl || item.url)) {
      content.push({
        type: 'input_image',
        image_url: item.dataUrl ?? item.url
      });
    } else {
      content.push({
        type: 'input_text',
        text: `[document] ${item.name} (${item.mime})`
      });
    }
  }

  return content.length
    ? content
    : [
        {
          type: 'input_text',
          text: text || ' '
        }
      ];
}

function getRequestMessages(messages: ChatMessage[]) {
  return messages.filter((message) => !(message.role === 'assistant' && message.isStreaming && !message.content.trim()));
}

export function toChatCompletionsMessages(messages: ChatMessage[]) {
  return getRequestMessages(messages).map((message) => ({
    role: message.role,
    content: toChatCompletionsContent(message.content, message.attachments)
  }));
}

export function toResponsesInput(messages: ChatMessage[]): ResponsesInputMessage[] {
  return getRequestMessages(messages).map((message) => ({
    role: message.role,
    content: toResponsesContent(message.content, message.attachments)
  }));
}
