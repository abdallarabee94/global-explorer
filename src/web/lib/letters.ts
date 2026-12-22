/** The messages the person saved. */
import type { Letter } from '../../core/letters.ts';
import { set } from './store.ts';
export * from '../../core/letters.ts';
export const letters = { save(l: Omit<Letter, 'id' | 'at'>, id?: string): string { const k = id || 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); void set((s) => { const x: Letter = { ...l, id: k, at: s.letters.find((y) => y.id === k)?.at ?? new Date().toISOString() }; return { letters: [x, ...s.letters.filter((y) => y.id !== k)].slice(0, 1000) }; }); return k; }, drop: (id: string) => set((s) => ({ letters: s.letters.filter((x) => x.id !== id) })) };
