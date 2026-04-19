import { NextRequest } from 'next/server';
import {
  assertRequestInputs,
  getAuthHeaders,
  withProviderPath
} from '@/lib/api-provider';
import type { ModelOption } from '@/types/chat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ModelsResponseItem {
  id?: string;
  owned_by?: string;
}

interface RawModelsResponse {
  data?: ModelsResponseItem[];
}

interface ProxyModelPayload {
  baseUrl: string;
  apiKey: string;
  apiMode: 'openai-chat' | 'openai-responses' | 'gemini-openai';
}

export async function POST(request: NextRequest) {
  try {
    const payload = (await request.json()) as ProxyModelPayload;
    assertRequestInputs(payload.baseUrl, payload.apiKey);

    const upstream = await fetch(
      withProviderPath(
        payload.baseUrl,
        payload.apiMode,
        payload.apiMode === 'gemini-openai' ? '/models' : '/v1/models'
      ),
      {
        headers: {
          Accept: 'application/json',
          ...getAuthHeaders(payload.apiKey)
        },
        cache: 'no-store'
      }
    );

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return new Response(errText || `获取模型失败：${upstream.status}`, { status: upstream.status });
    }

    const data = (await upstream.json()) as RawModelsResponse;
    const models: ModelOption[] = (Array.isArray(data.data) ? data.data : [])
      .map((item) => ({ id: item.id ?? '', ownedBy: item.owned_by }))
      .filter((item) => Boolean(item.id));

    return Response.json(models, {
      headers: {
        'Cache-Control': 'no-store'
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '获取模型失败：未知错误';
    return new Response(message, { status: 500 });
  }
}
