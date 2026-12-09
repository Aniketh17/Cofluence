import { useCallback, useEffect, useRef, useState } from "react";
import { PROTOCOL_VERSION, type ClientCommand, type ServerMessage } from "../../shared/protocol.ts";
import type { RoomView } from "../../shared/view.ts";
import type { MatchResults } from "../../domain/types.ts";
import { syncClock } from "./clock.ts";
import type { StoredSession } from "./session.ts";

export type ConnStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface QuickMsg {
  id: number;
  from: string;
  to: string | null;
  msg: number;
  at: number;
}

export interface RoomConnection {
  status: ConnStatus;
  view: RoomView | null;
  results: MatchResults | null;
  closedReason: string | null;
  seatGone: boolean;
  quick: QuickMsg[];
  lastError: { id: number; message: string } | null;
  send: (cmd: ClientCommand) => void;
}

let seqBase = Date.now() * 1000;
const nextSeq = () => ++seqBase;

/**
 * Owns the WebSocket for one seat: authenticates with the private token (sent as the first
 * message, never in the URL), keeps a heartbeat that the Durable Object answers without waking
 * (auto-response), and reconnects with backoff inside the two-minute grace window.
 */
export function useRoom(session: StoredSession | null): RoomConnection {
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [view, setView] = useState<RoomView | null>(null);
  const [results, setResults] = useState<MatchResults | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [seatGone, setSeatGone] = useState(false);
  const [quick, setQuick] = useState<QuickMsg[]>([]);
  const [lastError, setLastError] = useState<RoomConnection["lastError"]>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const queue = useRef<string[]>([]);

  useEffect(() => {
    if (!session) return;
    let disposed = false;
    let attempt = 0;
    let heartbeat = 0;
    let retryTimer = 0;
    let finished = false;

    const connect = () => {
      if (disposed) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${location.host}/api/rooms/${session.code}/ws`);
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        ws.send(JSON.stringify({ v: PROTOCOL_VERSION, seq: nextSeq(), t: "auth", token: session.token }));
        for (const q of queue.current.splice(0)) ws.send(q);
        setStatus("open");
        window.clearInterval(heartbeat);
        heartbeat = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), 20_000);
      };
      ws.onmessage = (ev) => {
        if (ev.data === "pong") return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMessage;
        } catch {
          return;
        }
        switch (msg.t) {
          case "state":
            syncClock(msg.view.serverNow);
            setView(msg.view);
            if (msg.view.stage === "match") setResults(null);
            break;
          case "results":
            setResults(msg.results);
            break;
          case "quick":
            setQuick((q) => [
              ...q.slice(-30),
              { id: msg.at + Math.random(), from: msg.from, to: msg.to, msg: msg.msg, at: msg.at },
            ]);
            break;
          case "error":
            if (msg.code === "SEAT_GONE") {
              finished = true;
              setSeatGone(true);
            }
            setLastError({ id: Date.now() + Math.random(), message: msg.message });
            break;
          case "closed":
            finished = true;
            setClosedReason(msg.reason);
            setStatus("closed");
            break;
        }
      };
      ws.onclose = (ev) => {
        window.clearInterval(heartbeat);
        if (disposed || finished) {
          setStatus("closed");
          return;
        }
        if (ev.code === 4000) {
          finished = true;
          setClosedReason("This seat was opened in another tab.");
          setStatus("closed");
          return;
        }
        setStatus("reconnecting");
        attempt++;
        const delay = Math.min(8000, 400 * 2 ** Math.min(attempt, 5)) + Math.random() * 300;
        retryTimer = window.setTimeout(connect, delay);
      };
    };
    connect();

    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        wsRef.current?.readyState === WebSocket.CLOSED &&
        !finished
      ) {
        window.clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(heartbeat);
      window.clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
      wsRef.current?.close(1000, "unmount");
    };
  }, [session]);

  const send = useCallback((cmd: ClientCommand) => {
    const data = JSON.stringify({ v: PROTOCOL_VERSION, seq: nextSeq(), ...cmd });
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(data);
    else queue.current.push(data);
  }, []);

  return { status, view, results, closedReason, seatGone, quick, lastError, send };
}
