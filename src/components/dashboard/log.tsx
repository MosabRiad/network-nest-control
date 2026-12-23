import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { getLog } from "@/lib/platform.functions";
import { actionLabel, momentLabel } from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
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
