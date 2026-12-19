"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, History, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/states";
import { formatIstDateTime, readApiError } from "@/lib/format";

interface ActivityEntry {
  id: string;
  eventType: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  actorName: string;
  actorRole: string;
  occurredAt: string;
  recordedAt: string;
}

export default function ActivityPage() {
  const [items, setItems] = useState<ActivityEntry[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`/api/activity?page=${page}&pageSize=25`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load activity log."));
      const data = (await res.json()) as {
        items: ActivityEntry[];
        pagination: { total: number };
      };
      setItems(data.items);
      setTotal(data.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load activity log.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Activity Log &amp; Decision Snapshots
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Append-only audit trail ordered by real wall-clock <code>recordedAt</code> (PostgreSQL trigger prevents updates).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-blue-600" />
            <CardTitle>{total} recorded events</CardTitle>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="tabular-nums text-slate-500">Page {page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={page * 25 >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <LoadingState />
          ) : error ? (
            <div className="p-5">
              <ErrorBanner message={error} onRetry={() => void load()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No audit events yet" description="Approvals, urgency assignments, delays, and resets appear here." />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((ev) => {
                const isExpanded = expandedId === ev.id;
                const hasMeta = ev.metadata && Object.keys(ev.metadata).length > 0;
                return (
                  <li key={ev.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {ev.eventType.replaceAll("_", " ")}
                          </span>
                          <Badge tone={ev.actorRole === "SYSTEM" ? "neutral" : "indigo"}>
                            {ev.actorName} ({ev.actorRole})
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {ev.reason ?? ev.entityType}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-right">
                        <div className="tabular-nums text-[11px] text-slate-500">
                          <p>Op time: {formatIstDateTime(ev.occurredAt)}</p>
                          <p>Wall audit: {formatIstDateTime(ev.recordedAt)}</p>
                        </div>
                        {hasMeta ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={isExpanded ? "Collapse event details" : "Expand event details"}
                            onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    {isExpanded && hasMeta ? (
                      <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 text-[11px] text-slate-100">
                        {JSON.stringify(ev.metadata, null, 2)}
                      </pre>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
