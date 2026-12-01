import { Copy, Trash2, X } from 'lucide-react';
import type { ThemeSpec } from '../types/launcher';

interface LogDrawerProps {
  logs: string;
  gameRunning: boolean;
  theme: ThemeSpec;
  onClose: () => void;
  onClear: () => void;
  onCopy: () => void;
  onStopGame: () => void;
}

export function LogDrawer({ logs, gameRunning, theme, onClose, onClear, onCopy, onStopGame }: LogDrawerProps) {
  return (
    <section
      className="absolute inset-x-4 bottom-[68px] z-20 flex h-[min(320px,45vh)] flex-col rounded-lg border"
      style={{ background: theme.panel, borderColor: theme.panel3 }}
      aria-label="Launcher console"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b px-3" style={{ borderColor: theme.panel3 }}>
        <h2 className="text-xs font-semibold text-white">Console</h2>
        <div className="flex items-center gap-1">
          {gameRunning && (
            <button type="button" onClick={onStopGame} className="rounded px-2 py-1 text-[11px] text-red-300 hover:bg-white/5">
              Stop game
            </button>
          )}
          <button type="button" onClick={onCopy} className="rounded p-1.5 hover:bg-white/5" title="Copy logs" aria-label="Copy logs">
            <Copy size={14} color={theme.dim} />
          </button>
          <button type="button" onClick={onClear} className="rounded p-1.5 hover:bg-white/5" title="Clear logs" aria-label="Clear logs">
            <Trash2 size={14} color={theme.dim} />
          </button>
          <button type="button" onClick={onClose} className="rounded p-1.5 hover:bg-white/5" title="Close console" aria-label="Close console">
            <X size={15} color={theme.dim} />
          </button>
        </div>
      </header>
      <pre
        className="min-h-0 flex-1 overflow-auto p-3 font-code text-[11px] leading-relaxed text-white/80 select-text"
        style={{ background: theme.bg }}
      >
        {logs}
      </pre>
    </section>
  );
}
