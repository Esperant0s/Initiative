"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { card, primaryButton, secondaryButton } from "@/lib/ui";

const DISMISSED_KEY = "install-dismissed";

/** Chrome's install event; not in the DOM types yet. */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

type Platform = "server" | "installed" | "ios" | "other";

function detect(): Platform {
  const standalone =
    matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "installed";
  // iPads report themselves as Macs, so also check for a touch screen.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "other";
}

const noSubscribe = () => () => {};

/**
 * Offers to put Initiative on the home screen. Android and desktop Chrome get
 * an Install button; iPhones get the Share-menu steps, since Safari has no
 * install button a page can press. Hidden once installed or dismissed.
 */
export function InstallApp() {
  const platform = useSyncExternalStore<Platform>(noSubscribe, detect, () => "server");
  const dismissedStored = useSyncExternalStore(
    noSubscribe,
    () => localStorage.getItem(DISMISSED_KEY) === "1",
    () => true,
  );
  const [dismissed, setDismissed] = useState(false);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // Show our own button instead of the browser's mini bar.
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (dismissed || dismissedStored || installed || platform === "server" || platform === "installed") return null;
  if (platform === "other" && !prompt) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, "1");
    setDismissed(true);
  };

  return (
    <section className={`${card} mb-6`} aria-labelledby="install-heading">
      <h2 id="install-heading" className="mb-1 text-lg font-medium">Put Initiative on your home screen</h2>
      {prompt ? (
        <p className="mb-4 text-sm text-stone-600">It opens like an app, full screen, with its own icon.</p>
      ) : (
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>
            Tap the <strong>Share</strong> button{" "}
            <span aria-hidden="true" className="inline-block rounded border border-stone-300 px-1 text-xs">⬆</span> in Safari&apos;s toolbar.
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
        </ol>
      )}
      <div className="flex gap-2">
        {prompt && (
          <button
            type="button"
            className={primaryButton}
            onClick={async () => {
              await prompt.prompt();
              const { outcome } = await prompt.userChoice;
              setPrompt(null); // The event can only be used once.
              if (outcome === "accepted") setInstalled(true);
            }}
          >
            Install app
          </button>
        )}
        <button type="button" className={secondaryButton} onClick={dismiss}>
          {prompt ? "Not now" : "Got it"}
        </button>
      </div>
    </section>
  );
}
