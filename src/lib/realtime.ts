import { useEffect, useRef } from 'react';

export interface RealtimeEvent {
  type: 'hello' | 'message' | 'announcement' | 'notification' | 'report' | 'cctv' | 'attendance';
  threadId?: string;
  [key: string]: unknown;
}

/**
 * One Server-Sent-Events stream per signed-in tab. The handler is kept in a ref
 * so parent re-renders never tear down and reconnect the stream.
 */
export function useRealtime(handler: (event: RealtimeEvent) => void, enabled = true) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('EventSource' in window)) return;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      source = new EventSource('/api/events');
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as RealtimeEvent;
          handlerRef.current(payload);
        } catch {
          /* ignore malformed frames */
        }
      };
      source.onerror = () => {
        source?.close();
        source = null;
        if (!closed) retry = setTimeout(connect, 4000);
      };
    };

    connect();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      source?.close();
    };
  }, [enabled]);
}
