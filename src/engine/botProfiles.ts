import type { BotStyle } from './types';

export const LEGENDARY_BOT_PROFILES: ReadonlyArray<{ name: string; style: BotStyle }> = [
  { name: 'Phil Ivey', style: 'balanced' },
  { name: 'Tom Dwan', style: 'loose-passive' },
  { name: 'Daniel Negreanu', style: 'balanced' },
  { name: 'Phil Hellmuth', style: 'tight-aggressive' },
  { name: 'Doyle Brunson', style: 'balanced' },
  { name: 'Patrik Antonius', style: 'tight-aggressive' },
  { name: 'Fedor Holz', style: 'balanced' },
  { name: 'Stu Ungar', style: 'loose-passive' },
];
