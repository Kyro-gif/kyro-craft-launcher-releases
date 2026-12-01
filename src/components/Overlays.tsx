import React, { useEffect, useState } from 'react';
import {
  ArrowRight2,
  CloseCircle,
  FolderOpen,
  Gallery,
  Layer,
  TickCircle,
  Warning2,
} from 'iconsax-reactjs';
import {
  DEFAULT_INSTANCE_BG,
  InstanceLoader,
  LauncherConfig,
  LauncherInstance,
  LocalFolderInspection,
  ThemeSpec,
} from '../types/launcher';
import { readImageFileAsDataUrl } from '../utils/canvasArt';

async function sha256Hex(str: string): Promise<string> {
  const enc = new TextEncoder().encode(str);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function LoginOverlay({
  cfg,
  theme,
  onSignedIn,
  onDeleteAccount,
  onOpenConfirm,
}: {
  cfg: LauncherConfig;
  theme: ThemeSpec;
  onSignedIn: (patch: Partial<LauncherConfig>, msg?: string) => void;
  onDeleteAccount: (key: string) => void;
  onOpenConfirm: (msg: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = username.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(u)) {
      setError('Username: 3-16 characters, letters, numbers or _ only.');
      return;
    }

    if (mode === 'create') {
      if (password.length < 4) {
        setError('Password must be at least 4 characters.');
        return;
      }
      if (password !== confirmPass) {
        setError("Passwords don't match.");
        return;
      }
      if (cfg.accounts[u.toLowerCase()]) {
        setError('That username already exists.');
        return;
      }
      const salt = Math.random().toString(36).slice(2, 12);
      const hash = await sha256Hex(`${salt}:${password}`);
      const uid = crypto.randomUUID ? crypto.randomUUID() : `offline-${u.toLowerCase()}`;
      const accounts = {
        ...cfg.accounts,
        [u.toLowerCase()]: { name: u, salt, hash, uuid: uid },
      };
      onSignedIn(
        {
          accounts,
          username: u,
          uuid: uid,
          remember: remember ? { name: u } : {},
        },
        `Account created & signed in as ${u}`
      );
      return;
    }

    const acc = cfg.accounts[u.toLowerCase()];
    if (!acc) {
      setError('No account found. Create one below or continue as guest.');
      return;
    }
    const candidateHash = await sha256Hex(`${acc.salt}:${password}`);
    if (candidateHash !== acc.hash) {
      setError('Wrong username or password.');
      return;
    }
    onSignedIn(
      {
        username: acc.name,
        uuid: acc.uuid,
        remember: remember ? { name: acc.name } : {},
      },
      `Signed in as ${acc.name}`
    );
  };

  const handleForgot = async () => {
    const u = username.trim();
    const acc = cfg.accounts[u.toLowerCase()];
    if (!acc) {
      setError('Enter an existing username above to reset it.');
      return;
    }
    const ok = await onOpenConfirm(
      `Passwords are stored only locally and can't be recovered.\n\nDelete account '${acc.name}' so you can recreate it with a new password?`
    );
    if (ok) {
      onDeleteAccount(u.toLowerCase());
      setError('Account deleted. Press CREATE ACCOUNT.');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ background: theme.bg }}>
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-lg border p-5"
        style={{ background: theme.panel, borderColor: theme.panel3 }}
      >
        <header className="mb-5 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-md text-sm font-bold" style={{ background: theme.accent, color: theme.bg }}>K</span>
          <div>
            <h1 className="text-sm font-semibold text-white">Kyro Craft Launcher</h1>
            <p className="mt-0.5 text-[11px]" style={{ color: theme.dim }}>
              {mode === 'create' ? 'Create a local account' : 'Sign in or continue offline'}
            </p>
          </div>
        </header>

        <label className="mb-3 block text-[10px] font-medium uppercase tracking-wide" style={{ color: theme.dim }}>
          Username
          <input
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Username (e.g. Steve)"
            className="mt-1.5 h-9 w-full select-text rounded-md border px-2.5 text-xs text-white outline-none"
            style={{ background: theme.panel2, borderColor: theme.panel3 }}
          />
        </label>
        <label className="mb-3 block text-[10px] font-medium uppercase tracking-wide" style={{ color: theme.dim }}>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            className="mt-1.5 h-9 w-full select-text rounded-md border px-2.5 text-xs text-white outline-none"
            style={{ background: theme.panel2, borderColor: theme.panel3 }}
          />
        </label>
        {mode === 'create' && (
          <label className="mb-3 block text-[10px] font-medium uppercase tracking-wide" style={{ color: theme.dim }}>
            Confirm password
            <input
              type="password"
              value={confirmPass}
              onChange={(event) => setConfirmPass(event.target.value)}
              placeholder="Confirm password"
              className="mt-1.5 h-9 w-full select-text rounded-md border px-2.5 text-xs text-white outline-none"
              style={{ background: theme.panel2, borderColor: theme.panel3 }}
            />
          </label>
        )}

        <div className="mb-4 flex items-center justify-between gap-3 text-[11px]">
          <label className="flex items-center gap-2" style={{ color: theme.dim }}>
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} style={{ accentColor: theme.accent }} />
            Remember me
          </label>
          {mode === 'login' && (
            <button type="button" onClick={handleForgot} className="hover:underline" style={{ color: theme.accent }}>
              Forgot password?
            </button>
          )}
        </div>

        <button type="submit" className="h-9 w-full rounded-md text-xs font-semibold" style={{ background: theme.accent, color: theme.bg }}>
          {mode === 'create' ? 'Create account' : 'Log in'}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'create' : 'login');
            setError('');
          }}
          className="mt-2 h-9 w-full rounded-md border text-xs text-white"
          style={{ background: theme.panel2, borderColor: theme.panel3 }}
        >
          {mode === 'create' ? 'Back to sign in' : 'Create account'}
        </button>
        <button
          type="button"
          onClick={() => onSignedIn({ username: username.trim() || cfg.username || 'Player' }, 'Entered launcher offline session')}
          className="mt-3 h-8 w-full text-xs hover:underline"
          style={{ color: theme.dim }}
        >
          Continue as quick player ({username.trim() || cfg.username || 'Player'})
        </button>
        {error && <p className="mt-2 text-xs text-red-300" role="alert">{error}</p>}
      </form>
    </div>
  );
}

