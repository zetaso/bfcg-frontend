import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

let loading: Promise<TurnstileApi> | null = null;

/** Adds Cloudflare's script once, however many times the widget is shown. */
function loadTurnstile() {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve((window as unknown as { turnstile: TurnstileApi }).turnstile);
    script.onerror = () => {
      loading = null; // allow another try
      reject(new Error("Turnstile no cargó"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Inside a <form>, it adds a hidden "cf-turnstile-response" input with the token. */
export default function Turnstile({ siteKey }: { siteKey: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let id: string | undefined;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !box.current) return;
        // interaction-only: stays invisible unless Cloudflare wants a click
        id = api.render(box.current, { sitekey: siteKey, theme: "dark", appearance: "interaction-only" });
      })
      .catch(console.error);
    return () => {
      cancelled = true;
      if (id) loadTurnstile().then((api) => api.remove(id!));
    };
  }, [siteKey]);

  return <div ref={box} />;
}