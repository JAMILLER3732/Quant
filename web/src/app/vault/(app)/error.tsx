"use client";

// Shown when a page fails to draw, inside the usual menus, instead of a blank screen.
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="rounded-v border border-v-err/50 bg-v-err/10 p-4" role="alert">
      <b>This page hit a problem.</b>
      <p className="mt-1 text-sm opacity-80">{error.message || "Something went wrong while drawing it."} Nothing you saved is affected.</p>
      <button className="v-btn v-tap mt-3 rounded-v border border-v-border bg-v-bg3 px-3 py-1" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
