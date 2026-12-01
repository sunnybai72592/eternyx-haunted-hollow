import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthStore } from "@/store/authStore";
import { Button } from "@/components/ui/button";

export default function PrivateVideoDownload({ jobId, ownerId }: { jobId: string; ownerId: string }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  const objectUrl = useRef("");

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);

  async function load() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.storage.from("ai-generation-outputs")
        .download(`${ownerId}/${jobId}/output.mp4`);
      if (error || !data || data.type !== "video/mp4" || data.size < 12 || data.size > 200 * 1024 * 1024 ||
          await data.slice(4, 8).text() !== "ftyp") throw new Error();
      if (!active.current || useAuthStore.getState().user?.id !== ownerId) return;
      objectUrl.current = URL.createObjectURL(data);
      setUrl(objectUrl.current);
    } catch {
      if (active.current) setError("The private MP4 could not be retrieved. You can try again.");
    } finally {
      if (active.current) setBusy(false);
    }
  }

  return <section aria-label="Completed video" className="space-y-3">
    {url ? <>
      <video src={url} controls playsInline preload="metadata" aria-label="Rendered video" className="w-full rounded-lg" />
      <Button asChild variant="outline"><a href={url} download={`eternyx-${jobId}.mp4`}>Download MP4</a></Button>
    </> : <Button type="button" variant="outline" onClick={load} disabled={busy}>
      {busy ? "Loading MP4…" : "Load private MP4"}
    </Button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
