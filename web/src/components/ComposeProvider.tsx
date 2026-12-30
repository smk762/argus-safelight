"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";

import { ApiError, generate, preflight as runPreflight } from "@/lib/api";
import { staticDemo } from "@/lib/demo";
import { canExpand, defaultCompose, normaliseCompose, preflightKey, toRequest, withoutPixels, type ComposeState } from "@/lib/compose";
import { IDLE, isRunning, liveReducer, type LiveState } from "@/lib/live";
import type { Preflight } from "@/lib/types";

import { useDarkroom } from "./DarkroomProvider";

export interface PreflightStatus {
  state: "idle" | "checking" | "done" | "error";
  result: Preflight | null;
  error: string | null;
  /** The request the result answers, to tell a stale verdict from a current one. */
  forRequest: string | null;
}

export interface Compose {
  compose: ComposeState;
  /** False until the server's catalogue has set the defaults. */
  ready: boolean;
  update: (patch: Partial<ComposeState> | ((current: ComposeState) => ComposeState)) => void;
  replace: (next: ComposeState) => void;
  preflight: PreflightStatus;
  /** `POST /preflight` for the form as it stands. */
  check: () => Promise<Preflight | null>;
  /** Whether the shown verdict still matches the form. */
  preflightCurrent: boolean;
  /** The generation in flight, or the last one. */
  live: LiveState;
  running: boolean;
  /** `POST /generate/stream` for the form as it stands. Pre-flight runs on the server first, regardless. */
  start: () => void;
  /** Close the stream. Darkroom finishes on its own; the record still lands in history. */
  stop: () => void;
  clearLive: () => void;
  /** The compose dialog. The form lives there, so it can be opened from any page. */
  composerOpen: boolean;
  openComposer: () => void;
  closeComposer: () => void;
}

const ComposeContext = createContext<Compose | null>(null);

export function ComposeProvider({ children }: { children: ReactNode }) {
  const { health, policies, models } = useDarkroom();
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const [compose, setCompose] = useState<ComposeState>(() => defaultCompose(null, null, null));
  const [ready, setReady] = useState(false);
  const [preflight, setPreflight] = useState<PreflightStatus>({ state: "idle", result: null, error: null, forRequest: null });
  const [live, dispatch] = useReducer(liveReducer, IDLE);
  const [composerOpen, setComposerOpen] = useState(false);
  const touched = useRef(false);
  const controller = useRef<AbortController | null>(null);
  // Bumped by every check and every start, so only the latest check's answer is shown: a slow one never lands after it.
  const checks = useRef(0);
  const expandable = canExpand(health);

  // Server defaults the first time the catalogue arrives; afterwards only keep the form consistent with it.
  useEffect(() => {
    if (!policies || !models) return;
    setCompose((current) => {
      const base = touched.current ? current : defaultCompose(health, policies, models);
      return normaliseCompose(base, policies, models);
    });
    setReady(true);
  }, [health, policies, models]);

  const update = useCallback<Compose["update"]>((patch) => {
    touched.current = true;
    setCompose((current) => (typeof patch === "function" ? patch(current) : { ...current, ...patch }));
  }, []);

  // A record can name a model or a policy this server no longer offers.
  const replace = useCallback(
    (next: ComposeState) => {
      touched.current = true;
      setCompose(normaliseCompose(next, policies, models));
    },
    [policies, models],
  );

  const check = useCallback(async () => {
    // Darkroom's pre-flight judges the text alone, so the input image does not travel with it.
    const request = withoutPixels(toRequest(compose, expandable, models));
    const key = preflightKey(request);
    const mine = ++checks.current;
    setPreflight({ state: "checking", result: null, error: null, forRequest: key });
    try {
      const result = await runPreflight(request);
      if (checks.current === mine) setPreflight({ state: "done", result, error: null, forRequest: key });
      return result;
    } catch (caught) {
      if (checks.current === mine) setPreflight({ state: "error", result: null, error: caught instanceof ApiError || caught instanceof Error ? caught.message : String(caught), forRequest: key });
      return null;
    }
  }, [compose, expandable, models]);

  const running = isRunning(live);

  const start = useCallback(() => {
    if (controller.current) return;
    const request = toRequest(compose, expandable, models);
    const abort = new AbortController();
    controller.current = abort;
    // The live view keeps the request without the input's pixels; only the stream carries them.
    const input = compose.initImage && request.init_image ? { width: compose.initImage.width, height: compose.initImage.height, denoise: request.init_image.denoise, maskFraction: compose.mask?.fraction ?? null } : null;
    dispatch({ type: "start", request: withoutPixels(request), input });
    // A check run after Generate (the composer can be reopened) owns the verdict from then on.
    const mine = ++checks.current;
    setPreflight({ state: "idle", result: null, error: null, forRequest: null });
    setComposerOpen(false);
    pathnameRef.current = "/";
    router.push("/");
    generate(
      request,
      {
        onPreflight: (result) => {
          dispatch({ type: "preflight", preflight: result });
          if (checks.current === mine) setPreflight({ state: "done", result, error: null, forRequest: preflightKey(request) });
        },
        onQueued: () => dispatch({ type: "queued" }),
        onProgress: (progress) => dispatch({ type: "progress", progress }),
        onInputScan: (scan) => dispatch({ type: "input_scan", scan }),
        onScan: (scan) => dispatch({ type: "scan", scan }),
      },
      abort.signal,
    )
      .then((record) => {
        dispatch({ type: "complete", record });
        if (pathnameRef.current === "/") router.replace(`/record/${encodeURIComponent(record.id)}`);
      })
      .catch((caught: unknown) => {
        if (abort.signal.aborted) dispatch({ type: "error", error: staticDemo() ? "Stopped the replay. The recorded record is in the history." : "Stopped. Darkroom finishes the generation on its own; its record will appear in the history." });
        else dispatch({ type: "error", error: caught instanceof Error ? caught.message : String(caught) });
      })
      .finally(() => {
        controller.current = null;
      });
  }, [compose, expandable, models, router]);

  const stop = useCallback(() => controller.current?.abort(), []);
  const clearLive = useCallback(() => {
    if (!controller.current) dispatch({ type: "reset" });
  }, []);

  const openComposer = useCallback(() => setComposerOpen(true), []);
  const closeComposer = useCallback(() => setComposerOpen(false), []);

  const preflightCurrent = preflight.forRequest === preflightKey(toRequest(compose, expandable, models));

  const value = useMemo<Compose>(
    () => ({ compose, ready, update, replace, preflight, check, preflightCurrent, live, running, start, stop, clearLive, composerOpen, openComposer, closeComposer }),
    [compose, ready, update, replace, preflight, check, preflightCurrent, live, running, start, stop, clearLive, composerOpen, openComposer, closeComposer],
  );
  return <ComposeContext.Provider value={value}>{children}</ComposeContext.Provider>;
}

export function useCompose(): Compose {
  const value = useContext(ComposeContext);
  if (!value) throw new Error("useCompose needs a ComposeProvider");
  return value;
}
