import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Fetch `path`, optionally re-polling every `ms`. Returns [data, reload, error]. */
export function usePoll<T = any>(path: string | null, ms = 0): [T | null, () => void, string | null] {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  const load = useCallback(() => {
    if (!path) return;
    api<T>(path).then((d) => alive.current && (setData(d), setErr(null))).catch((e) => alive.current && setErr(e.message));
  }, [path]);
  useEffect(() => {
    alive.current = true;
    load();
    const t = ms ? setInterval(load, ms) : undefined;
    return () => { alive.current = false; if (t) clearInterval(t); };
  }, [load, ms]);
  return [data, load, err];
}
