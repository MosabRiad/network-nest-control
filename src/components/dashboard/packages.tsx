import { useState } from "react";
import {
  CalendarClock,
  Clock,
  Gauge,
  Pencil,
  Plus,
  Server,
  Trash2,
  Unplug,
  Wallet,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { MAX_IDLE_MINUTES, durationLabel, speedLabel, timeLabel } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo, type PackageDraft } from "./store";
import { DurationInput, EmptyState, FormSelect, NumberInput } from "./ui";

export function PackagesPage() {
  const { managers, servers, packages, subscribers, cards, session, can, savePackage, removePackage } =
    useDemo();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const [network, setNetwork] = useState("all");
  const [draft, setDraft] = useState<PackageDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const scope = own?.id ?? (network === "all" ? undefined : Number(network));
  const rows = packages.filter((p) => scope === undefined || p.managerId === scope);
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";
  const serverName = (id: number | null) =>
    id === null ? "كل السيرفرات" : (servers.find((s) => s.id === id)?.name ?? "—");
  const startNew = () => {
    const managerId = scope ?? managers[0]?.id;
    if (managerId === undefined) return;
    open({
      id: null,
      managerId,
      name: "",
      downMbps: 10,
      upMbps: 2,
      validMinutes: 43_200,
      timeMinutes: 0,
      idleMinutes: 0,
      serverId: null,
      price: 0,
    });
  };
  const open = (next: PackageDraft) => {
    setError(null);
    setDraft(next);
  };
  return (
    <DashboardShell title="باقات المشتركين">
      <PageHeading
        title="باقات المشتركين"
        description="السرعة والوقت والصلاحية والسعر لكل باقة، والسيرفر الذي تعمل عليه. أي تغيير يصل لمشتركي الباقة عند دخولهم التالي."
      >
        <button
          className="primary-button"
          disabled={managers.length === 0 || !can("packages")}
          onClick={startNew}
        >
          <Plus size={17} />
          إضافة باقة
        </button>
      </PageHeading>
      {!ownerView && (
        <div style={{ maxWidth: 320, marginBottom: 22 }}>
          <FormSelect
            label="الشبكة"
            value={network}
            onChange={setNetwork}
            options={[
              { value: "all", label: "كل الشبكات" },
              ...managers.map((m) => ({ value: String(m.id), label: m.network })),
            ]}
          />
        </div>
      )}
      {notice && (
        <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
          {notice}
        </p>
      )}
      <div className="pricing-grid">
        {rows.map((p) => (
          <section className="panel pricing-card" key={p.id}>
            <span className="icon-tile teal">
              <Gauge size={22} />
            </span>
            <h2>{p.name}</h2>
            <p>
              {!ownerView && `${networkOf(p.managerId)} · `}
              {subscribers.filter((s) => s.packageId === p.id).length} مشترك ·{" "}
              {cards.filter((s) => s.packageId === p.id).length} كرت
            </p>
            <ul className="plan-limits package-terms">
              <li>
                <span>
                  <Gauge size={14} /> السرعة (تنزيل / رفع)
                </span>
                <b dir="ltr">{speedLabel(p)}</b>
              </li>
              <li>
                <span>
                  <Clock size={14} /> الوقت
                </span>
                <b>{timeLabel(p.timeMinutes)}</b>
              </li>
              <li>
                <span>
                  <CalendarClock size={14} /> الصلاحية
                </span>
                <b>{durationLabel(p.validMinutes)}</b>
              </li>
              <li>
                <span>
                  <Unplug size={14} /> فصل عند عدم الاستخدام
                </span>
                <b>{p.idleMinutes === 0 ? "بلا فصل" : durationLabel(p.idleMinutes)}</b>
              </li>
              <li>
                <span>
                  <Server size={14} /> السيرفر (NAS)
                </span>
                <b dir="auto">{serverName(p.serverId)}</b>
              </li>
              <li>
                <span>
                  <Wallet size={14} /> السعر
                </span>
                <b dir="ltr">{p.price.toLocaleString("en-US")}</b>
              </li>
            </ul>
            <div className="button-row">
              <button
                className="secondary-button"
                disabled={!can("packages")}
                aria-label={`تعديل باقة ${p.name}`}
                onClick={() => open(p)}
              >
                <Pencil size={15} />
                تعديل
              </button>
              <button
                className="danger-button secondary-button"
                disabled={!can("packages")}
                aria-label={`حذف باقة ${p.name}`}
                onClick={() => setNotice(removePackage(p.id))}
              >
                <Trash2 size={15} />
                حذف
              </button>
            </div>
          </section>
        ))}
      </div>
      {rows.length === 0 && (
        <section className="panel">
          <EmptyState
            icon={Gauge}
            title="لا توجد باقات بعد"
            text="الباقة تحدد سرعة المشترك ووقته وصلاحيته وسعره. أضف باقة لتبدأ بإضافة المشتركين وتوليد الكروت."
          >
            <button className="primary-button" onClick={startNew} disabled={managers.length === 0 || !can("packages")}>
              <Plus size={17} />
              إضافة باقة
            </button>
          </EmptyState>
        </section>
      )}
      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>{draft?.id === null ? "إضافة باقة" : "تعديل الباقة"}</DialogTitle>
          <DialogDescription>
            اكتب 0 في السرعة أو الوقت لتكون الباقة بلا حد. الوقت هو مدة الاتصال الفعلية، والصلاحية
            هي عمر الاشتراك؛ الشهر 30 يوماً.
          </DialogDescription>
          {draft && (
            <form
              className="edit-form"
              onSubmit={(e) => {
                e.preventDefault();
                const problem = savePackage(draft);
                if (problem) setError(problem);
                else setDraft(null);
              }}
            >
              {!ownerView && draft.id === null && (
                <FormSelect
                  label="تابعة إلى (الشبكة)"
                  value={String(draft.managerId)}
                  onChange={(v) => setDraft({ ...draft, managerId: Number(v), serverId: null })}
                  options={managers.map((m) => ({ value: String(m.id), label: m.network }))}
                />
              )}
              <label>
                اسم الباقة
                <input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <div className="form-grid">
                <label>
                  سرعة التنزيل (ميجا)
                  <NumberInput
                    required
                    min={0}
                    dir="ltr"
                    value={draft.downMbps}
                    onChange={(v) => setDraft({ ...draft, downMbps: v })}
                  />
                </label>
                <label>
                  سرعة الرفع (ميجا)
                  <NumberInput
                    required
                    min={0}
                    dir="ltr"
                    value={draft.upMbps}
                    onChange={(v) => setDraft({ ...draft, upMbps: v })}
                  />
                </label>
                <DurationInput
                  label="الوقت (مدة الاتصال)"
                  value={draft.timeMinutes}
                  onChange={(timeMinutes) => setDraft({ ...draft, timeMinutes })}
                />
                <DurationInput
                  label="الصلاحية"
                  min={1}
                  value={draft.validMinutes}
                  onChange={(validMinutes) => setDraft({ ...draft, validMinutes })}
                />
                <label>
                  فصل عند عدم الاستخدام (دقيقة)
                  <NumberInput
                    min={0}
                    max={MAX_IDLE_MINUTES}
                    dir="ltr"
                    value={draft.idleMinutes}
                    onChange={(idleMinutes) => setDraft({ ...draft, idleMinutes })}
                  />
                  <small className="field-hint">
                    تُغلق جلسة الجهاز الذي لا يستخدم الإنترنت هذه المدة ويتوقف عدّاد وقته. 0 = بلا فصل.
                  </small>
                </label>
                <FormSelect
                  label="السيرفر (NAS)"
                  value={draft.serverId === null ? "any" : String(draft.serverId)}
                  onChange={(v) => setDraft({ ...draft, serverId: v === "any" ? null : Number(v) })}
                  options={[
                    { value: "any", label: "كل سيرفرات الشبكة" },
                    ...servers
                      .filter((s) => s.managerId === draft.managerId)
                      .map((s) => ({ value: String(s.id), label: `${s.name} فقط` })),
                  ]}
                />
                <label>
                  السعر
                  <NumberInput
                    required
                    min={0}
                    step="0.01"
                    dir="ltr"
                    value={draft.price}
                    onChange={(v) => setDraft({ ...draft, price: v })}
                  />
                </label>
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button" type="submit">
                حفظ الباقة
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
