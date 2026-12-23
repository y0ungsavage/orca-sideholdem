import type { CoachAdvice } from '../engine';
import { getLocale, type Locale } from '../i18n';

const HAND_LABEL_EN: Record<string, string> = {
  // Preflop
  顶级口袋对: 'Premium Pair',
  优质口袋对: 'Strong Pair',
  '中/小口袋对': 'Low/Mid Pair',
  顶级起手牌: 'Premium Hand',
  强力起手牌: 'Strong Hand',
  同花连牌: 'Suited Connector',
  '同花 A 高牌': 'Suited Ace-High',
  'A 高张组合': 'Ace-High Hand',
  可玩起手牌: 'Playable Hand',
  边缘弱起手牌: 'Marginal Hand',
  暂无手牌: 'No Hole Cards',
  // Postflop
  皇家同花顺: 'Royal Flush',
  同花顺: 'Straight Flush',
  四条: 'Four of a Kind',
  葫芦: 'Full House',
  坚果同花: 'Nut Flush',
  同花: 'Flush',
  顺子: 'Straight',
  三条: 'Three of a Kind',
  两对: 'Two Pair',
  超对: 'Overpair',
  口袋对: 'Pocket Pair',
  顶对强踢脚: 'Top Pair Good Kicker',
  顶对: 'Top Pair',
  '中/底对': 'Mid/Bottom Pair',
  公对弱牌: 'Board Pair',
  双抽强听牌: 'Combo Draw',
  同花听牌: 'Flush Draw',
  两头顺听牌: 'OESD',
  卡顺听牌: 'Gutshot',
  高牌: 'High Card',
};

const POSITION_EN: Record<string, string> = {
  前位: 'early position',
  中位: 'middle position',
  后位: 'late position',
  小盲位: 'the SB',
  大盲位: 'the BB',
};

function translateActionLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed === '弃牌') return 'Fold';
  if (trimmed === '过牌') return 'Check';
  if (trimmed === '跟注') return 'Call';
  if (trimmed === 'All-in') return 'All-in';

  const callMatch = trimmed.match(/^跟注\s+(\d+)$/);
  if (callMatch) return `Call ${callMatch[1]}`;

  const betMatch = trimmed.match(/^下注\s+(\d+)$/);
  if (betMatch) return `Bet ${betMatch[1]}`;

  const raiseMatch = trimmed.match(/^加注至\s+(\d+)$/);
  if (raiseMatch) return `Raise ${raiseMatch[1]}`;

  return trimmed;
}

function translateHandLabel(label: string): string {
  const trimmed = label.trim();
  if (HAND_LABEL_EN[trimmed]) return HAND_LABEL_EN[trimmed];

  let suffix = '';
  let base = trimmed;
  if (base.endsWith('+同花听牌')) {
    base = base.slice(0, -'+同花听牌'.length);
    suffix = ' + Flush Draw';
  } else if (base.endsWith('+顺子听牌')) {
    base = base.slice(0, -'+顺子听牌'.length);
    suffix = ' + Straight Draw';
  }

  return `${HAND_LABEL_EN[base] ?? base}${suffix}`;
}

function translatePosition(pos: string): string {
  return POSITION_EN[pos] ?? pos;
}

