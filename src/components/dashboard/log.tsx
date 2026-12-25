import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { getLog, getNetworkLog } from "@/lib/platform.functions";
import { ACTIVITY_KEEP, actionLabel, momentLabel } from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { Pager, usePaged } from "./table-tools";
import { EmptyState } from "./ui";

export const logQuery = queryOptions({
  queryKey: ["operations-log"],
  queryFn: () => getLog(),
  staleTime: 0,
});
export function LogPage() {
  const { data } = useSuspenseQuery(logQuery);
  const { session, logEntries, loadLog, settings } = useDemo();
  const queryClient = useQueryClient();
  const route = getRouteApi("/log");
  const { q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entries = session.live ? (data.ok ? data.entries : []) : logEntries;
  const rows = entries.filter((e) =>
    `${e.actor} ${e.target} ${actionLabel(e.action)}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <DashboardShell title="سجل العمليات">
      <PageHeading
        title="سجل العمليات"
        description="آخر العمليات: من نفّذها، ومتى، وعلى أي حساب أو سيرفر."
      >
        <button
          className="secondary-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const result = await loadLog();
              queryClient.setQueryData(logQuery.queryKey, result);
              if (!result.ok) setError(result.error);
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={16} /> تحديث السجل
        </button>
      </PageHeading>
      {(error || (session.live && !data.ok)) && (
        <p className="save-error" role="alert">
          {error || (!data.ok ? data.error : "")}
        </p>
      )}
      <section className="panel">
        <div className="table-toolbar">
          <SearchField
            placeholder="بحث بالمنفّذ أو العملية أو الحساب"
            value={q}
            onChange={(value) => void navigate({ search: { q: value || undefined } })}
          />
        </div>
        {rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>المنفّذ</th>
                  <th>العملية</th>
                  <th>الحساب / السيرفر</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td dir="ltr">{momentLabel(e.at, settings.timezone)}</td>
                    <td dir="ltr">{e.actor}</td>
                    <td>{actionLabel(e.action)}</td>
                    <td>{e.target || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={History}
            title="لا توجد عمليات مطابقة"
            text="تظهر هنا عمليات الإدارة والاستيراد والاستعادة وتسجيل الدخول."
          />
        )}
      </section>
    </DashboardShell>
  );
}

export const activityQuery = queryOptions({
  queryKey: ["network-activity"],
  queryFn: () => getNetworkLog(),
  staleTime: 0,
});

/** A network's own activity: what was done to its accounts, cards and settings, and by whom. */
export function ActivityPage() {
  const { data } = useSuspenseQuery(activityQuery);
  const { session, logEntries, settings } = useDemo();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const entries = session.live ? (data.ok ? data.entries : []) : logEntries;
  const word = q.trim().toLowerCase();
  const rows = entries.filter((e) =>
    `${e.actor} ${e.target} ${actionLabel(e.action)}`.toLowerCase().includes(word),
  );
  const paged = usePaged(rows, word);
  return (
    <DashboardShell title="سجل النشاط">
      <PageHeading
        title="سجل النشاط"
        description={`آخر ${ACTIVITY_KEEP} عملية على شبكتك فقط؛ الأقدم منها يُحذف تلقائياً.`}
      >
        <button
          className="secondary-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await queryClient.invalidateQueries({ queryKey: activityQuery.queryKey });
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={16} /> تحديث السجل
        </button>
      </PageHeading>
      {session.live && !data.ok && (
        <p className="save-error" role="alert">
          {data.error}
        </p>
      )}
      <section className="panel">
        <div className="table-toolbar">
          <SearchField placeholder="بحث بالعملية أو الحساب أو المنفّذ" value={q} onChange={setQ} />
        </div>
        {rows.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>الوقت</th>
                    <th>العملية</th>
                    <th>التفاصيل</th>
                    <th>المنفّذ</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.rows.map((e) => (
                    <tr key={e.id}>
                      <td dir="ltr">{momentLabel(e.at, settings.timezone)}</td>
                      <td>{actionLabel(e.action)}</td>
                      <td dir="auto">{e.target || "—"}</td>
                      <td dir="auto">{e.actor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={paged.page} pages={paged.pages} total={paged.total} onPage={paged.setPage} />
          </>
        ) : (
          <EmptyState
            icon={History}
            title="لا يوجد نشاط مطابق"
            text="كل إضافة أو تعديل أو حذف أو فصل في شبكتك يُسجَّل هنا."
          />
        )}
      </section>
    </DashboardShell>
  );
}
