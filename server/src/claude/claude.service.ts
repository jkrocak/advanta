import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { buildThesisSystemPrompt, ThesisPromptContext } from './prompts/thesis-analysis.prompt';

export interface ParsedClaudeResponse {
  content: string;
  overlayData: any[] | null;
  scratchpadNote: { type: string; summary: string } | null;
}

@Injectable()
export class ClaudeService {
  private readonly logger = new Logger(ClaudeService.name);
  private anthropic: Anthropic;

  constructor(private configService: ConfigService) {
    this.anthropic = new Anthropic({
      apiKey: this.configService.get<string>('ANTHROPIC_API_KEY'),
    });
  }

  async *streamThesisAnalysis(
    ctx: ThesisPromptContext,
    conversationHistory: { role: 'user' | 'assistant'; content: string }[],
  ): AsyncGenerator<string> {
    const systemPrompt = buildThesisSystemPrompt(ctx);

    const stream = this.anthropic.messages.stream({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: systemPrompt,
      messages: conversationHistory,
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield event.delta.text;
      }
    }
  }

  parseResponse(fullText: string): ParsedClaudeResponse {
    let overlayData: any[] | null = null;
    let scratchpadNote: { type: string; summary: string } | null = null;

    const overlayMatch = fullText.match(/<OVERLAY_DATA>([\s\S]*?)<\/OVERLAY_DATA>/);
    if (overlayMatch) {
      try {
        overlayData = JSON.parse(overlayMatch[1].trim());
      } catch (e) {
        this.logger.warn('Failed to parse overlay data from Claude response');
      }
    }

    const scratchpadMatch = fullText.match(/<SCRATCHPAD_NOTE>([\s\S]*?)<\/SCRATCHPAD_NOTE>/);
    if (scratchpadMatch) {
      try {
        scratchpadNote = JSON.parse(scratchpadMatch[1].trim());
      } catch (e) {
        this.logger.warn('Failed to parse scratchpad note from Claude response');
      }
    }

    const cleanContent = fullText
      .replace(/<OVERLAY_DATA>[\s\S]*?<\/OVERLAY_DATA>/g, '')
      .replace(/<SCRATCHPAD_NOTE>[\s\S]*?<\/SCRATCHPAD_NOTE>/g, '')
      .trim();

    return { content: cleanContent, overlayData, scratchpadNote };
  }
}
