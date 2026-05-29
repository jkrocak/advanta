import { ThesisState } from './schemas/thesis.schema';
import { BadRequestException } from '@nestjs/common';

const VALID_TRANSITIONS: Record<ThesisState, ThesisState[]> = {
  FORMING: ['ACTIVE', 'INVALIDATED'],
  ACTIVE: ['WATCHING_ENTRY', 'INVALIDATED'],
  WATCHING_ENTRY: ['IN_POSITION', 'ACTIVE', 'INVALIDATED'],
  IN_POSITION: ['WATCHING_EXIT', 'INVALIDATED'],
  WATCHING_EXIT: ['COMPLETED', 'INVALIDATED', 'IN_POSITION'],
  INVALIDATED: [],
  COMPLETED: [],
};

export function validateTransition(from: ThesisState, to: ThesisState): void {
  const allowed = VALID_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new BadRequestException(`Invalid state transition: ${from} → ${to}. Allowed: ${allowed.join(', ')}`);
  }
}
