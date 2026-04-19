import { NextRequest } from 'next/server';
import {
  assertRequestInputs,
  getAuthHeaders,
  toChatCompletionsMessages,
  toResponsesInput,
  withProviderPath
} from '@/lib/api-provider';
import type { ApiMode, ChatMessage } from '@/types/chat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ProxyChatPayload {
  apiMode: ApiMode;
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
}

export async function POST(request: NextRequest) {
  try {
    const payload = (await request.json()) as ProxyChatPayload;
    assertRequestInputs(payload.baseUrl, payload.apiKey);

    const endpoint =
      payload.apiMode === 'openai-responses'
        ? withProviderPath(payload.baseUrl, payload.apiMode, '/v1/responses')
        : withProviderPath(
            payload.baseUrl,
            payload.apiMode,
            payload.apiMode === 'gemini-openai' ? '/chat/completions' : '/v1/chat/completions'
          );

    const body =
      payload.apiMode === 'openai-responses'
        ? {
            model: payload.model,
            stream: true,
            input: toResponsesInput(payload.messages)
          }
        : {
            model: payload.model,
            stream: true,
            messages: toChatCompletionsMessages(payload.messages)
          };

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
        ...getAuthHeaders(payload.apiKey)
      },
      body: JSON.stringify(body),
      cache: 'no-store'
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return new Response(errText || `请求失败：${upstream.status}`, { status: upstream.status });
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'Content-Type': upstream.headers.get('content-type') ?? 'text/event-stream; charset=utf-8',
        'X-Accel-Buffering': 'no'
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '请求失败：未知错误';
    return new Response(message, { status: 500 });
  }
}
