"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __videTasksInitialized?: boolean;
    __initVideTasks?: () => void;
    __VIDE_STATIC_MODE__?: boolean;
    __VIDE_BASE_PATH__?: string;
    TaskFlowAI?: unknown;
  }
}

const rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const BASE_PATH = rawBasePath && !rawBasePath.startsWith("/") ? `/${rawBasePath}` : rawBasePath;
const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-legacy-src="${src}"]`,
    );
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error(`Failed to load ${src}`)),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.dataset.legacySrc = src;
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "true";
        resolve();
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => reject(new Error(`Failed to load ${src}`)),
      { once: true },
    );
    document.body.appendChild(script);
  });
}

export default function LegacyScripts() {
  useEffect(() => {
    let cancelled = false;

    window.__VIDE_BASE_PATH__ = BASE_PATH;
    window.__VIDE_STATIC_MODE__ = IS_STATIC_EXPORT;

    async function boot() {
      try {
        await loadScriptOnce(`${BASE_PATH}/ai.js`);
        if (cancelled) return;
        await loadScriptOnce(`${BASE_PATH}/script.js`);
        if (cancelled) return;
        if (typeof window.__initVideTasks === "function" && !window.__videTasksInitialized) {
          window.__initVideTasks();
        }
      } catch (err) {
        console.error("[VideTasks] Failed to initialize client scripts:", err);
      }
    }

    boot();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
