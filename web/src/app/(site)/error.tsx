"use client";

// Shown when a page fails to draw, inside the usual menus, instead of a blank screen.
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="s-card" role="alert">
      <b>This page hit a problem.</b>
      <p className="mt-1 text-sm opacity-80">{error.message || "Something went wrong while drawing it."} Nothing you saved is affected.</p>
      <button className="s-btn mt-3" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
