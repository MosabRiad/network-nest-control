import { useState } from "react";
import { CircleAlert, CircleCheck, Eraser, LoaderCircle, ShieldAlert } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CLEAN_INFO, CLEAN_TASKS, MIN_CLEAN_DAYS, type CleanTask } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { EmptyState, NumberInput } from "./ui";

type Outcome = { task: CleanTask; ok: boolean; deleted: number; error: string };
type Phase = "idle" | "confirm" | "running" | "done";

/** The administration's table cleaner: pick tasks, confirm, watch the progress, read the result. */
export function CleanerPage() {
  const { session, settings, cleanTables } = useDemo();
  const [picked, setPicked] = useState<CleanTask[]>([]);
  const [days, setDays] = useState<Record<"sessions" | "log", number>>({
    sessions: Math.max(MIN_CLEAN_DAYS, settings.sessionLogDays),
    log: 90,
  });
  const [phase, setPhase] = useState<Phase>("idle");
  const [results, setResults] = useState<Outcome[]>([]);
  const [current, setCurrent] = useState<CleanTask | null>(null);
  const admin = session.user?.role === "admin" || (!session.live && session.label === null);
  const chosen = CLEAN_TASKS.filter((task) => picked.includes(task));
  const daysOf = (task: CleanTask) => (task === "leftovers" ? MIN_CLEAN_DAYS : days[task]);
  const valid = chosen.every((task) => daysOf(task) >= MIN_CLEAN_DAYS);
  const run = async () => {
    setPhase("running");
    setResults([]);
    const done: Outcome[] = [];
    for (const task of chosen) {
      setCurrent(task);
      const result = await cleanTables(task, daysOf(task));
      done.push(
        result.ok
          ? { task, ok: true, deleted: result.deleted, error: "" }
          : { task, ok: false, deleted: 0, error: result.error },
      );
      setResults([...done]);
    }
    setCurrent(null);
    setPhase("done");
  };
  if (!admin) {
    return (
      <DashboardShell title="منظف الجداول">
        <section className="panel">
          <EmptyState icon={ShieldAlert} title="منظف الجداول لإدارة المنصة فقط" />
        </section>
      </DashboardShell>
    );
  }
  const percent = chosen.length ? Math.round((results.length / chosen.length) * 100) : 0;
  const total = results.reduce((sum, r) => sum + r.deleted, 0);
  return (
    <DashboardShell title="منظف الجداول">
      <PageHeading
        title="منظف الجداول"
        description="يحذف ما لم يعد له لزوم من قاعدتي البيانات. اختر ما تريد تنظيفه؛ لا يبدأ شيء قبل تأكيدك."
      />
      <section className="panel cleaner-panel">
        <ul className="cleaner-list">
          {CLEAN_TASKS.map((task) => {
            const on = picked.includes(task);
            return (
              <li key={task} className={on ? "is-on" : ""}>
                <Checkbox
                  id={`clean-${task}`}
                  checked={on}
                  onCheckedChange={(next) =>
                    setPicked(next === true ? [...picked, task] : picked.filter((t) => t !== task))
                  }
                />
                <label htmlFor={`clean-${task}`}>
                  <strong>{CLEAN_INFO[task].title}</strong>
                  <small>{CLEAN_INFO[task].text}</small>
                </label>
                {task !== "leftovers" && (
                  <label className="cleaner-days">
                    الأقدم من (يوم)
                    <NumberInput
                      min={MIN_CLEAN_DAYS}
                      max={3650}
                      dir="ltr"
                      aria-label={`${CLEAN_INFO[task].title} — الأقدم من (يوم)`}
                      value={days[task]}
                      onChange={(value) => setDays({ ...days, [task]: value })}
                    />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        <div className="info-box">
          <ShieldAlert size={18} /> الحذف نهائي. جلسات الحسابات التي لها وقت اتصال محدود أو لم يُسجَّل
          أول دخول لها لا تُحذف، حتى لا يعود وقتها أو تبدأ صلاحيتها من جديد.
        </div>
        <div className="button-row cleaner-actions">
          <button
            type="button"
            className="primary-button"
            disabled={chosen.length === 0 || !valid}
            onClick={() => setPhase("confirm")}
          >
            <Eraser size={17} />
            بدء التنظيف
          </button>
          {!valid && <small className="text-danger">أقل مدة {MIN_CLEAN_DAYS} أيام.</small>}
        </div>
      </section>
      <Dialog
        open={phase !== "idle"}
        onOpenChange={(open) => !open && phase !== "running" && setPhase("idle")}
      >
        <DialogContent
          dir="rtl"
          closeDisabled={phase === "running"}
          onEscapeKeyDown={(e) => phase === "running" && e.preventDefault()}
        >
          {phase === "confirm" && (
            <>
              <DialogTitle>تأكيد تنظيف الجداول</DialogTitle>
              <DialogDescription>سيُحذف نهائياً ما يلي، ولا يمكن التراجع:</DialogDescription>
              <ul className="cleaner-summary">
                {chosen.map((task) => (
                  <li key={task}>
                    <strong>{CLEAN_INFO[task].title}</strong>
                    {task !== "leftovers" && (
                      <span>
                        الأقدم من <b dir="ltr">{daysOf(task)}</b> يوم
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <div className="button-row form-actions">
                <button className="danger-button primary-button" onClick={() => void run()}>
                  تأكيد وبدء التنظيف
                </button>
                <button className="secondary-button" onClick={() => setPhase("idle")}>
                  إلغاء
                </button>
              </div>
            </>
          )}
          {phase === "running" && (
            <>
              <DialogTitle>جارٍ التنظيف…</DialogTitle>
              <DialogDescription>
                {current ? CLEAN_INFO[current].title : "جارٍ التجهيز"} — لا تغلق الصفحة.
              </DialogDescription>
              <div
                className="progress-bar"
                role="progressbar"
                aria-label="تقدّم التنظيف"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <i style={{ width: `${percent}%` }} />
              </div>
              <p className="progress-note">
                <LoaderCircle className="action-spinner" size={16} />
                <span>
                  المهمة <b dir="ltr">{Math.min(results.length + 1, chosen.length)}</b> من{" "}
                  <b dir="ltr">{chosen.length}</b>
                </span>
              </p>
            </>
          )}
          {phase === "done" && (
            <>
              <DialogTitle>نتيجة التنظيف</DialogTitle>
              <DialogDescription>
                حُذف <b dir="ltr">{total.toLocaleString("en-US")}</b> سجل في المجموع.
              </DialogDescription>
              <ul className="cleaner-summary" data-testid="clean-result">
                {results.map((r) => (
                  <li key={r.task} className={r.ok ? "is-ok" : "is-bad"}>
                    {r.ok ? <CircleCheck size={18} /> : <CircleAlert size={18} />}
                    <strong>{CLEAN_INFO[r.task].title}</strong>
                    <span>
                      {r.ok ? (
                        r.deleted > 0 ? (
                          <>
                            حُذف <b dir="ltr">{r.deleted.toLocaleString("en-US")}</b> سجل
                          </>
                        ) : (
                          "لا يوجد ما يُحذف"
                        )
                      ) : (
                        r.error
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="button-row form-actions">
                <button
                  className="primary-button"
                  onClick={() => {
                    setPhase("idle");
                    setPicked([]);
                  }}
                >
                  تم
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
