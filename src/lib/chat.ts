export const levels = ['low', 'medium', 'high'] as const;
export const modes = ['auto', ...levels] as const;
export type Level = typeof levels[number];
export type Mode = typeof modes[number];
export const researchAssistants = ['aeris', 'radar', 'vector', 'atlas'] as const;
export type ResearchAssistant = typeof researchAssistants[number];
export function isResearchAssistant(provider: string): provider is ResearchAssistant {
  return researchAssistants.some(id => id === provider);
}
export const providers = ['auto', 'openai', 'gemini', 'claude', ...researchAssistants, 'forge'] as const;
export type Provider = typeof providers[number];
export const providerNames = { openai: 'ChatGPT', gemini: 'Gemini', claude: 'Claude', aeris: 'FSLS AERIS 3', forge: 'FSLS FORGE 3', radar: 'FSLS RADAR 3', vector: 'FSLS VECTOR 3', atlas: 'FSLS ATLAS 3' } as const;
export type RichCard = { kind: 'highlights' | 'comparison' | 'references'; title: string; rows: { label: string; value: string }[] };
export type PhotoEmbed = { caption: string; thumbnail: string; source: string; credit: string; license: string; licenseUrl?: string };
export type Generation = { provider: 'openai' | 'gemini' | 'claude' | 'llama'; model: string };
export type Message = { generation?: Generation; canvas?: { files?: { filename: string; source: string }[]; filename: string; source: string; model: string }; role: 'user' | 'assistant'; content: string; imageId?: string; level?: Level; provider?: Exclude<Provider, 'auto'>; cards?: RichCard[]; photos?: PhotoEmbed[] };
export type ChatSummary = { id: string; title: string; updatedAt: string };
export type Conversation = ChatSummary & { messages: Message[] };

export async function chatApi<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { cache: 'no-store', ...options });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as {data?:{detail?:string};statusMessage?:string;statusText?:string}|null;
    const text = body?.data?.detail ?? body?.statusMessage ?? body?.statusText;
    throw new Error(response.status >= 500 && !body?.data?.detail ? 'The service is temporarily unavailable. Please try again.' : text || 'The request could not be completed.');
  }
  return response.json() as Promise<T>;
}

