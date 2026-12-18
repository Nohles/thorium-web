import { useState, useEffect } from "react";
import { proxyUrl } from "@/helpers/proxyUrl";

export const useCoverBlobUrl = (coverUrl: string | undefined) => {
  const [result, setResult] = useState<{ url: string; blob?: string }>();

  useEffect(() => {
    setResult(undefined);
    if (!coverUrl) return;
    // Aborting a cover fetch on unmount can break a subsequent request for
    // the same URL in Chromium. Discard late results without creating blobs.
    let cancelled = false;
    let blobUrl: string | undefined;
    void fetch(proxyUrl(coverUrl) ?? coverUrl)
      .then(response => {
        if (!response.ok) throw new Error("Cover request failed: " + response.status);
        return response.blob();
      })
      .then(blob => {
        if (cancelled) return;
        blobUrl = URL.createObjectURL(blob);
        setResult({ url: coverUrl, blob: blobUrl });
      })
      .catch(() => {
        if (!cancelled) setResult({ url: coverUrl });
      });
    return () => {
      cancelled = true;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [coverUrl]);

  const current = result?.url === coverUrl ? result : undefined;
  return { coverBlobUrl: current?.blob, coverReady: !coverUrl || !!current };
};