function translateReason(reason: string, handLabelEn: string): string {
  let m: RegExpMatchArray | null;

  // Fallback
  if (reason.includes('当前无法读取手牌信息')) {
    return 'Hole cards unavailable right now. Play cautiously.';
  }

  // Preflop templates (src/engine/bot.ts:915-928)
  m = reason.match(/^持有.+，在(.+)胜率领先（约 (\d+)%），主动加注可夺取底池主动权。$/);
  if (m) {
    return `Holding ${handLabelEn} in ${translatePosition(m[1])} (~${m[2]}% equity). Raising takes the initiative.`;
  }

  m = reason.match(/^持有.+，在(.+)主动下注（胜率约 (\d+)%）可筛选弱牌并建立优势。$/);
  if (m) {
    return `Holding ${handLabelEn} in ${translatePosition(m[1])} (~${m[2]}% equity). Betting thins weaker hands and builds an edge.`;
  }

  m = reason.match(/^持有.+且胜率约 (\d+)%，结合当前筹码深度全下施压收益最高。$/);
  if (m) {
    return `Holding ${handLabelEn} (~${m[1]}% equity). At this stack depth, shoving maximizes pressure and value.`;
  }

  m = reason.match(/^起手牌为.+（胜率约 (\d+)%），只需跟注 (\d+) 即可看翻牌，赔率合适。$/);
  if (m) {
    return `${handLabelEn} (~${m[1]}% equity). Calling ${m[2]} to see the flop gives good pot odds.`;
  }

  m = reason.match(/^(.+)可免费过牌看翻牌，保留.+的隐蔽性再观察牌面变化。$/);
  if (m) {
    return `Free check in ${translatePosition(m[1])}. Disguise ${handLabelEn} and evaluate the flop.`;
  }

  m = reason.match(/^.+在(.+)胜率偏低（约 (\d+)%），面对入池代价建议果断弃牌止损。$/);
  if (m) {
    return `${handLabelEn} has low equity in ${translatePosition(m[1])} (~${m[2]}%). Folding avoids paying to enter behind.`;
  }

  // Postflop templates (src/engine/bot.ts:941-966)
  m = reason.match(/^当前持有.+（胜率约 (\d+)%），直接全下可最大化锁定当前价值。$/);
  if (m) {
    return `With ${handLabelEn} (~${m[1]}% equity), going all-in locks in maximum value.`;
  }

  m = reason.match(/^手握.+拥有充足补牌（胜率约 (\d+)%），半诈唬加注能给对手极大压力。$/);
  if (m) {
    return `With ${handLabelEn} and strong outs (~${m[1]}% equity), a semi-bluff raise puts heavy pressure on opponents.`;
  }

  m = reason.match(/^当前.+牌力强劲（胜率约 (\d+)%），加注能从落后牌力榨取更多价值。$/);
  if (m) {
    return `${handLabelEn} is very strong (~${m[1]}% equity). Raise to extract value from worse hands.`;
  }

  m = reason.match(/^手持.+具备良好听牌补牌，主动下注半诈唬可同时争取弃牌率与成牌收益。$/);
  if (m) {
    return `${handLabelEn} has strong drawing outs. Semi-bluff betting combines fold equity with draw value.`;
  }

  if (reason.includes('牌面相对干燥且你有进攻主动权')) {
    return 'Dry board with the betting initiative. A small stab is better than giving up.';
  }

  m = reason.match(/^当前成牌为.+（胜率约 (\d+)%），主动下注既能打价值也能保护领先优势。$/);
  if (m) {
    return `${handLabelEn} (~${m[1]}% equity). Betting builds value and protects your lead.`;
  }

  m = reason.match(/^持有.+胜率约 (\d+)%(且带强力听牌)?，跟注 (\d+) 符合底池赔率。$/);
  if (m) {
    const drawText = m[2] ? ' with a strong draw' : '';
    return `${handLabelEn} (~${m[1]}% equity${drawText}). Calling ${m[3]} fits the pot odds.`;
  }

  m = reason.match(/^当前.+优势明显（胜率约 (\d+)%），过牌控池可诱导对手后续主动下注。$/);
  if (m) {
    return `${handLabelEn} dominates here (~${m[1]}% equity). Check to trap and induce bets later.`;
  }

  m = reason.match(/^无人下注时选择免费过牌（胜率约 (\d+)%），稳健控制底池规模并观察后续牌面。$/);
  if (m) {
    return `Free check (~${m[1]}% equity). Control the pot and see the next card.`;
  }

  m = reason.match(/^.+面对重注胜率仅约 (\d+)%，底池赔率不足，及时弃牌止损更划算。$/);
  if (m) {
    return `${handLabelEn} has only ~${m[1]}% equity facing a big bet. Folding saves chips without pot odds.`;
  }

  return reason;
}

/**
 * Localizes AI coach advice from `src/engine/bot.ts` without modifying pure engine code.
 */
export function localizeCoachAdvice(
  advice: CoachAdvice,
  locale: Locale = getLocale()
): CoachAdvice {
  if (locale === 'zh-CN') return advice;
  const handLabel = translateHandLabel(advice.handLabel);
  return {
    ...advice,
    actionLabel: translateActionLabel(advice.actionLabel),
    handLabel,
    reason: translateReason(advice.reason, handLabel),
  };
}
