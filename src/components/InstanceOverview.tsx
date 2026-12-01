import { Cpu, Gamepad2, Layers3, MemoryStick, Timer } from 'lucide-react';
import type { LauncherInstance, ThemeSpec } from '../types/launcher';

interface InstanceOverviewProps {
  instance: LauncherInstance;
  instances: LauncherInstance[];
  username: string;
  playtime: number;
  javaStatus: string;
  theme: ThemeSpec;
  onInstanceChange: (name: string) => void;
  onUsernameChange: (username: string) => void;
  onRamChange: (ram: number) => void;
}

function formatPlaytime(seconds: number): string {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return `${hours}h ${minutes}m`;
}

export function InstanceOverview({
  instance,
  instances,
  username,
  playtime,
  javaStatus,
  theme,
  onInstanceChange,
  onUsernameChange,
  onRamChange,
}: InstanceOverviewProps) {
  const activeMods = instance.mods.filter((mod) => mod.enabled).length;
  const displayedRam = Math.min(6, Math.max(2, instance.ram));
  const cardStyle = { background: theme.panel, borderColor: theme.panel3 };
  const inputStyle = { background: theme.bg, borderColor: theme.panel3 };
  const rows = [
    { label: 'Version', value: instance.mc_version, Icon: Layers3 },
    { label: 'Loader', value: instance.loader, Icon: Gamepad2 },
    { label: 'RAM', value: `${instance.ram} GB`, Icon: MemoryStick },
    { label: 'Played', value: formatPlaytime(playtime), Icon: Timer },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.15fr_1fr_.85fr]">
      <section className="rounded-xl border p-4" style={cardStyle}>
        <h2 className="mb-3 text-sm font-extrabold text-white">Instance</h2>
        <label className="block text-xs font-bold" style={{ color: theme.dim }}>
          <select
            value={instance.name}
            onChange={(event) => onInstanceChange(event.target.value)}
            aria-label="Select instance"
            className="mt-1.5 h-10 w-full select-text rounded-lg border-2 px-3 text-sm font-bold text-white outline-none focus:border-[var(--accent)]"
            style={inputStyle}
          >
            {instances.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </label>
        <label className="mt-3 block text-xs font-bold" style={{ color: theme.dim }}>
          Username
          <input
            type="text"
            maxLength={16}
            value={username}
            onChange={(event) => onUsernameChange(event.target.value)}
            className="mt-1.5 h-10 w-full select-text rounded-lg border-2 px-3 text-sm font-bold text-white outline-none focus:border-[var(--accent)]"
            style={inputStyle}
          />
        </label>
      </section>

      <section className="rounded-xl border p-4" style={cardStyle}>
        <h2 className="mb-2 text-sm font-extrabold text-white/85">Quick info</h2>
        <ul className="space-y-0.5">
          {rows.map(({ label, value, Icon }) => (
            <li key={label} className="flex items-center gap-2.5 py-1.5 text-[13px]" style={{ color: theme.dim }}>
              <Icon size={16} color={theme.accent} />
              <span>{label}</span>
              <strong className="ml-auto font-code text-xs font-bold text-white">{value}</strong>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border p-4" style={cardStyle}>
        <h2 className="mb-3 text-sm font-extrabold text-white/85">Environment &amp; mods</h2>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2" style={{ color: theme.dim }}>
            <Cpu size={15} color={theme.accent} /> Java runtime
          </span>
          <span className="text-right font-bold text-white">{javaStatus}</span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2" style={{ color: theme.dim }}>
            <Gamepad2 size={15} color={theme.accent2} /> Active mods
          </span>
          <span className="font-code font-bold text-white">{activeMods}</span>
        </div>
        <label className="mt-3 block text-xs font-bold" style={{ color: theme.dim }}>
          Memory allocation <span className="ml-1 font-code text-white">{instance.ram} GB</span>
          <input
            type="range"
            min={2}
            max={6}
            step={1}
            value={displayedRam}
            onChange={(event) => onRamChange(Number(event.target.value))}
            className="mt-2 w-full cursor-pointer"
            style={{ accentColor: theme.accent }}
            aria-label="Memory allocation"
          />
          <span className="flex justify-between font-code text-[10px] font-normal" style={{ color: theme.dim }}>
            <span>2 GB</span><span>6 GB</span>
          </span>
        </label>
      </section>
    </div>
  );
}
