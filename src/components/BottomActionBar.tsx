import { Download, Play, Terminal } from 'lucide-react';
import type { ThemeSpec } from '../types/launcher';

interface BottomActionBarProps {
  installed: boolean;
  busy: boolean;
  gameRunning: boolean;
  progress: number;
  status: string;
  version: string;
  loader: string;
  logOpen: boolean;
  theme: ThemeSpec;
  onLaunch: () => void;
  onInstall: () => void;
  onToggleLogs: () => void;
}

export function BottomActionBar({
  installed,
  busy,
  gameRunning,
  progress,
  status,
  version,
  loader,
  logOpen,
  theme,
  onLaunch,
  onInstall,
  onToggleLogs,
}: BottomActionBarProps) {
  const label = busy
    ? 'Preparing...'
    : gameRunning
      ? 'Minecraft is running'
      : installed
        ? `Launch ${version}`
        : `Install ${version} (${loader})`;

  return (
    <section className="mt-auto shrink-0 pt-3" aria-label="Game actions">
      <button
        type="button"
        onClick={installed ? onLaunch : onInstall}
        disabled={busy || gameRunning}
        className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl px-4 text-base font-extrabold transition-[filter,transform] hover:brightness-105 active:translate-y-0.5 disabled:cursor-progress disabled:opacity-60"
        style={{
          background: theme.accent,
          color: theme.bg,
          boxShadow: `0 3px 0 ${theme.accent2}`,
        }}
      >
        {installed ? <Play size={20} fill="currentColor" /> : <Download size={20} />}
        {label}
      </button>
      {progress > 0 && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: theme.panel }}>
          <div
            className="h-full transition-[width] duration-200"
            style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%`, background: theme.accent }}
          />
        </div>
      )}
      <div className="mt-2 flex min-h-7 items-center justify-between gap-3 text-xs" style={{ color: theme.dim }}>
        <span className="truncate">{status === 'Idle' ? 'Ready to launch' : status}</span>
        <button
          type="button"
          onClick={onToggleLogs}
          aria-expanded={logOpen}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-bold hover:bg-white/[0.06]"
          style={{ color: logOpen ? theme.accent : theme.dim }}
        >
          <Terminal size={14} />
          Console
        </button>
      </div>
    </section>
  );
}
