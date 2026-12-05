/**
 * xAI Grok provider.
 *
 * OpenAI-compatible chat completions. This is not Groq (api.groq.com).
 * Base URL, Bearer auth, and the default model id grok-4.7 are the ones
 * named on docs.x.ai. XAI_MODEL / promptCraft.xai.model can be any id
 * that page lists.
 */

import axios, { AxiosInstance } from 'axios';
import { LLMProvider, LLMRequest, LLMResponse, ProviderType, ProviderConfig, ProviderCapabilities } from './base';

export const XAI_DEFAULT_BASE_URL = 'https://api.x.ai/v1';
export const XAI_DEFAULT_MODEL = 'grok-4.7';

export interface XAIProviderConfig extends ProviderConfig {
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

export class XAIProvider extends LLMProvider {
  private http: AxiosInstance;
  private apiKey: string;
  private defaultModel: string;
  private baseUrl: string;

  constructor(config: XAIProviderConfig) {
    super(config);
    this.apiKey = config.apiKey || (process.env.XAI_API_KEY as string) || '';
    this.defaultModel = config.model || XAI_DEFAULT_MODEL;
    this.baseUrl = config.baseUrl || XAI_DEFAULT_BASE_URL;
    this.validateConfig();

    this.http = axios.create({
      baseURL: this.baseUrl,
      timeout: config.timeout || 30000,
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      }
    });
  }

  getType(): ProviderType {
    return ProviderType.XAI;
  }

  getName(): string {
    return 'xAI Grok';
  }

  isConfigured(): boolean {
    return this.apiKey.trim().length > 0;
  }

  protected validateConfig(): void {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      return;
    }
    if (!this.defaultModel || this.defaultModel.trim().length === 0) {
      throw new Error('xAI model id is empty. Set promptCraft.xai.model or XAI_MODEL.');
    }
  }

  getDefaultModel(): string {
    return this.defaultModel;
  }

  getAvailableModels(): string[] {
    return [this.defaultModel];
  }

  async completeJSON(request: LLMRequest): Promise<string> {
    const response = await this.complete(request);
    return response.content;
  }

  async complete(request: LLMRequest): Promise<LLMResponse> {
    try {
      const response = await this.http.post('/chat/completions', {
        model: request.model || this.defaultModel,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user }
        ],
        temperature: request.temperature ?? 0.3,
        max_tokens: request.maxTokens ?? 1000
      });

      const data = response.data;
      const message = data?.choices?.[0]?.message;
      if (!message?.content) {
        throw new Error('Empty response from xAI API');
      }

      return {
        content: message.content,
        model: data.model || request.model || this.defaultModel,
        usage: data.usage ? {
          promptTokens: data.usage.prompt_tokens,
          completionTokens: data.usage.completion_tokens,
          totalTokens: data.usage.total_tokens
        } : undefined,
        finishReason: data.choices?.[0]?.finish_reason
      };
    } catch (error) {
      this.handleAxiosError(error);
    }
  }

  private handleAxiosError(error: unknown): never {
    if (axios.isAxiosError(error)) {
      if (error.response) {
        const status = error.response.status;
        const message = error.response.data?.error?.message || error.message;
        if (status === 401) {
          this.handleError(new Error('Invalid API key or authentication failed'), 'Authentication');
        } else if (status === 429) {
          this.handleError(new Error('Rate limit exceeded. Please try again later.'), 'Rate Limit');
        } else if (status >= 500) {
          this.handleError(new Error('xAI server error'), 'Server');
        } else {
          this.handleError(new Error(message), 'API Error');
        }
      } else if (error.code === 'ECONNABORTED') {
        this.handleError(new Error('Request timeout'), 'Timeout');
      } else {
        this.handleError(new Error('Network error'), 'Network');
      }
    }
    this.handleError(error);
  }

  getCapabilities(): ProviderCapabilities {
    return {
      streaming: false,
      functionCalling: true,
      vision: false,
      embeddings: false
    };
  }
}
