"use client";
import Link from "next/link";
export default function ErrorPage({
  retry,
  reset,
}: {
  retry?: () => void;
  reset?: () => void;
}) {
  return (
    <main className="workspace-panel p-8">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-3 text-sm">
        Try again or return to the workspace. A local recovery draft may be
        available if you enabled autosave.
      </p>
      <div className="flex flex-wrap gap-3 mt-5">
        <button
          className="button-primary"
          onClick={() => {
            const recover = retry || reset;
            if (recover) recover();
            else location.reload();
          }}
        >
          Try again
        </button>
        <Link className="button-secondary" href="/">
          All tools
        </Link>
      </div>
    </main>
  );
}
