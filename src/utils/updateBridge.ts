import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import { isTauriRuntime } from './tauriBridge';

export interface LauncherUpdate {
  version: string;
  currentVersion: string;
  notes: string | null;
  install: (onProgress: (downloaded: number, total: number | null) => void) => Promise<void>;
}

export async function checkForLauncherUpdate(): Promise<LauncherUpdate | null> {
  if (!isTauriRuntime()) return null;

  const update = await check();
  if (!update) return null;

  return {
    version: update.version,
    currentVersion: update.currentVersion,
    notes: update.body,
    install: async (onProgress) => {
      let downloaded = 0;
      let total: number | null = null;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? null;
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
        }
        onProgress(downloaded, total);
      });
      await relaunch();
    },
  };
}