// Loading the gold files: the manifest, then Parquet files on demand.
import { parquetReadObjects } from "hyparquet";
import { useEffect, useState } from "react";

export interface FileEntry {
  path: string;
  md5: string;
  rows: number;
}

export interface SeasonEntry {
  season: string;
  year_end: number;
  period_start: string;
  period_end: string;
  published: string;
  source_url: string;
  pipeline_version: string;
  built_at: string;
  files: Record<string, FileEntry>;
}

export interface Manifest {
  pipeline_version: string;
  built_at: string;
  seasons: SeasonEntry[];
  tables: Record<string, FileEntry>;
}

/** URL of a file in the deployed data folder. BASE_URL is Vite's `base`. */
export const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/${path}`;

export async function loadManifest(): Promise<Manifest> {
  const res = await fetch(dataUrl("manifest.json"));
  if (!res.ok) throw new Error(`Could not load the data manifest (HTTP ${res.status}).`);
  const manifest = (await res.json()) as Manifest;
  manifest.seasons.sort((a, b) => a.year_end - b.year_end);
  return manifest;
}

// One promise per file, so each file is fetched at most once per visit, however
// many components ask for it. A failed fetch is forgotten so it can be retried.
const cache = new Map<string, Promise<unknown[]>>();

export function loadParquet<T>(path: string): Promise<T[]> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(dataUrl(path)).then(async (res) => {
      if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status}).`);
      // The files are small (tens to hundreds of kB), so read each one whole
      // rather than with HTTP range requests.
      return parquetReadObjects({ file: await res.arrayBuffer() });
    });
    cache.set(path, p);
    p.catch(() => cache.delete(path));
  }
  return p as Promise<T[]>;
}

export interface AsyncState<T> {
  data?: T;
  error?: Error;
  loading: boolean;
}

/**
 * Runs an async loader and tracks its result.
 *
 * React note: a custom hook is a function whose name starts with `use` and
 * that calls other hooks. This one keeps the result in `useState` (so the
 * component re-renders when it arrives) and starts the work in `useEffect`
 * (which runs after rendering, and again whenever `key` changes). The `live`
 * flag ignores a result that arrives after the inputs have changed again.
 */
export function useAsync<T>(load: () => Promise<T>, key: string): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ loading: true });
  useEffect(() => {
    let live = true;
    setState((s) => ({ data: s.data, loading: true }));
    load().then(
      (data) => live && setState({ data, loading: false }),
      (error: unknown) =>
        live &&
        setState({ error: error instanceof Error ? error : new Error(String(error)), loading: false }),
    );
    return () => {
      live = false;
    };
    // `load` is a new function on every render; `key` says when it really changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}
