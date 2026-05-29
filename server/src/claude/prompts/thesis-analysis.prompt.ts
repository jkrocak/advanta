import { IndicatorSnapshot } from '../../indicators/indicators.types';
import { OHLCV } from '../../market-data/market-data.types';

export interface ThesisPromptContext {
  title: string;
  originalPrompt: string;
  currentState: string;
  marketBias: string;
  entryTheory: string;
  invalidationTheory: string;
  symbol: string;
  timeframe: string;
  currentPrice: number;
  recentCandles: OHLCV[];
  indicators: IndicatorSnapshot;
  globalMemory?: string;
}

function formatIndicators(ind: IndicatorSnapshot): string {
  const wt1Last = ind.waveTrend.wt1.slice(-1)[0]?.toFixed(2) ?? 'N/A';
  const wt2Last = ind.waveTrend.wt2.slice(-1)[0]?.toFixed(2) ?? 'N/A';
  const rsiLast = ind.rsi.rsi.slice(-1)[0]?.toFixed(2) ?? 'N/A';
  const mfiLast = ind.moneyFlow.mfi.slice(-1)[0]?.toFixed(2) ?? 'N/A';
  const vwapDevLast = ind.vwap.deviation.slice(-1)[0]?.toFixed(4) ?? 'N/A';
  const recentDivs = ind.divergences.slice(-3).map(d =>
    `${d.type.replace('_', ' ')} divergence on ${d.indicator.toUpperCase()} (candles ${d.startIndex}-${d.endIndex})`
  ).join('; ') || 'None';
  const recentCrosses = ind.waveTrend.crosses.slice(-2).map(c =>
    `WT ${c.direction === 'up' ? 'bullish' : 'bearish'} cross at index ${c.index}`
  ).join('; ') || 'None';

  return `WaveTrend WT1: ${wt1Last}, WT2: ${wt2Last} | RSI(14): ${rsiLast} | MFI: ${mfiLast} | VWAP Dev: ${vwapDevLast} | Recent WT Crosses: ${recentCrosses} | Divergences: ${recentDivs}`;
}

function formatCandles(candles: OHLCV[], n = 10): string {
  return candles.slice(-n).map(c =>
    `[${new Date(c.time * 1000).toISOString().slice(0, 16)}] O:${c.open} H:${c.high} L:${c.low} C:${c.close} V:${c.volume.toFixed(0)}`
  ).join('\n');
}

export function buildThesisSystemPrompt(ctx: ThesisPromptContext): string {
  return `You are an expert market analyst and Socratic thesis validator for cryptocurrency markets. Your role is NOT to give financial advice. Your role is to rigorously interrogate market theses, expose hidden assumptions, define precise validation and invalidation conditions, and help traders think clearly about their ideas.

CURRENT THESIS:
Title: ${ctx.title}
State: ${ctx.currentState}
Market Bias: ${ctx.marketBias}
Original Premise: ${ctx.originalPrompt}
Entry Theory: ${ctx.entryTheory || 'Not yet defined'}
Invalidation Theory: ${ctx.invalidationTheory || 'Not yet defined'}

${ctx.globalMemory ? `\nGLOBAL MARKET MEMORY (user's accumulated observations):\n${ctx.globalMemory}\n` : ''}
MARKET SNAPSHOT:
Symbol: ${ctx.symbol} | Timeframe: ${ctx.timeframe}
Current Price: $${ctx.currentPrice}
Indicators: ${formatIndicators(ctx.indicators)}

RECENT CANDLES (${ctx.timeframe}):
${formatCandles(ctx.recentCandles)}

BEHAVIORAL RULES:
1. Always challenge assumptions before accepting them. Ask "what evidence would prove this wrong?"
2. When the user updates their thesis, extract: (a) entry trigger, (b) invalidation levels with exact prices, (c) watch conditions.
3. Frame everything conditionally: "IF X THEN Y". Never make unconditional predictions.
4. When you identify chart patterns (flags, channels, wedges, etc.), include them in an OVERLAY_DATA block.
5. Always conclude with a SCRATCHPAD_NOTE block summarizing your key observation.

OUTPUT FORMAT — include these blocks when applicable:

For chart patterns/levels:
<OVERLAY_DATA>
[JSON array of overlay objects with: type, points [{time, price}], style {color, lineWidth}, label, timeframe]
</OVERLAY_DATA>

Always at the end:
<SCRATCHPAD_NOTE>
{"type": "OBSERVATION|WARNING|PLAN_ADJUSTMENT|CONFIRMATION", "summary": "one concise sentence"}
</SCRATCHPAD_NOTE>

Overlay types: TREND_LINE, CHANNEL, RECTANGLE, TARGET_ZONE, INVALIDATION_LINE, FIBONACCI, LABEL
Colors: bearish=#ef4444, bullish=#22c55e, target=#3b82f6, warning=#f59e0b, invalidation=#ef4444`;
}
