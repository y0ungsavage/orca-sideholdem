import type { EmoteId } from '../network';

export interface EmoteMeta {
  id: EmoteId;
  emoji: string;
  label: string;
}

export const EMOTE_LIST: readonly EmoteMeta[] = [
  { id: 'nice', emoji: '👍', label: '漂亮' },
  { id: 'fire', emoji: '🔥', label: 'All-in' },
  { id: 'sweat', emoji: '😅', label: '差点跑了' },
  { id: 'bluff', emoji: '🤣', label: '偷鸡成功' },
  { id: 'clap', emoji: '👏', label: '好牌' },
  { id: 'cool', emoji: '🧊', label: '冷静' },
] as const;

export const EMOTE_META_MAP: Record<EmoteId, EmoteMeta> = {
  nice: { id: 'nice', emoji: '👍', label: '漂亮' },
  fire: { id: 'fire', emoji: '🔥', label: 'All-in' },
  sweat: { id: 'sweat', emoji: '😅', label: '差点跑了' },
  bluff: { id: 'bluff', emoji: '🤣', label: '偷鸡成功' },
  clap: { id: 'clap', emoji: '👏', label: '好牌' },
  cool: { id: 'cool', emoji: '🧊', label: '冷静' },
};
