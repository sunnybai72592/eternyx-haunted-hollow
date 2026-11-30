import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isBrowserStreamFixture, validBrowserRequestId, browserStreamPrompt, requestBrowserStream } from '@/lib/ai/chat-browser-stream.mjs';
import { receiptStorage, readPendingReceipt, savePendingReceipt, clearPendingReceipt } from '@/lib/ai/chat-recovery.mjs';

type Receipt = { requestId: string; sessionId: string | null };
type Props = {
  userId: string;
  busy: boolean;
  hasPendingReceipt: boolean;
  onBusy: (busy: boolean) => void;
  onReceipt: (receipt: Receipt | null) => void;
  onSaved: () => void;
};

export default function StagingChatStreamPilot({ userId, busy, hasPendingReceipt, onBusy, onReceipt, onSaved }: Props) {
  const [eligible, setEligible] = useState(false);
  const [requestId, setRequestId] = useState('');
  const [phase, setPhase] = useState<'idle' | 'checking' | 'streaming' | 'saved' | 'uncertain' | 'blocked'>('idle');
  const [provisional, setProvisional] = useState('');
  const [saved, setSaved] = useState<{ sessionId: string; response: string } | null>(null);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const attempted = useRef(false);
  const activeAbort = useRef<AbortController | null>(null);

  const current = () => mounted.current && useAuthStore.getState().user?.id === userId;
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!cancelled && current()) setEligible(!error && isBrowserStreamFixture(data.user, userId));
    }).catch(() => {});
    return () => {
      cancelled = true;
      mounted.current = false;
      activeAbort.current?.abort();
    };
  }, [userId]);

  const start = async () => {
    if (!eligible || busy || hasPendingReceipt || inFlight.current || attempted.current ||
        readPendingReceipt(receiptStorage(), userId) || !validBrowserRequestId(requestId) || !current()) return;
    if (!window.confirm('Run only the separately approved synthetic streaming request? This may consume one credit and send the fixed marker to Groq. Do not repeat an uncertain request.')) return;
    inFlight.current = true;
    onBusy(true);
    setPhase('checking');
    setProvisional('');
    setSaved(null);
    const controller = new AbortController();
    activeAbort.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 45000);
    let submitted = false;
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || session?.user.id !== userId || !current() || controller.signal.aborted) throw Error('Session unavailable');
      const { data: identity, error: identityError } = await supabase.auth.getUser(session.access_token);
      if (identityError || !isBrowserStreamFixture(identity.user, userId) || !current() || controller.signal.aborted) throw Error('Identity unavailable');
      const receipt = { requestId, sessionId: null };
      if (readPendingReceipt(receiptStorage(), userId) || !savePendingReceipt(receiptStorage(), userId, receipt)) throw Error('Receipt unavailable');
      onReceipt(receipt);
      attempted.current = true;
      submitted = true;
      setPhase('streaming');
      const result = await requestBrowserStream({
        url: import.meta.env.VITE_SUPABASE_URL,
        key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        user: identity.user, uid: userId, token: session.access_token, requestId,
        signal: controller.signal, isCurrent: current,
        onDelta: (content: string) => { if (current()) setProvisional(value => value + content); },
      });
      if (!current()) return;
      if (!clearPendingReceipt(receiptStorage(), userId, requestId)) throw Error('Receipt cleanup unavailable');
      onReceipt(null);
      setProvisional('');
      setSaved({ sessionId: result.sessionId, response: result.response });
      setPhase('saved');
      onSaved();
    } catch {
      if (!current()) return;
      // Never display incomplete text as a saved message or export it.
      setProvisional('');
      setPhase(submitted ? 'uncertain' : 'blocked');
    } finally {
      window.clearTimeout(timer);
      activeAbort.current = null;
      inFlight.current = false;
      if (current()) onBusy(false);
    }
  };

  if (!eligible) return null;
  const running = phase === 'checking' || phase === 'streaming';
  return (
    <Card className="mb-6 border-border">
      <CardHeader>
        <CardTitle>Restricted streaming acceptance</CardTitle>
        <p className="text-sm text-muted-foreground">Dedicated staging account only. A fresh operator-approved request is required; ordinary chat and document uploads remain locked.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <label htmlFor="approved-stream-request" className="text-sm font-medium">Approved request ID</label>
        <Input id="approved-stream-request" value={requestId} maxLength={36} autoComplete="off"
          disabled={running || attempted.current} onChange={event => setRequestId(event.target.value.trim())} />
        {validBrowserRequestId(requestId) && <p className="text-xs break-all text-muted-foreground">{browserStreamPrompt(requestId)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || running || attempted.current || hasPendingReceipt || !validBrowserRequestId(requestId)} onClick={start}>Run approved streaming test</Button>
          {running && <Button variant="outline" onClick={() => activeAbort.current?.abort()}>Stop viewing</Button>}
        </div>
        {running && <p role="status" className="text-sm">{phase === 'checking' ? 'Verifying staging identity…' : 'Receiving AI response — not saved yet.'}</p>}
        {provisional && phase === 'streaming' && <div className="rounded border p-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Provisional answer</p>{provisional}
        </div>}
        {phase === 'uncertain' && <p role="alert" className="text-sm text-destructive">The outcome is unconfirmed. Do not retry. Review saved chats, credits and provider usage. Stopping the view does not guarantee cancellation of inference or billing.</p>}
        {phase === 'blocked' && <p role="alert" className="text-sm text-destructive">Local identity or request tracking was unavailable. No inference request was submitted by this panel.</p>}
        {phase === 'saved' && saved && <div className="rounded border p-3 space-y-2">
          <p role="status" className="font-medium text-sm">Saved response confirmed</p>
          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{saved.response}</p>
          <p className="text-xs break-all text-muted-foreground">Session: {saved.sessionId}. Review the saved chat in the refreshed list. Disarm this pilot after the test.</p>
        </div>}
      </CardContent>
    </Card>
  );
}
