"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, History, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/states";
import { formatEventLabel, formatIstDateTime, readApiError } from "@/lib/format";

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
      if (!res.ok) throw new Error(await readApiError(res, "Could not load activity."));
      const data = (await res.json()) as {
        items: ActivityEntry[];
        pagination: { total: number };
      };
      setItems(data.items);
      setTotal(data.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load activity.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
            Activity
          </h1>
          <p className="mt-1 text-[14px] text-slate-500">
            A permanent log of every call, urgency change, delay, and override.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-blue-600" />
            <CardTitle>{total} recorded actions</CardTitle>
          </div>
          <div className="flex items-center gap-2 text-[13px]">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="tabular-nums px-1 text-slate-600">Page {page}</span>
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
            <LoadingState label="Loading activity history..." />
          ) : error ? (
            <div className="p-6">
              <ErrorBanner message={error} onRetry={() => void load()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No activity yet"
                description="Patient calls, delays, and updates will show up here."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((ev) => {
                const isExpanded = expandedId === ev.id;
                const hasMeta = ev.metadata && Object.keys(ev.metadata).length > 0;
                return (
                  <li key={ev.id} className="px-6 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-semibold text-slate-900">
                            {formatEventLabel(ev.eventType)}
                          </span>
                          <Badge tone={ev.actorRole === "SYSTEM" ? "neutral" : "indigo"}>
                            {ev.actorName.split(" (")[0]}
                          </Badge>
                        </div>
                        {ev.reason ? (
                          <p className="mt-1 text-[13px] text-slate-600">{ev.reason}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3 text-right">
                        <div className="tabular-nums text-xs text-slate-500">
                          <p>Clinic time: {formatIstDateTime(ev.occurredAt)}</p>
                          <p>Saved at: {formatIstDateTime(ev.recordedAt)}</p>
                        </div>
                        {hasMeta ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={isExpanded ? "Hide event details" : "Show event details"}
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
                      <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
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
