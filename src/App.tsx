import { Spade } from 'lucide-react';

export function App() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-between bg-zinc-950 px-4 py-8 text-zinc-100">
      <header className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
          <Spade className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">SideHoldem</h1>
          <p className="text-xs text-zinc-400">Zero-Server P2P Side Panel Hold&apos;em</p>
        </div>
      </header>

      <main className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 text-center shadow-lg">
        <p className="text-sm font-medium text-zinc-200">Wave 1 Core Engine &amp; Protocol Ready</p>
        <p className="mt-2 text-xs text-zinc-400">
          本地离线 / WebRTC 点对点德州扑克桌面骨架已就绪，后续界面与联机模块将基于核心状态机与协议接入。
        </p>
      </main>

      <footer className="text-center text-xs text-zinc-500">
        纯积分娱乐，无金钱交易
      </footer>
    </div>
  );
}

export default App;
