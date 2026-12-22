import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  ArrowRight,
  CircleCheck,
  FileSpreadsheet,
  Layers,
  Plus,
  Printer,
  Ticket,
  TicketCheck,
  TicketX,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  CARD_STATE_LABEL,
  MAX_BATCH_CARDS,
  SERVICE_LABEL,
  addDays,
  cardState,
  cardUsed,
  formatBytes,
  isoToday,
  speedLabel,
  timeLabel,
  toCsv,
  type BatchInput,
  type CardBatch,
  type CardCharset,
  type CardState,
  type ServiceType,
  type Subscriber,
} from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { Badge, EmptyState, FormSelect, Kpi, Meter, NumberInput, Tabs, type Tone } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");

const stateTone: Record<CardState, Tone> = {
  new: "neutral",
  used: "success",
  expired: "danger",
  suspended: "warning",
};

export const CARD_TABS = ["all", "new", "used", "expired", "suspended"] as const;
export type CardTab = (typeof CARD_TABS)[number];
const tabLabel: Record<CardTab, string> = { all: "كل الكروت", ...CARD_STATE_LABEL };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function CardsPage() {
  const store = useDemo();
  const { managers, packages, cards, batches, session } = store;
  const { batch: asked, tab: askedTab } = useSearch({ from: "/cards" });
  const navigate = useNavigate({ from: "/cards" });
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const [network, setNetwork] = useState("all");
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<CardBatch | null>(null);
  const today = isoToday();
  const scope = own?.id ?? (network === "all" ? undefined : Number(network));
  const shown = batches.filter((b) => scope === undefined || b.managerId === scope);
  const scoped = cards.filter((c) => scope === undefined || c.managerId === scope);
  const cardsOf = (id: number) => cards.filter((c) => c.batchId === id);
  const packageOf = (id: number) => packages.find((p) => p.id === id);
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";
  const opened = batches.find((b) => b.id === asked);

  const exportBatch = (batch: CardBatch, list: Subscriber[]) =>
    download(
      `cards-${batch.id}-${today}.csv`,
      toCsv([
        ["اسم المستخدم", "كلمة المرور", "الدفعة", "الباقة", "السعر", "الحالة", "ينتهي في"],
        ...list.map((c) => [
          c.username,
          c.password,
          batch.name,
          packageOf(batch.packageId)?.name ?? "",
          String(batch.price),
          CARD_STATE_LABEL[cardState(c, today)],
          c.expiresAt,
        ]),
      ]),
    );

  const confirmRemove = (
    <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
      <DialogContent dir="rtl">
        <DialogTitle>حذف دفعة «{removing?.name}»</DialogTitle>
        <DialogDescription>
          تُحذف الدفعة وكل كروتها من اللوحة ومن الريديس، والكروت المستخدمة منها تتوقف عن العمل. لا
          يمكن التراجع.
        </DialogDescription>
        <div className="button-row">
          <button
            className="danger-button primary-button"
            onClick={() => {
              if (removing) store.removeBatch(removing.id);
              setRemoving(null);
              void navigate({ to: ".", search: {}, replace: true });
            }}
          >
            تأكيد الحذف
          </button>
          <button className="secondary-button" onClick={() => setRemoving(null)}>
            إلغاء
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (opened) {
    return (
      <DashboardShell title="الكروت">
        <BatchCards
          batch={opened}
          list={cardsOf(opened.id)}
          tab={CARD_TABS.find((t) => t === askedTab) ?? "all"}
          onTab={(tab) =>
            void navigate({
              to: ".",
              search: tab === "all" ? { batch: opened.id } : { batch: opened.id, tab },
              replace: true,
            })
          }
          onExport={(list) => exportBatch(opened, list)}
          onRemove={() => setRemoving(opened)}
        />
        {confirmRemove}
      </DashboardShell>
    );
  }

  const used = scoped.filter(cardUsed).length;
  return (
    <DashboardShell title="الكروت">
      <PageHeading
        title="الكروت"
        description="ولّد كروت الدخول على دفعات: كل كرت حساب جاهز يعمل على الهوتسبوت أو PPPoE فور توليده."
      >
        <button
          className="primary-button"
          onClick={() => setCreating(true)}
          disabled={managers.length === 0}
        >
          <Plus size={17} />
          توليد دفعة كروت
        </button>
      </PageHeading>
      <div className="kpi-grid">
        <Kpi label="الدفعات" value={n(shown.length)} icon={Layers} tone="blue" />
        <Kpi label="إجمالي الكروت" value={n(scoped.length)} icon={Ticket} />
        <Kpi label="كروت جديدة" value={n(scoped.length - used)} icon={TicketCheck} tone="violet" />
        <Kpi label="كروت مستخدمة" value={n(used)} icon={CircleCheck} tone="orange" />
      </div>
      <section className="panel">
        {!ownerView && (
          <div className="table-toolbar">
            <div style={{ width: 200 }}>
              <FormSelect
                label="تصفية حسب الشبكة"
                value={network}
                onChange={setNetwork}
                options={[
                  { value: "all", label: "كل الشبكات" },
                  ...managers.map((m) => ({ value: String(m.id), label: m.network })),
                ]}
              />
            </div>
          </div>
        )}
        {shown.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>الدفعة</th>
                  {!ownerView && <th>الشبكة</th>}
                  <th>الباقة</th>
                  <th>السعر</th>
                  <th>المستخدم / العدد</th>
                  <th>ينتهي في</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => {
                  const list = cardsOf(b.id);
                  const done = list.filter(cardUsed).length;
                  const pkg = packageOf(b.packageId);
                  return (
                    <tr key={b.id}>
                      <td>
                        <div className="owner-cell">
                          <Link to="/cards" search={{ batch: b.id }} className="text-link">
                            {b.name}
                          </Link>
                          <small dir="ltr">{b.createdAt}</small>
                        </div>
                      </td>
                      {!ownerView && <td>{networkOf(b.managerId)}</td>}
                      <td>
                        <div className="owner-cell">
                          <strong>{pkg?.name ?? "—"}</strong>
                          {pkg && (
                            <small>
                              <span dir="ltr">{speedLabel(pkg)}</span> · {timeLabel(pkg.hours)}
                            </small>
                          )}
                        </div>
                      </td>
                      <td dir="ltr">{b.price.toLocaleString("en-US")}</td>
                      <td>
                        <div className="meter-line batch-meter">
                          <Meter
                            value={list.length ? (done / list.length) * 100 : 0}
                            label={`المستخدم من ${b.name}`}
                          />
                          <b dir="ltr">
                            {n(done)} / {n(list.length)}
                          </b>
                        </div>
                      </td>
                      <td className="date-cell" dir="ltr">
                        {list[0]?.expiresAt ?? "—"}
                      </td>
                      <td>
                        <div className="row-actions">
                          <Link to="/cards" search={{ batch: b.id }} className="text-link">
                            عرض الكروت
                          </Link>
                          <Link
                            to="/print"
                            search={{ batch: b.id }}
                            className="text-link"
                            aria-label={`طباعة ${b.name}`}
                          >
                            <Printer size={14} />
                            طباعة
                          </Link>
                          <button
                            className="text-link"
                            aria-label={`تصدير ${b.name}`}
                            onClick={() => exportBatch(b, list)}
                          >
                            <FileSpreadsheet size={14} />
                            تصدير
                          </button>
                          <button
                            className="text-link text-danger"
                            aria-label={`حذف ${b.name}`}
                            onClick={() => setRemoving(b)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {shown.length === 0 && (
          <EmptyState
            icon={Ticket}
            title="لا توجد دفعات كروت بعد"
            text="اختر الباقة والعدد وطول اسم المستخدم، فتتولّد الكروت جاهزة للبيع والتصدير إلى Excel."
          >
            <button
              className="primary-button"
              onClick={() => setCreating(true)}
              disabled={managers.length === 0}
            >
              <Plus size={17} />
              توليد دفعة كروت
            </button>
          </EmptyState>
        )}
      </section>
      {creating && (
        <BatchForm managerId={scope ?? managers[0]?.id ?? 0} onClose={() => setCreating(false)} />
      )}
      {confirmRemove}
    </DashboardShell>
  );
}

function BatchCards({
  batch,
  list,
  tab,
  onTab,
  onExport,
  onRemove,
}: {
  batch: CardBatch;
  list: Subscriber[];
  tab: CardTab;
  onTab: (tab: CardTab) => void;
  onExport: (list: Subscriber[]) => void;
  onRemove: () => void;
}) {
  const store = useDemo();
  const { packages, servers } = store;
  const [q, setQ] = useState("");
  const today = isoToday();
  const pkg = packages.find((p) => p.id === batch.packageId);
  const first = list[0];
  const word = q.trim().toLowerCase();
  const rows = list.filter(
    (c) => (tab === "all" || cardState(c, today) === tab) && c.username.toLowerCase().includes(word),
  );
  const ids = list.map((c) => c.id);
  const allStopped = list.length > 0 && list.every((c) => c.suspended);
  const router =
    first?.serverId == null
      ? "أي سيرفر في الشبكة"
      : (servers.find((s) => s.id === first.serverId)?.name ?? "—");
  return (
    <>
      <Link to="/cards" search={{}} className="back-link">
        <ArrowRight size={14} />
        كل الدفعات
      </Link>
      <PageHeading
        title={batch.name}
        description={`دفعة من ${n(list.length)} كرت، وُلّدت بتاريخ ${batch.createdAt}.`}
      >
        <Link to="/print" search={{ batch: batch.id }} className="primary-button">
          <Printer size={16} />
          طباعة الكروت
        </Link>
        <button className="secondary-button" onClick={() => onExport(rows)} disabled={!rows.length}>
          <FileSpreadsheet size={16} />
          تصدير Excel
        </button>
        <button
          className="secondary-button"
          disabled={list.length === 0}
          onClick={() => store.patchSubscribers(ids, { suspended: !allStopped })}
        >
          <TicketX size={16} />
          {allStopped ? "تفعيل الدفعة" : "إيقاف الدفعة"}
        </button>
        <button className="danger-button secondary-button" onClick={onRemove}>
          <Trash2 size={16} />
          حذف الدفعة
        </button>
      </PageHeading>
      <dl className="panel fact-row">
        <div>
          <dt>الباقة</dt>
          <dd>{pkg?.name ?? "—"}</dd>
        </div>
        <div>
          <dt>السرعة</dt>
          <dd dir="ltr">{pkg ? speedLabel(pkg) : "—"}</dd>
        </div>
        <div>
          <dt>الوقت</dt>
          <dd>{pkg ? timeLabel(pkg.hours) : "—"}</dd>
        </div>
        <div>
          <dt>ينتهي في</dt>
          <dd dir="ltr">{first?.expiresAt ?? "—"}</dd>
        </div>
        <div>
          <dt>النوع</dt>
          <dd dir="auto">{first ? SERVICE_LABEL[first.service] : "—"}</dd>
        </div>
        <div>
          <dt>السيرفر (NAS)</dt>
          <dd dir="auto">{router}</dd>
        </div>
        <div>
          <dt>سعر الكرت</dt>
          <dd dir="ltr">{batch.price.toLocaleString("en-US")}</dd>
        </div>
      </dl>
      <section className="panel">
        <Tabs
          className="panel-tabs"
          label="تصفية الكروت"
          value={tab}
          onChange={onTab}
          items={CARD_TABS.map((t) => ({
            value: t,
            label: tabLabel[t],
            count: list.filter((c) => t === "all" || cardState(c, today) === t).length,
          }))}
        />
        <div className="table-toolbar">
          <SearchField value={q} onChange={setQ} placeholder="ابحث باسم المستخدم" />
        </div>
        <p className="table-count">اجمالي النتائج ({n(rows.length)}) صف</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>اسم المستخدم</th>
                <th>كلمة المرور</th>
                <th>الحالة</th>
                <th>الجهاز (ماك)</th>
                <th>الاستهلاك</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const state = cardState(c, today);
                return (
                  <tr key={c.id}>
                    <td dir="ltr" className="code-cell">
                      {c.username}
                    </td>
                    <td dir="ltr" className="code-cell">
                      {c.password}
                    </td>
                    <td>
                      <Badge tone={stateTone[state]}>{CARD_STATE_LABEL[state]}</Badge>
                      {c.onlineServerId !== null && <small className="cell-note">متصل الآن</small>}
                    </td>
                    <td dir="ltr">{c.mac || (c.lockMac ? "أول جهاز" : "—")}</td>
                    <td dir="ltr">{formatBytes(c.usedBytes)}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="text-link"
                          aria-label={`${c.suspended ? "تفعيل" : "إيقاف"} ${c.username}`}
                          onClick={() => store.patchSubscribers([c.id], { suspended: !c.suspended })}
                        >
                          {c.suspended ? "تفعيل" : "إيقاف"}
                        </button>
                        <button
                          className="text-link text-danger"
                          aria-label={`حذف ${c.username}`}
                          onClick={() => store.removeSubscribers([c.id])}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <EmptyState icon={Ticket} title="لا توجد كروت تطابق هذه التصفية" />
          )}
        </div>
      </section>
    </>
  );
}

const services: ServiceType[] = ["hotspot", "pppoe", "any"];

function BatchForm({ managerId, onClose }: { managerId: number; onClose: () => void }) {
  const { managers, servers, packages, session, createBatch } = useDemo();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const today = isoToday();
  const start = packages.find((p) => p.managerId === managerId);
  const [draft, setDraft] = useState<BatchInput>({
    managerId,
    name: "",
    packageId: start?.id ?? 0,
    serverId: start?.serverId ?? null,
    service: "hotspot",
    price: start?.price ?? 0,
    sessions: 1,
    count: 50,
    prefix: "",
    userLength: 8,
    passLength: 4,
    charset: "digits",
    samePassword: false,
    fixedPassword: "",
    lockMac: false,
    expiresAt: addDays(today, start?.days ?? 30),
  });
  const [error, setError] = useState<string | null>(null);
  const own = packages.filter((p) => p.managerId === draft.managerId);
  const routers = servers.filter((s) => s.managerId === draft.managerId);
  const set = (patch: Partial<BatchInput>) => setDraft((d) => ({ ...d, ...patch }));
  // The price, router and end date follow the package until the user changes them.
  const pickPackage = (packageId: number, owner = draft.managerId) => {
    const pkg = packages.find((p) => p.id === packageId);
    set({
      managerId: owner,
      packageId,
      price: pkg?.price ?? 0,
      serverId: pkg?.serverId ?? null,
      expiresAt: addDays(today, pkg?.days ?? 30),
    });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="wide-dialog">
        <DialogTitle>توليد دفعة كروت</DialogTitle>
        <DialogDescription>
          كل كرت يُكتب في الريديس فور التوليد ويعمل حتى تاريخ الانتهاء. حتى {n(MAX_BATCH_CARDS)} كرت
          في الدفعة.
        </DialogDescription>
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            const problem = createBatch({ ...draft, prefix: draft.prefix.trim() });
            if (problem) setError(problem);
            else onClose();
          }}
        >
          {own.length === 0 && (
            <div className="info-box">
              لا توجد باقات لهذه الشبكة بعد.{" "}
              <Link to="/packages" className="text-link">
                أضف باقة أولاً
              </Link>
            </div>
          )}
          <div className="form-grid">
            {!ownerView && (
              <FormSelect
                label="تابع إلى (الشبكة)"
                value={String(draft.managerId)}
                onChange={(v) => {
                  const owner = Number(v);
                  pickPackage(packages.find((p) => p.managerId === owner)?.id ?? 0, owner);
                }}
                options={managers.map((m) => ({ value: String(m.id), label: m.network }))}
              />
            )}
            <label>
              اسم الدفعة
              <input required value={draft.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <FormSelect
              label="النوع"
              value={draft.service}
              onChange={(v) => set({ service: services.find((s) => s === v) ?? "hotspot" })}
              options={services.map((s) => ({ value: s, label: SERVICE_LABEL[s] }))}
            />
            <FormSelect
              label="الباقة"
              value={String(draft.packageId)}
              onChange={(v) => pickPackage(Number(v))}
              options={own.map((p) => ({
                value: String(p.id),
                label: `${p.name} — ${speedLabel(p)} — ${timeLabel(p.hours)} — ${p.days} يوم`,
              }))}
            />
            <label>
              السعر
              <NumberInput
                required
                min={0}
                step="0.01"
                dir="ltr"
                value={draft.price}
                onChange={(v) => set({ price: v })}
              />
            </label>
            <label>
              العدد
              <NumberInput
                required
                min={1}
                max={MAX_BATCH_CARDS}
                dir="ltr"
                value={draft.count}
                onChange={(v) => set({ count: v })}
              />
            </label>
            <label>
              عدد الاتصالات
              <NumberInput
                required
                min={1}
                max={50}
                dir="ltr"
                value={draft.sessions}
                onChange={(v) => set({ sessions: v })}
              />
            </label>
            <FormSelect
              label="السيرفر (NAS)"
              value={draft.serverId === null ? "any" : String(draft.serverId)}
              onChange={(v) => set({ serverId: v === "any" ? null : Number(v) })}
              options={[
                { value: "any", label: "الدخول من أي سيرفر في الشبكة" },
                ...routers.map((s) => ({ value: String(s.id), label: `قفل على ${s.name}` })),
              ]}
            />
            <label>
              تاريخ الانتهاء
              <input
                required
                type="date"
                dir="ltr"
                value={draft.expiresAt}
                onChange={(e) => set({ expiresAt: e.target.value })}
              />
            </label>
            <label>
              بادئة (اختياري)
              <input
                dir="ltr"
                maxLength={12}
                value={draft.prefix}
                onChange={(e) => set({ prefix: e.target.value })}
              />
            </label>
            <FormSelect
              label="أحرف الكرت"
              value={draft.charset}
              onChange={(v) => set({ charset: (v === "mixed" ? "mixed" : "digits") satisfies CardCharset })}
              options={[
                { value: "digits", label: "أرقام فقط" },
                { value: "mixed", label: "أحرف وأرقام" },
              ]}
            />
            <label>
              طول اسم المستخدم
              <NumberInput
                required
                min={4}
                max={16}
                dir="ltr"
                value={draft.userLength}
                onChange={(v) => set({ userLength: v })}
              />
            </label>
            <label>
              طول كلمة المرور
              <NumberInput
                required
                min={4}
                max={16}
                dir="ltr"
                disabled={draft.samePassword || draft.fixedPassword !== ""}
                value={draft.passLength}
                onChange={(v) => set({ passLength: v })}
              />
            </label>
            <label>
              باسورد ثابت لكل الكروت (اختياري)
              <input
                dir="ltr"
                autoComplete="off"
                disabled={draft.samePassword}
                value={draft.fixedPassword}
                onChange={(e) => set({ fixedPassword: e.target.value })}
              />
            </label>
          </div>
          <div className="switch-row">
            <span id="same-password-label">
              اسم المستخدم = كلمة المرور
              <small>يكتب المشتري رقم الكرت نفسه في الخانتين.</small>
            </span>
            <Switch
              dir="ltr"
              aria-labelledby="same-password-label"
              checked={draft.samePassword}
              onCheckedChange={(samePassword) => set({ samePassword })}
            />
          </div>
          <div className="switch-row">
            <span id="lock-mac-label">
              قفل الكرت على أول جهاز يستخدمه
              <small>بعد أول اتصال لا يعمل الكرت على جهاز آخر.</small>
            </span>
            <Switch
              dir="ltr"
              aria-labelledby="lock-mac-label"
              checked={draft.lockMac}
              onCheckedChange={(lockMac) => set({ lockMac })}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button" type="submit" disabled={own.length === 0}>
            توليد الكروت
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
