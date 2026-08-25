'use client';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-6 text-red-900">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        {/* The message itself is deliberately not rendered — it can carry
            internal detail that must not reach the browser (AGENTS.md §8). */}
        <p className="mt-1 text-sm">
          The page failed to render. The error has been logged.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-4 rounded bg-red-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
