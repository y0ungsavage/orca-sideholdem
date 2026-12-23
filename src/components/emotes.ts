import { getLocale, t, type Locale, type TranslationKey } from '../i18n';
import type { EmoteId } from '../network';

export interface EmoteMeta {
  id: EmoteId;
  emoji: string;
  labelKey: TranslationKey;
  label: string;
}

export const EMOTE_LIST: readonly EmoteMeta[] = [
  { id: 'nice', emoji: '👍', labelKey: 'emote.nice', label: '漂亮' },
  { id: 'fire', emoji: '🔥', labelKey: 'emote.fire', label: 'All-in' },
  { id: 'sweat', emoji: '😅', labelKey: 'emote.sweat', label: '差点跑了' },
  { id: 'bluff', emoji: '🤣', labelKey: 'emote.bluff', label: '偷鸡成功' },
  { id: 'clap', emoji: '👏', labelKey: 'emote.clap', label: '好牌' },
  { id: 'cool', emoji: '🧊', labelKey: 'emote.cool', label: '冷静' },
] as const;

export const EMOTE_META_MAP: Record<EmoteId, EmoteMeta> = {
  nice: EMOTE_LIST[0],
  fire: EMOTE_LIST[1],
  sweat: EMOTE_LIST[2],
  bluff: EMOTE_LIST[3],
  clap: EMOTE_LIST[4],
  cool: EMOTE_LIST[5],
};

export function getEmoteLabel(emoteId: EmoteId, locale: Locale = getLocale()): string {
  const meta = EMOTE_META_MAP[emoteId];
  return meta ? t(meta.labelKey, undefined, locale) : emoteId;
}
