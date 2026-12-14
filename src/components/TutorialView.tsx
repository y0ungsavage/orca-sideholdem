import { useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Play, Sparkles, Trophy } from 'lucide-react';
import type { Card } from '../engine/types';
import { CardView } from './CardView';

interface TutorialViewProps {
  onBack: () => void;
  onStartSoloSetup: () => void;
}

interface HandRankExample {
  rank: number;
  name: string;
  desc: string;
  cards: readonly Card[];
  highlightIndices?: readonly number[];
}

const STANDARD_HAND_RANKINGS: readonly HandRankExample[] = [
  {
    rank: 1,
    name: '皇家同花顺',
    desc: '同花色的 10-J-Q-K-A',
    cards: [
      { rank: 'T', suit: 'spades' },
      { rank: 'J', suit: 'spades' },
      { rank: 'Q', suit: 'spades' },
      { rank: 'K', suit: 'spades' },
      { rank: 'A', suit: 'spades' },
    ],
  },
  {
    rank: 2,
    name: '同花顺',
    desc: '同花色连续 5 张牌',
    cards: [
      { rank: '5', suit: 'hearts' },
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: '9', suit: 'hearts' },
    ],
  },
  {
    rank: 3,
    name: '四条',
    desc: '4 张相同点数 + 1 张单牌',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: 'A', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'K', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3],
  },
  {
    rank: 4,
    name: '葫芦',
    desc: '3 张相同点数 + 1 对',
    cards: [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'K', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '9', suit: 'spades' },
    ],
  },
  {
    rank: 5,
    name: '同花',
    desc: '任意 5 张相同花色',
    cards: [
      { rank: '2', suit: 'diamonds' },
      { rank: '6', suit: 'diamonds' },
      { rank: '9', suit: 'diamonds' },
      { rank: 'J', suit: 'diamonds' },
      { rank: 'A', suit: 'diamonds' },
    ],
  },
  {
    rank: 6,
    name: '顺子',
    desc: '不同花色连续 5 张（含 A2345）',
    cards: [
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '3', suit: 'clubs' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'spades' },
    ],
  },
  {
    rank: 7,
    name: '三条',
    desc: '3 张相同点数 + 2 张散牌',
    cards: [
      { rank: 'Q', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'Q', suit: 'clubs' },
      { rank: '7', suit: 'diamonds' },
      { rank: '4', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2],
  },
  {
    rank: 8,
    name: '两对',
    desc: '2 组对子 + 1 张单牌',
    cards: [
      { rank: 'J', suit: 'spades' },
      { rank: 'J', suit: 'diamonds' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
    ],
    highlightIndices: [0, 1, 2, 3],
  },
  {
    rank: 9,
    name: '一对',
    desc: '1 组对子 + 3 张散牌',
    cards: [
      { rank: 'T', suit: 'hearts' },
      { rank: 'T', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
      { rank: '9', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
    ],
    highlightIndices: [0, 1],
  },
  {
    rank: 10,
    name: '高牌',
    desc: '无上述牌型，比最大单牌',
    cards: [
      { rank: 'A', suit: 'clubs' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: '9', suit: 'spades' },
      { rank: '6', suit: 'hearts' },
      { rank: '2', suit: 'clubs' },
    ],
    highlightIndices: [0],
  },
];

const SHORT_DECK_WHEEL: readonly Card[] = [
  { rank: 'A', suit: 'spades' },
  { rank: '6', suit: 'hearts' },
  { rank: '7', suit: 'clubs' },
  { rank: '8', suit: 'diamonds' },
  { rank: '9', suit: 'spades' },
];

const SHORT_DECK_FLUSH: readonly Card[] = [
  { rank: '6', suit: 'hearts' },
  { rank: '8', suit: 'hearts' },
  { rank: 'T', suit: 'hearts' },
  { rank: 'J', suit: 'hearts' },
  { rank: 'A', suit: 'hearts' },
];

const SHORT_DECK_FULL_HOUSE: readonly Card[] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'A', suit: 'hearts' },
  { rank: 'A', suit: 'diamonds' },
  { rank: 'K', suit: 'clubs' },
  { rank: 'K', suit: 'spades' },
];

const STEP_TITLES = [
  '牌局流程',
  '行动指南',
  '标准牌型',
  '短牌 6+',
  '赛制与鱿鱼',
] as const;

export function TutorialView({ onBack, onStartSoloSetup }: TutorialViewProps) {
  const [step, setStep] = useState(0);
  const totalSteps = STEP_TITLES.length;

  return (
    <div className="relative flex min-h-full w-full flex-col bg-gradient-to-b from-emerald-950/60 via-slate-950 to-slate-950 px-3 py-3 text-slate-100">
      {/* Top Apple-style Navigation Bar */}
      <header className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回</span>
        </button>
        <h1 className="text-sm font-bold tracking-tight text-white">新手教程</h1>
        <span className="min-w-[44px] text-right font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
          {step + 1}/{totalSteps}
        </span>
      </header>

      {/* Clickable Step Pills 1-5 */}
      <nav aria-label="教程步骤" className="grid grid-cols-5 gap-1 pb-2.5">
        {STEP_TITLES.map((title, idx) => {
          const active = idx === step;
          return (
            <button
              key={title}
              type="button"
              onClick={() => setStep(idx)}
              className={`flex flex-col items-center rounded-xl border px-1 py-1.5 text-center transition ${
                active
                  ? 'border-amber-400/60 bg-amber-400/20 text-amber-200 shadow-sm'
                  : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200'
              }`}
            >
              <span className="font-mono text-[10px] font-bold leading-none">{idx + 1}</span>
              <span className="mt-0.5 w-full truncate text-[9px] font-medium leading-tight">
                {title}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Step Content Card */}
      <section className="flex-1 rounded-2xl border border-white/15 bg-white/[0.06] p-3 backdrop-blur-md">
        {step === 0 && (
          <div className="space-y-2.5">
            <div>
              <span className="inline-block rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                第 1 步 · 牌局流程
              </span>
              <h2 className="mt-1 text-base font-bold text-white">一局德州扑克怎么打？</h2>
            </div>

            <ol className="space-y-2 text-xs text-slate-200">
              <li className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5">
                <div className="font-semibold text-amber-300">1. 下盲注 (SB / BB) & 发底牌</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                  庄家 (D) 左侧两位玩家强制下小盲 (SB) 与大盲 (BB)，随后每人获发 2 张仅自己可见的暗牌。
                </p>
              </li>

              <li className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5">
                <div className="font-semibold text-emerald-300">2. 四轮下注与公共牌</div>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="rounded-lg bg-white/5 px-2 py-1.5">
                    <span className="font-semibold text-white">翻前 Preflop</span>
                    <p className="text-[10px] text-slate-400">仅看 2 张底牌下注</p>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2 py-1.5">
                    <span className="font-semibold text-white">翻牌 Flop</span>
                    <p className="text-[10px] text-slate-400">亮出前 3 张公共牌</p>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2 py-1.5">
                    <span className="font-semibold text-white">转牌 Turn</span>
                    <p className="text-[10px] text-slate-400">亮出第 4 张公共牌</p>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2 py-1.5">
                    <span className="font-semibold text-white">河牌 River</span>
                    <p className="text-[10px] text-slate-400">亮出第 5 张公共牌</p>
                  </div>
                </div>
              </li>

              <li className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5">
                <div className="font-semibold text-sky-300">3. 7 选 5 摊牌比大小</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                  用自己的 2 张底牌 + 桌面 5 张公共牌，任选最佳 5 张组合比大小，最大者赢走底池积分；也可通过下注逼退对手直接获胜。
                </p>
              </li>
            </ol>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-2.5">
            <div>
              <span className="inline-block rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                第 2 步 · 行动指南
              </span>
              <h2 className="mt-1 text-base font-bold text-white">轮到你时能做什么？</h2>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="rounded-xl border border-rose-500/25 bg-rose-950/30 p-2">
                <div className="font-semibold text-rose-200">弃牌 (Fold)</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  放弃本手牌与已投入积分，不再参与后续下注，等待下一手。
                </p>
              </div>
              <div className="rounded-xl border border-sky-500/25 bg-sky-950/30 p-2">
                <div className="font-semibold text-sky-200">过牌 (Check)</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  当前无人加注时，不追加积分直接把行动权交给下一位。
                </p>
              </div>
              <div className="rounded-xl border border-sky-500/25 bg-sky-950/30 p-2">
                <div className="font-semibold text-sky-200">跟注 (Call)</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  投入与当前最高下注额相等的积分，继续留在牌局中。
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/30 p-2">
                <div className="font-semibold text-emerald-200">下注 / 加注 (Bet / Raise)</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  主动投入或提高本轮下注额，向对手施压或做大价值底池。
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-2">
                <div className="font-semibold text-amber-200">全下 (All-in) 与边池</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  一次性押上全部剩余积分！若其他玩家积分更多并继续加注，超额部分会自动进入「边池」，你仍可争夺主池。
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-2">
            <div>
              <span className="inline-block rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                第 3 步 · 标准长牌牌型大小
              </span>
              <h2 className="mt-1 text-sm font-bold text-white">10 级牌型由大到小排序</h2>
            </div>

            <div className="space-y-1.5">
              {STANDARD_HAND_RANKINGS.map((item) => (
                <div
                  key={item.rank}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-2 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[9px] font-bold text-emerald-300">
                        {item.rank}
                      </span>
                      <span className="truncate text-[11px] font-bold text-white">
                        {item.name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate pl-5 text-[10px] text-slate-400">
                      {item.desc}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {item.cards.map((card, cIdx) => (
                      <CardView
                        key={`${item.rank}-${cIdx}`}
                        card={card}
                        size="xs"
                        highlighted={item.highlightIndices?.includes(cIdx) ?? false}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2.5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                <Sparkles className="h-3 w-3" />
                第 4 步 · 短牌 6+ 教学
              </span>
              <h2 className="mt-1 text-base font-bold text-white">节奏更快的 36 张短牌</h2>
            </div>

            <div className="rounded-xl border border-white/10 bg-slate-950/55 p-2.5 text-[11px] leading-relaxed text-slate-200">
              <ul className="space-y-1">
                <li>
                  • <strong className="text-white">36 张牌组：</strong>移除全部 2、3、4、5，仅保留 6 到 A，更容易凑出强牌。
                </li>
                <li>
                  • <strong className="text-white">3 人即可开局：</strong>人少也能随时开桌，大牌对决更刺激。
                </li>
              </ul>
            </div>

            {/* A-6-7-8-9 Wheel Straight */}
            <div className="rounded-xl border border-amber-400/30 bg-amber-950/25 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-200">最小顺子：A-6-7-8-9</span>
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                  A 可作 5
                </span>
              </div>
              <div className="mt-2 flex items-center justify-center gap-1.5">
                {SHORT_DECK_WHEEL.map((card, idx) => (
                  <CardView key={idx} card={card} size="sm" highlighted />
                ))}
              </div>
            </div>

            {/* Flush > Full House */}
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/30 p-2.5">
              <div className="text-xs font-bold text-emerald-200">核心区别：同花 &gt; 葫芦！</div>
              <p className="mt-0.5 text-[10px] text-slate-300">
                因为牌组更少，凑出 5 张同花比凑出葫芦更难，所以短牌中同花排名高于葫芦。
              </p>

              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-2 py-1.5">
                  <span className="text-[11px] font-bold text-emerald-300">同花（更大）</span>
                  <div className="flex items-center gap-0.5">
                    {SHORT_DECK_FLUSH.map((card, idx) => (
                      <CardView key={idx} card={card} size="xs" highlighted />
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-2 py-1.5">
                  <span className="text-[11px] font-semibold text-slate-300">葫芦（次之）</span>
                  <div className="flex items-center gap-0.5">
                    {SHORT_DECK_FULL_HOUSE.map((card, idx) => (
                      <CardView key={idx} card={card} size="xs" />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <div>
              <span className="inline-block rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                第 5 步 · 赛制与 🦑 鱿鱼游戏
              </span>
              <h2 className="mt-1 text-base font-bold text-white">特色玩法与夺冠目标</h2>
            </div>

            <div className="rounded-xl border border-amber-400/30 bg-amber-950/25 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                <Trophy className="h-4 w-4 text-amber-400" />
                <span>锦标赛模式</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                所有玩家初始积分相同，每 10 手牌盲注自动翻倍升级，积分归零即淘汰；坚持到最后成为唯一赢家即可夺冠！
              </p>
            </div>

            <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/25 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
                <span>🦑</span>
                <span>鱿鱼游戏（站立赏金玩法）</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-slate-300">
                <li>• 每赢下一个主池（Main Pot），即可获得 1 枚 🦑 标记安全上岸。</li>
                <li>• 当场上只剩最后 1 位没有 🦑 的玩家时，本轮鱿鱼游戏立即结算。</li>
                <li>
                  • 最后未得 🦑 者，需向每位已获 🦑 的安全玩家赔付{' '}
                  <strong className="text-amber-300">2×大盲 (BB)</strong> 积分，随后清空重新开始下一轮！
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={onStartSoloSetup}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.99]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>去开一局</span>
            </button>
          </div>
        )}
      </section>

      {/* Bottom Step Navigation */}
      <footer className="mt-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/10 py-2 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/15 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>上一步</span>
        </button>
        <button
          type="button"
          disabled={step === totalSteps - 1}
          onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-400 py-2 text-xs font-bold text-slate-950 shadow-md shadow-amber-400/20 transition hover:bg-amber-300 disabled:opacity-35"
        >
          <span>下一步</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </footer>
    </div>
  );
}