export function ConfirmModal({
  message,
  theme,
  onResolve,
  title,
  confirmLabel,
  danger = false,
}: {
  message: string;
  theme: ThemeSpec;
  onResolve: (val: boolean) => void;
  title?: string;
  confirmLabel?: string;
  danger?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        className="w-full max-w-md rounded-lg border p-5"
        style={{
          background: theme.panel,
          borderColor: danger ? 'rgba(239, 68, 68, 0.5)' : theme.panel3,
        }}
      >
        <div className="flex items-center gap-2.5">
          {danger && (
            <span
              className="px-2 py-0.5 rounded-md font-mono-ui text-[10px] font-bold uppercase tracking-wider border"
              style={{
                background: 'rgba(239, 68, 68, 0.14)',
                borderColor: 'rgba(239, 68, 68, 0.45)',
                color: '#fca5a5',
              }}
            >
              Confirm Delete
            </span>
          )}
          <h3 className="font-mono-ui text-base font-bold text-white">
            {title || 'Kyro Craft Launcher'}
          </h3>
        </div>
        <p className="mt-3 text-xs font-mono-ui leading-relaxed whitespace-pre-wrap text-slate-200">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={() => onResolve(false)}
            className="h-9 px-4 rounded-xl font-mono-ui text-xs text-white cursor-pointer border border-white/10 hover:bg-white/10 active:translate-y-[1px] transition-all"
            style={{ background: theme.panel2 }}
          >
            Cancel
          </button>
          <button
            onClick={() => onResolve(true)}
            className="h-9 px-4 rounded-xl font-mono-ui text-xs font-bold cursor-pointer border active:translate-y-[1px] transition-all"
            style={
              danger
                ? {
                    background: 'rgba(220, 38, 38, 0.9)',
                    borderColor: 'rgba(248, 113, 113, 0.65)',
                    color: '#ffffff',
                  }
                : {
                    background: theme.accent,
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: '#04130f',
                  }
            }
          >
            {confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AllVersionsModal({
  versions,
  theme,
  onSelect,
  onClose,
}: {
  versions: string[];
  theme: ThemeSpec;
  onSelect: (ver: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const filtered = versions.filter((v) => !search.trim() || v.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        className="w-full max-w-sm rounded-lg border p-4 flex flex-col"
        style={{ background: theme.panel, borderColor: theme.panel3 }}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-mono-ui text-base font-bold text-white">Select version</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="h-7 w-7 rounded-lg font-mono-ui text-xs text-white cursor-pointer inline-flex items-center justify-center"
            style={{ background: theme.panel2 }}
          >
            <CloseCircle size={15} color="currentColor" variant="Linear" />
          </button>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search (e.g. 1.21)"
          className="w-full h-9 rounded-xl px-3 mb-2.5 text-xs font-mono-ui text-white outline-none border-2"
          style={{ background: theme.bg, borderColor: theme.accent }}
          autoFocus
        />
        <div
          className="h-80 overflow-y-auto rounded-xl p-1.5 space-y-1 font-mono-ui text-xs"
          style={{ background: theme.bg }}
        >
          {filtered.map((v) => (
            <button
              key={v}
              onClick={() => onSelect(v)}
              className="w-full text-left px-3 py-1.5 rounded-lg text-white hover:opacity-90 cursor-pointer block"
              style={{ background: 'transparent' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = theme.panel2)}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function EditInstanceModal({
  instance,
  theme,
  onSave,
  onClose,
}: {
  instance: LauncherInstance;
  theme: ThemeSpec;
  onSave: (patch: { iconDataUrl: string; bgDataUrl: string; description: string }) => void;
  onClose: () => void;
}) {
  const [iconInput, setIconInput] = useState(instance.iconDataUrl || '');
  const [bgInput, setBgInput] = useState(instance.bgDataUrl || '');
  const [descInput, setDescInput] = useState(instance.description || '');
  const [previewErr, setPreviewErr] = useState(false);
  const [bgPreviewErr, setBgPreviewErr] = useState(false);

  useEffect(() => {
    setPreviewErr(false);
  }, [iconInput]);

  useEffect(() => {
    setBgPreviewErr(false);
  }, [bgInput]);

  const effectivePreviewBg = !bgInput.trim() || bgPreviewErr ? DEFAULT_INSTANCE_BG : bgInput.trim();
  const isCustomBg = Boolean(bgInput.trim() && bgInput.trim() !== DEFAULT_INSTANCE_BG && !bgPreviewErr);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            iconDataUrl: iconInput.trim(),
            bgDataUrl: bgInput.trim() || DEFAULT_INSTANCE_BG,
            description: descInput.trim(),
          });
        }}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-lg border p-5 font-mono-ui"
        style={{ background: theme.panel, borderColor: theme.panel3 }}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-base font-bold text-white">Edit instance</h3>
            <p className="text-[11px]" style={{ color: theme.dim }}>
              {instance.name} • {instance.mc_version} ({instance.loader})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-7 w-7 rounded-lg text-xs text-white cursor-pointer inline-flex items-center justify-center"
            style={{ background: theme.panel2 }}
          >
            <CloseCircle size={15} color="currentColor" variant="Linear" />
          </button>
        </div>

        <label className="block text-[11px] font-bold" style={{ color: theme.dim }}>
          INSTANCE LOGO (FILE OR IMAGE URL)
        </label>
        <div className="mt-1.5 flex items-center gap-3">
          <div
            className="w-16 h-16 rounded-xl flex items-center justify-center overflow-hidden border shrink-0"
            style={{
              background: theme.panel2,
              borderColor: iconInput.trim() && !previewErr ? theme.accent : 'rgba(255,255,255,0.1)',
            }}
          >
            {iconInput.trim() && !previewErr ? (
              <img
                src={iconInput.trim()}
                alt={instance.name}
                onError={() => setPreviewErr(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Layer size={28} color={theme.accent} variant="Linear" />
            )}
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <input
              type="text"
              value={iconInput}
              onChange={(e) => setIconInput(e.target.value)}
              placeholder="Paste image URL (https://...) or choose file"
              className="w-full h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
              style={{ background: theme.bg, borderColor: theme.accent }}
            />
            <div className="flex items-center gap-2">
              <label
                className="h-7 px-3 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5"
                style={{ background: theme.panel2 }}
              >
                <Gallery size={13} color="currentColor" variant="Linear" />
                <span>Upload image</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await readImageFileAsDataUrl(file, 512).catch(() => '');
                    if (dataUrl) setIconInput(dataUrl);
                    e.target.value = '';
                  }}
                />
              </label>
              {iconInput.trim() && (
                <button
                  type="button"
                  onClick={() => setIconInput('')}
                  className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1"
                  style={{ background: theme.panel2 }}
                >
                  <CloseCircle size={13} color="currentColor" variant="Linear" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <label className="block mt-4 text-[11px] font-bold" style={{ color: theme.dim }}>
          INSTANCE BACKGROUND (FILE OR IMAGE URL)
        </label>
        <div
          className="mt-1.5 relative h-20 w-full rounded-xl overflow-hidden border"
          style={{
            background: theme.bg,
            borderColor: isCustomBg ? theme.accent : 'rgba(255,255,255,0.12)',
          }}
        >
          <img
            src={effectivePreviewBg}
            alt="Instance background preview"
            onError={() => setBgPreviewErr(true)}
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(90deg, rgba(8,11,20,0.82) 0%, rgba(8,11,20,0.35) 60%, rgba(8,11,20,0.68) 100%)',
            }}
          />
          <div className="absolute left-3 bottom-2 text-[10px] font-bold text-white">
            {isCustomBg ? 'Custom instance background' : 'Default Kyro instance background'}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="text"
            value={bgInput === DEFAULT_INSTANCE_BG ? '' : bgInput}
            onChange={(e) => setBgInput(e.target.value)}
            placeholder="Default artwork (or paste image URL...)"
            className="flex-1 min-w-0 h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
            style={{ background: theme.bg, borderColor: theme.accent }}
          />
          <label
            className="h-9 px-3 rounded-xl text-[11px] text-white cursor-pointer inline-flex items-center gap-1.5 shrink-0"
            style={{ background: theme.panel2 }}
          >
            <Gallery size={13} color="currentColor" variant="Linear" />
            <span>File</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const dataUrl = await readImageFileAsDataUrl(file, 1600).catch(() => '');
                if (dataUrl) setBgInput(dataUrl);
                e.target.value = '';
              }}
            />
          </label>
          {isCustomBg && (
            <button
              type="button"
              onClick={() => setBgInput(DEFAULT_INSTANCE_BG)}
              className="h-9 px-2.5 rounded-xl text-[11px] text-white cursor-pointer inline-flex items-center gap-1 shrink-0"
              style={{ background: theme.panel2 }}
              title="Reset to default background"
            >
              <CloseCircle size={13} color="currentColor" variant="Linear" />
              <span>Default</span>
            </button>
          )}
        </div>

        <label className="block mt-4 text-[11px] font-bold" style={{ color: theme.dim }}>
          DESCRIPTION
        </label>
        <textarea
          rows={2}
          maxLength={160}
          value={descInput}
          onChange={(e) => setDescInput(e.target.value)}
          placeholder="Describe this instance (modpack, server, survival theme...)"
          className="mt-1.5 w-full rounded-xl p-3 text-xs text-white border-2 outline-none resize-none"
          style={{ background: theme.bg, borderColor: theme.accent }}
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl text-xs text-white cursor-pointer"
            style={{ background: theme.panel2 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
            style={{ background: theme.accent, color: '#04130f' }}
          >
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}

export function ImportLocalFolderModal({
  inspection,
  versions,
  existingNames,
  theme,
  onPickAnotherFolder,
  onConfirm,
  onClose,
}: {
  inspection: LocalFolderInspection;
  versions: string[];
  existingNames: string[];
  theme: ThemeSpec;
  onPickAnotherFolder: () => void;
  onConfirm: (payload: {
    name: string;
    description: string;
    iconDataUrl: string;
    mcVersion: string;
    loader: InstanceLoader;
    ram: number;
  }) => void;
  onClose: () => void;
}) {
  const [nameInput, setNameInput] = useState(inspection.suggestedName);
  const [descInput, setDescInput] = useState(inspection.suggestedDesc);
  const [iconInput, setIconInput] = useState(inspection.suggestedIconUrl);
  const [mcVerInput, setMcVerInput] = useState(inspection.mcVersion || '1.20.4');
  const [loaderInput, setLoaderInput] = useState<InstanceLoader>(inspection.loader || 'Vanilla');
  const [ramInput, setRamInput] = useState(inspection.suggestedRam || 4);
  const [iconErr, setIconErr] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setNameInput(inspection.suggestedName);
    setDescInput(inspection.suggestedDesc);
    setIconInput(inspection.suggestedIconUrl);
    setMcVerInput(inspection.mcVersion || '1.20.4');
    setLoaderInput(inspection.loader || 'Vanilla');
    setRamInput(inspection.suggestedRam || 4);
    setIconErr(false);
    setError('');
  }, [inspection]);

  useEffect(() => {
    setIconErr(false);
  }, [iconInput]);

  const cleanCandidate = nameInput.replace(/[^A-Za-z0-9 _.-]/g, '').trim();
  const isDuplicate =
    Boolean(cleanCandidate) &&
    existingNames.some((n) => n.toLowerCase() === cleanCandidate.toLowerCase());

  const versionOptions = React.useMemo(() => {
    const list = versions.slice(0, 45);
    if (mcVerInput && !list.includes(mcVerInput)) {
      return [mcVerInput, ...list];
    }
    return list;
  }, [versions, mcVerInput]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cleanCandidate) {
      setError('Please enter a valid instance name.');
      return;
    }
    if (isDuplicate) {
      setError(`An instance named '${cleanCandidate}' already exists. Choose a different name.`);
      return;
    }
    if (!mcVerInput.trim()) {
      setError('Please select or enter a Minecraft version.');
      return;
    }
    onConfirm({
      name: cleanCandidate,
      description: descInput.trim().slice(0, 160),
      iconDataUrl: iconInput.trim(),
      mcVersion: mcVerInput.trim(),
      loader: loaderInput,
      ram: ramInput,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-lg border p-5 font-mono-ui"
        style={{ background: theme.panel, borderColor: theme.panel3 }}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-white">Import local folder</h3>
              <span
                className="px-2 py-0.5 rounded-md text-[10px] font-bold border"
                style={{
                  background: theme.panel2,
                  borderColor: `${theme.accent}55`,
                  color: theme.accent,
                }}
              >
                {inspection.detectedSource}
              </span>
            </div>
            <p className="text-[11px] mt-0.5 truncate" style={{ color: theme.dim }} title={inspection.gameDir}>
              {inspection.gameDir || inspection.folderName}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onPickAnotherFolder}
              className="h-7 px-2.5 rounded-lg text-[11px] text-white cursor-pointer inline-flex items-center gap-1"
              style={{ background: theme.panel2 }}
              title="Pick a different local folder"
            >
              <FolderOpen size={13} color="currentColor" variant="Linear" />
              <span>Change</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-7 w-7 rounded-lg text-xs text-white cursor-pointer inline-flex items-center justify-center"
              style={{ background: theme.panel2 }}
            >
              <CloseCircle size={15} color="currentColor" variant="Linear" />
            </button>
          </div>
        </div>

        {/* Detected contents summary */}
        <div className="grid grid-cols-5 gap-1.5 mb-3">
          {[
            { label: 'Mods', val: inspection.counts.mods },
            { label: 'Configs', val: inspection.counts.configs },
            { label: 'Worlds', val: inspection.counts.worlds },
            { label: 'Res. Packs', val: inspection.counts.resourcepacks },
            { label: 'Shaders', val: inspection.counts.shaderpacks },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl px-2 py-2 text-center border border-white/10"
              style={{ background: theme.panel2 }}
            >
              <div className="text-sm font-bold" style={{ color: stat.val > 0 ? theme.accent : '#ffffff' }}>
                {stat.val}
              </div>
              <div className="text-[10px]" style={{ color: theme.dim }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>

        {inspection.warnings.length > 0 && (
          <div className="mb-3 rounded-xl p-2.5 border border-amber-400/35 bg-amber-500/10 flex items-start gap-2 text-[11px] text-amber-200 leading-relaxed">
            <Warning2 size={15} color="currentColor" variant="Linear" className="shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {inspection.warnings.map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          </div>
        )}

        <label className="block text-[11px] font-bold" style={{ color: theme.dim }}>
          INSTANCE NAME
        </label>
        <input
          type="text"
          value={nameInput}
          onChange={(e) => {
            setNameInput(e.target.value);
            if (error) setError('');
          }}
          placeholder="My Imported Modpack"
          className="mt-1 w-full h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
          style={{
            background: theme.bg,
            borderColor: isDuplicate ? '#f87171' : theme.accent,
          }}
        />
        {isDuplicate && (
          <div className="mt-1 text-[11px] text-rose-400">
            Name &apos;{cleanCandidate}&apos; is already used by an existing instance.
          </div>
        )}

        <label className="block mt-3 text-[11px] font-bold" style={{ color: theme.dim }}>
          DESCRIPTION (OPTIONAL)
        </label>
        <input
          type="text"
          maxLength={160}
          value={descInput}
          onChange={(e) => setDescInput(e.target.value)}
          placeholder="Modpack note or source info..."
          className="mt-1 w-full h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
          style={{ background: theme.bg, borderColor: theme.accent }}
        />

        <label className="block mt-3 text-[11px] font-bold" style={{ color: theme.dim }}>
          CUSTOM LOGO (FILE OR URL)
        </label>
        <div className="mt-1 flex items-center gap-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden border shrink-0"
            style={{
              background: theme.panel2,
              borderColor: iconInput.trim() && !iconErr ? theme.accent : 'rgba(255,255,255,0.1)',
            }}
          >
            {iconInput.trim() && !iconErr ? (
              <img
                src={iconInput.trim()}
                alt="Imported instance logo"
                onError={() => setIconErr(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Layer size={18} color={theme.accent} variant="Linear" />
            )}
          </div>
          <input
            type="text"
            value={iconInput}
            onChange={(e) => setIconInput(e.target.value)}
            placeholder="Auto-detected or paste URL / upload..."
            className="flex-1 min-w-0 h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
            style={{ background: theme.bg, borderColor: theme.accent }}
          />
          <label
            className="h-9 px-2.5 rounded-xl text-[11px] text-white cursor-pointer inline-flex items-center gap-1 shrink-0"
            style={{ background: theme.panel2 }}
          >
            <Gallery size={13} color="currentColor" variant="Linear" />
            <span>File</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const dataUrl = await readImageFileAsDataUrl(file, 512).catch(() => '');
                if (dataUrl) setIconInput(dataUrl);
                e.target.value = '';
              }}
            />
          </label>
          {iconInput.trim() && (
            <button
              type="button"
              onClick={() => setIconInput('')}
              className="h-9 px-2 rounded-xl text-[11px] text-white cursor-pointer inline-flex items-center justify-center shrink-0"
              style={{ background: theme.panel2 }}
              title="Clear logo"
            >
              <CloseCircle size={13} color="currentColor" variant="Linear" />
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold" style={{ color: inspection.missingFields?.includes('mcVersion') ? '#fbbf24' : theme.dim }}>
              MINECRAFT VERSION {inspection.missingFields?.includes('mcVersion') ? '*' : ''}
            </label>
            <select
              value={mcVerInput}
              onChange={(e) => setMcVerInput(e.target.value)}
              className="mt-1 w-full h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
              style={{
                background: theme.bg,
                borderColor: inspection.missingFields?.includes('mcVersion') ? '#fbbf24' : theme.accent,
              }}
            >
              {versionOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold" style={{ color: inspection.missingFields?.includes('loader') ? '#fbbf24' : theme.dim }}>
              MODLOADER {inspection.missingFields?.includes('loader') ? '*' : ''}
            </label>
            <select
              value={loaderInput}
              onChange={(e) => setLoaderInput(e.target.value as InstanceLoader)}
              className="mt-1 w-full h-9 rounded-xl px-2.5 text-xs text-white border-2 outline-none"
              style={{
                background: theme.bg,
                borderColor: inspection.missingFields?.includes('loader') ? '#fbbf24' : theme.accent,
              }}
            >
              <option value="Vanilla">Vanilla</option>
              <option value="Fabric">Fabric</option>
              <option value="Forge">Forge</option>
              <option value="NeoForge">NeoForge</option>
              <option value="Quilt">Quilt</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        <label className="block mt-3 text-[11px] font-bold" style={{ color: theme.dim }}>
          RAM: {ramInput} GB
        </label>
        <input
          type="range"
          min={1}
          max={16}
          step={1}
          value={ramInput}
          onChange={(e) => setRamInput(Number(e.target.value))}
          className="mt-1 w-full cursor-pointer"
          style={{ accentColor: theme.accent }}
        />

        <div className="mt-2 text-[11px] leading-relaxed" style={{ color: theme.dim }}>
          Linked directly to your selected folder so existing mods, configs, and worlds launch without re-downloading.
        </div>

        {error && <div className="mt-2 text-xs text-rose-400">{error}</div>}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl text-xs text-white cursor-pointer"
            style={{ background: theme.panel2 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
            style={{ background: theme.accent, color: '#04130f' }}
          >
            <TickCircle size={14} color="currentColor" variant="Linear" />
            <span>Import & link instance</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export function CloneInstanceModal({
  sourceName,
  existingNames,
  theme,
  onConfirm,
  onClose,
}: {
  sourceName: string;
  existingNames: string[];
  theme: ThemeSpec;
  onConfirm: (newName: string) => void;
  onClose: () => void;
}) {
  const [nameInput, setNameInput] = useState(`${sourceName} Copy`);
  const [error, setError] = useState('');

  const clean = nameInput.replace(/[^A-Za-z0-9 _.-]/g, '').trim();
  const isDuplicate =
    Boolean(clean) && existingNames.some((n) => n.toLowerCase() === clean.toLowerCase());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean) {
            setError('Enter a valid instance name.');
            return;
          }
          if (isDuplicate) {
            setError(`An instance named '${clean}' already exists.`);
            return;
          }
          onConfirm(clean);
        }}
        className="w-full max-w-md rounded-lg border p-5 font-mono-ui"
        style={{ background: theme.panel, borderColor: theme.panel3 }}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-base font-bold text-white">Clone instance</h3>
            <p className="text-[11px]" style={{ color: theme.dim }}>
              Duplicate &apos;{sourceName}&apos; (mods, packs, worlds &amp; configs)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-7 w-7 rounded-lg text-xs text-white cursor-pointer inline-flex items-center justify-center"
            style={{ background: theme.panel2 }}
          >
            <CloseCircle size={15} color="currentColor" variant="Linear" />
          </button>
        </div>

        <label className="block text-[11px] font-bold" style={{ color: theme.dim }}>
          NEW INSTANCE NAME
        </label>
        <input
          type="text"
          value={nameInput}
          onChange={(e) => {
            setNameInput(e.target.value);
            if (error) setError('');
          }}
          className="mt-1.5 w-full h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
          style={{ background: theme.bg, borderColor: isDuplicate ? '#f87171' : theme.accent }}
          autoFocus
        />
        {error && <div className="mt-2 text-xs text-rose-400">{error}</div>}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl text-xs text-white cursor-pointer"
            style={{ background: theme.panel2 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
            style={{ background: theme.accent, color: '#04130f' }}
          >
            <TickCircle size={14} color="currentColor" variant="Linear" />
            <span>Clone instance</span>
          </button>
        </div>
      </form>
    </div>
  );
}

const SYNC_FILE_OPTIONS = [
  { id: 'options.txt', label: 'options.txt (Keybinds & Video)' },
  { id: 'optionsof.txt', label: 'optionsof.txt (OptiFine / Video)' },
  { id: 'optionsshaders.txt', label: 'optionsshaders.txt (Shaders)' },
  { id: 'servers.dat', label: 'servers.dat (Server list)' },
];

export function SyncConfigsModal({
  instances,
  defaultSource,
  theme,
  onSync,
  onClose,
}: {
  instances: LauncherInstance[];
  defaultSource: string;
  theme: ThemeSpec;
  onSync: (payload: { sourceName: string; targetNames: string[]; files: string[] }) => void;
  onClose: () => void;
}) {
  const [sourceName, setSourceName] = useState(defaultSource || instances[0]?.name || 'Default');
  const [selectedFiles, setSelectedFiles] = useState<string[]>([
    'options.txt',
    'optionsof.txt',
    'optionsshaders.txt',
    'servers.dat',
  ]);
  const [selectedTargets, setSelectedTargets] = useState<string[]>(() =>
    instances.filter((i) => i.name !== (defaultSource || instances[0]?.name)).map((i) => i.name)
  );
  const [error, setError] = useState('');

  const availableTargets = instances.filter((i) => i.name !== sourceName);

  const toggleFile = (fileId: string) => {
    setSelectedFiles((prev) =>
      prev.includes(fileId) ? prev.filter((f) => f !== fileId) : [...prev, fileId]
    );
  };

  const toggleTarget = (instName: string) => {
    setSelectedTargets((prev) =>
      prev.includes(instName) ? prev.filter((t) => t !== instName) : [...prev, instName]
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const validTargets = selectedTargets.filter((t) => t !== sourceName);
          if (!selectedFiles.length) {
            setError('Select at least one config file to sync.');
            return;
          }
          if (!validTargets.length) {
            setError('Select at least one target instance.');
            return;
          }
          onSync({ sourceName, targetNames: validTargets, files: selectedFiles });
        }}
        className="w-full max-w-lg rounded-lg border p-5 font-mono-ui"
        style={{ background: theme.panel, borderColor: theme.panel3 }}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-base font-bold text-white">Sync configs &amp; servers</h3>
            <p className="text-[11px]" style={{ color: theme.dim }}>
              Copy options.txt, shader configs, and servers.dat across instances
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-7 w-7 rounded-lg text-xs text-white cursor-pointer inline-flex items-center justify-center"
            style={{ background: theme.panel2 }}
          >
            <CloseCircle size={15} color="currentColor" variant="Linear" />
          </button>
        </div>

        <label className="block text-[11px] font-bold" style={{ color: theme.dim }}>
          SOURCE INSTANCE
        </label>
        <select
          value={sourceName}
          onChange={(e) => {
            const nextSrc = e.target.value;
            setSourceName(nextSrc);
            setSelectedTargets((prev) => prev.filter((t) => t !== nextSrc));
          }}
          className="mt-1 w-full h-9 rounded-xl px-3 text-xs text-white border-2 outline-none"
          style={{ background: theme.bg, borderColor: theme.accent }}
        >
          {instances.map((i) => (
            <option key={i.name} value={i.name}>
              {i.name} ({i.mc_version} • {i.loader})
            </option>
          ))}
        </select>

        <div className="mt-3 text-[11px] font-bold" style={{ color: theme.dim }}>
          FILES TO SYNC
        </div>
        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {SYNC_FILE_OPTIONS.map((f) => (
            <label
              key={f.id}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[11px] text-white cursor-pointer border border-white/10"
              style={{ background: theme.panel2 }}
            >
              <input
                type="checkbox"
                checked={selectedFiles.includes(f.id)}
                onChange={() => toggleFile(f.id)}
                style={{ accentColor: theme.accent }}
              />
              <span className="truncate">{f.label}</span>
            </label>
          ))}
        </div>

        <div className="mt-3 text-[11px] font-bold" style={{ color: theme.dim }}>
          TARGET INSTANCES
        </div>
        <div
          className="mt-1.5 max-h-36 overflow-y-auto rounded-xl p-2 space-y-1 border border-white/10"
          style={{ background: theme.bg }}
        >
          {availableTargets.length === 0 ? (
            <div className="text-[11px] py-2 text-center" style={{ color: theme.dim }}>
              Create another instance first to sync files to it.
            </div>
          ) : (
            availableTargets.map((i) => (
              <label
                key={i.name}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-white cursor-pointer hover:opacity-90"
                style={{ background: theme.panel2 }}
              >
                <input
                  type="checkbox"
                  checked={selectedTargets.includes(i.name)}
                  onChange={() => toggleTarget(i.name)}
                  style={{ accentColor: theme.accent }}
                />
                <span className="truncate flex-1">{i.name}</span>
                <span className="text-[10px]" style={{ color: theme.dim }}>
                  {i.mc_version}
                </span>
              </label>
            ))
          )}
        </div>

        {error && <div className="mt-2 text-xs text-rose-400">{error}</div>}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl text-xs text-white cursor-pointer"
            style={{ background: theme.panel2 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={availableTargets.length === 0}
            className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
            style={{ background: theme.accent, color: '#04130f' }}
          >
            <TickCircle size={14} color="currentColor" variant="Linear" />
            <span>Sync selected</span>
          </button>
        </div>
      </form>
    </div>
  );
}
