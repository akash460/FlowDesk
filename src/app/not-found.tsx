import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb] p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
          404 — Not found
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">
          Page unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          The page or link you requested does not exist or is no longer active.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Return to FlowDesk
        </Link>
      </div>
    </div>
  );
}
