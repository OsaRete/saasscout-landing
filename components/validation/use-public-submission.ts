"use client";
import { useEffect, useRef, useState } from "react";
import { PublicSubmission } from "@/lib/validation/public-submission";
import { createParticipantReceipt, type ParticipantReceiptMethod } from "@/lib/validation/participant-receipt";
export function usePublicSubmission(method: ParticipantReceiptMethod, token?: string) {
  const request = useRef(new PublicSubmission());
  const pendingReceipt = useRef("");
  const [receipt, setReceipt] = useState("");
  const [state, setState] = useState({
    busy: false,
    held: false,
    done: false,
    stopped: false,
    waiting: false,
    retryAt: 0,
  });
  const [error, setError] = useState("");
  useEffect(() => {
    if (!state.waiting) return;
    const timer = setTimeout(
      () => setState((previous) => ({ ...previous, waiting: false })),
      Math.max(0, state.retryAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [state.waiting, state.retryAt]);
  async function submit(url: string, payload: (requestId: string) => object) {
    if (!token) return;
    const current = request.current;
    if (current.busy || current.done) return;
    const update = () =>
      setState({
        busy: current.busy,
        held: current.body !== null,
        done: current.done,
        stopped: current.stopped,
        waiting: current.retryAt > Date.now(),
        retryAt: current.retryAt,
      });
    const result = current.send(url, async () => {
      const next = await createParticipantReceipt(method, token);
      pendingReceipt.current = next.code;
      return payload(next.requestId);
    });
    update();
    setError(await result);
    if (current.done) {
      setReceipt(pendingReceipt.current);
      pendingReceipt.current = "";
    } else if (current.body === null) {
      pendingReceipt.current = "";
    }
    update();
  }
  return { submit, ...state, error, receipt };
}
