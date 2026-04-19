import type { ApiMode, ChatMessage, ModelOption } from '@/types/chat';

interface StreamParams {
  apiMode: ApiMode;
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
}

interface ChatCompletionChunk {
  choices?: Array<{
    delta?: {
      content?: string;
    };
  }>;
}

interface ResponsesStreamEvent {
  type?: string;
  delta?: string;
}

function toFetchError(error: unknown) {
  if (error instanceof Error && error.message === 'Failed to fetch') {
    return new Error('请求失败：无法连接到本站代理服务，请检查开发服务是否正在运行。');
  }

  return error instanceof Error ? error : new Error('请求失败：未知错误');
}

async function readSseStream(
  response: Response,
  apiMode: ApiMode,
  onDelta: (chunk: string) => void
): Promise<void> {
  if (!response.body) {
    throw new Error(`请求失败：${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;

      try {
        const json = JSON.parse(data) as ChatCompletionChunk | ResponsesStreamEvent;

        if (apiMode === 'openai-responses') {
          const event = json as ResponsesStreamEvent;
          if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
            onDelta(event.delta);
          }
          continue;
        }

        const chunk = json as ChatCompletionChunk;
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === 'string') {
          onDelta(delta);
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}

export async function fetchModels(baseUrl: string, apiKey: string, apiMode: ApiMode): Promise<ModelOption[]> {
  try {
    const response = await fetch('/api/models', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        baseUrl,
        apiKey,
        apiMode
      })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(errText || `获取模型失败：${response.status}`);
    }

    return (await response.json()) as ModelOption[];
  } catch (error) {
    throw toFetchError(error);
  }
}

export async function streamChatCompletion({
  apiMode,
  baseUrl,
  apiKey,
  model,
  messages,
  signal,
  onDelta
}: StreamParams): Promise<void> {
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        apiMode,
        baseUrl,
        apiKey,
        model,
        messages
      })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(errText || `请求失败：${response.status}`);
    }

    await readSseStream(response, apiMode, onDelta);
  } catch (error) {
    throw toFetchError(error);
  }
}
