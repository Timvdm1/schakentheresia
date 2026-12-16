import type { Exercise } from './bank';
import type { Mark } from './notebook';
import { dutchSan, example, grade, type Grade, type Position } from './play';

export interface LessonState {
  exercise: Exercise;
  variation: number;
  position: Position;
  pending?: Exclude<Grade, { kind: 'solved' }>;
  message: string;
  hint: number;
  assisted: boolean;
  demo: boolean;
  outcome?: Mark;
}

export type Action = { type: 'hint' | 'show' | 'advance' } | { type: 'try'; value: string };

export function begin(exercise: Exercise, variation = 0): LessonState {
  return {
    exercise, variation, position: { fen: exercise.fen, moves: [] },
    hint: 0, message: '', assisted: false, demo: false,
  };
}

function submit(state: LessonState, value: string): LessonState {
  const result = grade(state.exercise, state.position, value, state.variation);
  if (!result) return { ...state, message: 'Deze zet mag niet. Typ bijvoorbeeld e2e4 of kies een stuk op het bord.' };
  if (result.kind === 'retry') return {
    ...state, pending: result, message: dutchSan(result.move.san) + ': ' + result.message, assisted: true,
  };
  if (result.kind === 'continue') return { ...state, pending: result, message: '', hint: 0 };
  return {
    ...state, outcome: state.demo ? 'shown' : state.assisted ? 'practice' : 'direct',
    position: { moves: [...state.position.moves, result.move], fen: result.move.after },
    hint: 0, message: '', demo: false,
  };
}

export function advanceLesson(state: LessonState, action: Action): LessonState {
  if (state.outcome) return state;
  if (action.type === 'advance') {
    if (state.pending?.kind === 'retry') return { ...state, pending: undefined };
    if (state.pending?.kind === 'continue') {
      const { move, reply } = state.pending;
      return {
        ...state, pending: undefined,
        position: { fen: reply.after, moves: [move, reply] },
      };
    }
    if (!state.demo) return state;
  } else if (state.pending || state.demo) return state;
  if (action.type === 'try') return submit(state, action.value);
  if (action.type === 'hint') return {
    ...state, hint: Math.min(3, state.hint + 1), assisted: true, message: '',
  };
  const hint = example(state.exercise, state.position);
  return hint ? submit({ ...state, demo: true }, hint.lan) : state;
}
