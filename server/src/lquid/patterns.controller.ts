import { Controller, Get, NotFoundException, Param, UseGuards } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/** where research/patterns/scan.py writes its runs (outside the repo); LQUID_PATTERNS_DIR overrides */
const RUNS_DIR = () => process.env.LQUID_PATTERNS_DIR || path.join(os.homedir(), 'lquid-patterns', 'runs');
/** reviewer notes, committed: docs/pattern-scans/<date>.md in the checkout the API runs from */
const NOTES_DIR = () => process.env.LQUID_DOCS_DIR ? path.join(process.env.LQUID_DOCS_DIR, 'pattern-scans') : path.resolve(__dirname, '../../../../docs/pattern-scans');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function listRuns(dir = RUNS_DIR()): string[] {
  try {
    return fs.readdirSync(dir).filter((f) => DATE.test(f.replace(/\.json$/, '')) && f.endsWith('.json')).map((f) => f.slice(0, 10)).sort().reverse();
  } catch {
    return [];
  }
}

function readNotes(date: string): string | null {
  try {
    return fs.readFileSync(path.join(NOTES_DIR(), `${date}.md`), 'utf8');
  } catch {
    return null;
  }
}

/**
 * Pattern scan (docs/PATTERN-SCAN.md): read-only research output, volume-profile states per stock on monthly,
 * weekly and daily bars. Nothing here trades, scores or feeds a strategy. Signed-in users only.
 */
@Controller('lquid/patterns')
@UseGuards(JwtAuthGuard)
export class PatternsController {
  /** the runs on file, newest first, with the reviewer's notes flag */
  @Get('runs')
  runs() {
    return listRuns().map((date) => ({ date, notes: readNotes(date) != null }));
  }

  /** one run (or `latest`), plus the reviewer notes for that date when they exist */
  @Get(':date')
  run(@Param('date') date: string) {
    const runs = listRuns();
    const d = date === 'latest' ? runs[0] : date;
    if (!d || !DATE.test(d) || !runs.includes(d)) throw new NotFoundException('no pattern scan for that date');
    const body = JSON.parse(fs.readFileSync(path.join(RUNS_DIR(), `${d}.json`), 'utf8'));
    return { date: d, runs, notes: readNotes(d), scan: body };
  }
}
