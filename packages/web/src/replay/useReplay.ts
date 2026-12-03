import { useEffect, useRef, useState } from "react";
import { replayApi } from "../api/replayApi";
import type { ReplayEventsResponse, ReplayMetadata, ReplayStateResponse } from "./types";
import { ReplayStateCache } from "./navigation";

export function useReplayMetadata(id: string, attempt: number) {
  const [result, setResult] = useState<{ key: string; data?: ReplayMetadata; error?: unknown }>();
  const key = `${id}:${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    replayApi.getMetadata(id, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, error });
      },
    );
    return () => controller.abort();
  }, [id, key]);
  return result?.key === key ? result : undefined;
}

/**
 * The public events of every revision, read once. A failure leaves the replay without rolls and
 * effects but still navigable, so it is reported rather than thrown.
 */
export function useReplayEvents(id: string) {
  const [result, setResult] = useState<{ id: string; data?: ReplayEventsResponse; failed?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    replayApi.getEvents(id, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ id, data });
      },
      () => {
        if (!controller.signal.aborted) setResult({ id, failed: true });
      },
    );
    return () => controller.abort();
  }, [id]);
  return result?.id === id ? result : undefined;
}

/**
 * Mounted per match/session. Only five recent HTTP results, no reconstruction. While playing,
 * the one next revision is read ahead so playback does not wait on the network.
 */
export function useReplayState(id: string, revision: number | null, next: number | null = null) {
  const cache = useRef(new ReplayStateCache());
  const [response, setResponse] = useState<ReplayStateResponse>();
  const [failure, setFailure] = useState<{ revision: number; error: unknown }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (revision === null) return;
    const controller = new AbortController();
    setFailure(undefined);
    const cached = cache.current.get(revision);
    if (cached) {
      setResponse(cached);
      return;
    }
    replayApi.getState(id, revision, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        cache.current.set(data);
        setResponse(data);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setFailure({ revision, error });
      },
    );
    return () => controller.abort();
  }, [id, revision, attempt]);
  const reading = useRef(new Set<number>());
  useEffect(() => {
    if (next === null || reading.current.has(next) || cache.current.get(next)) return;
    // Not aborted when playback moves on: the read-ahead becomes the current position.
    reading.current.add(next);
    const target = next;
    replayApi.getState(id, target).then(
      (data) => cache.current.set(data),
      () => undefined,
    ).finally(() => reading.current.delete(target));
  }, [id, next]);
  const error = failure?.revision === revision ? failure.error : undefined;
  return {
    response,
    error,
    loading: revision !== null && response?.revision !== revision && !error,
    retry: () => setAttempt((value) => value + 1),
  };
}
