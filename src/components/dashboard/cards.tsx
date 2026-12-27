import { useMemo, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  Download,
  FileSpreadsheet,
  FileText,
  FileType,
  Globe2,
  Layers,
  PlugZap,
  Plus,
  Printer,
  Ticket,
  TicketCheck,
  TicketX,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { PressMenu } from "./press-menu";
import { Switch } from "@/components/ui/switch";
import { confirmAction } from "./confirm-action";
import { cardsPdf } from "./card-pdf";
import {
  CARD_STATE_LABEL,
  onlineSessionRows,
  MAX_BATCH_CARDS,
  SERVICE_LABEL,
  addMinutes,
  batchCounts,
  cardFace,
  cardState,
  cardUsed,
  cardsText,
  connectionTimeLabel,
  defaultDesign,
  durationLabel,
  expiryLabel,
  formatBytes,
  isoNow,
  isoToday,
  nextBatchName,
  momentLabel,
  remainingLabel,
  sheetLayout,
  speedLabel,
  accountLeft,
  leftLabel,
  USER_LENGTHS,
  PASS_LENGTHS,
  timeLabel,
  toCsv,
  type BatchInput,
  type CardBatch,
  type CardCharset,
  type CardState,
  type Package,
  type Subscriber,
} from "./rules";
import { DashboardShell, PageHeading, SearchField } from "./shell";
import { useDemo } from "./store";
import { Pager, TableTools, usePaged } from "./table-tools";
import {
  Badge,
  EmptyState,
  ExpiryInput,
  FormSelect,
  Kpi,
  Meter,
  NumberInput,
  RouterRefresh,
  Tabs,
  saveFile,
  type Tone,
} from "./ui";

const n = (value: number) => value.toLocaleString("en-US");

const stateTone: Record<CardState, Tone> = {
  new: "neutral",
  used: "success",
  expired: "danger",
  suspended: "warning",
};

/** When a card's validity starts and ends: from its first login, or at a fixed moment. */
function Validity({ card, pkg }: { card: Subscriber; pkg: Package | undefined }) {
  const { settings } = useDemo();
  if (card.firstUse && card.startedAt === null) {
    return (
      <div className="owner-cell">
        <strong>تبدأ من أول دخول{pkg ? ` · ${durationLabel(pkg.validMinutes)}` : ""}</strong>
        <small>
          آخر موعد للتفعيل <span dir="ltr">{expiryLabel(card.expiresAt, settings.timezone)}</span>
        </small>
      </div>
    );
  }
  return (
    <div className="owner-cell">
      <strong>
        تنتهي <span dir="ltr">{expiryLabel(card.expiresAt, settings.timezone)}</span>
      </strong>
      <small>
        {card.startedAt && (
          <>
            بدأت <span dir="ltr">{momentLabel(card.startedAt, settings.timezone)}</span> ·{" "}
          </>
        )}
        {remainingLabel(card.expiresAt, isoNow()) === "انتهى"
          ? "انتهت"
          : `باقي ${remainingLabel(card.expiresAt, isoNow())}`}
      </small>
    </div>
  );
}

export const CARD_TABS = ["all", "new", "used", "expired", "suspended"] as const;
export type CardTab = (typeof CARD_TABS)[number];
const tabLabel: Record<CardTab, string> = { all: "كل الكروت", ...CARD_STATE_LABEL };

const download = saveFile;

/**
 * Downloads a batch's cards in one of three forms: a printable PDF drawn with a chosen
 * design, an Excel sheet, or a plain text list. `batch` is undefined while a batch that was
 * just generated is still being saved.
 */
function BatchDownload({
  batch,
  fresh,
  onClose,
}: {
  batch: CardBatch | undefined;
  fresh: boolean;
  onClose: () => void;
}) {
  const { cards, designs, packages, managers, settings } = useDemo();
  const [designId, setDesignId] = useState<number | null>(null);
  const [show, setShow] = useState<"new" | "all">("new");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = isoNow();
  const day = isoToday();
  const all = batch ? cards.filter((c) => c.batchId === batch.id).sort((a, b) => a.id - b.id) : [];
  const list = show === "new" ? all.filter((c) => cardState(c, now) === "new") : all;
  const own = batch ? designs.filter((d) => d.managerId === batch.managerId) : [];
  const basic = { ...defaultDesign(batch?.managerId ?? 0), name: "التصميم الأساسي" };
  const design = own.find((d) => d.id === designId) ?? (designId === 0 ? basic : (own[0] ?? basic));
  const pkg = packages.find((p) => p.id === batch?.packageId);
  const network = managers.find((m) => m.id === batch?.managerId)?.network ?? "";
  const { perPage } = sheetLayout(design);
  const file = (ending: string) => `cards-${batch?.name ?? "batch"}-${day}.${ending}`;
  const none = list.length === 0;

  const pdf = async () => {
    if (!batch) return;
    setError(null);
    setBusy("جارٍ تجهيز ملف PDF…");
    try {
      const faces = list.map((c) => cardFace(c, batch.price, pkg, network, design.currency));
      const made = await cardsPdf(design, faces, (done, total) =>
        setBusy(`جارٍ رسم الورقة ${n(done)} من ${n(total)}…`),
      );
      download(file("pdf"), made);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "تعذّر تجهيز ملف PDF.");
    } finally {
      setBusy(null);
    }
  };
  const excel = () => {
    if (!batch) return;
    const csv = toCsv([
      ["اسم المستخدم", "كلمة المرور", "الدفعة", "الباقة", "السعر", "الحالة", "بدأت الصلاحية", "تنتهي في"],
      ...list.map((c) => [
        c.username,
        c.password,
        batch.name,
        pkg?.name ?? "",
        String(batch.price),
        CARD_STATE_LABEL[cardState(c, now)],
        c.startedAt ? momentLabel(c.startedAt, settings.timezone) : "",
        c.firstUse && !c.startedAt
          ? `من أول دخول${pkg ? ` (${durationLabel(pkg.validMinutes)})` : ""}`
          : expiryLabel(c.expiresAt, settings.timezone),
      ]),
    ]);
    download(file("csv"), new Blob([csv], { type: "text/csv;charset=utf-8" }));
    onClose();
  };
  const plain = () => {
    download(file("txt"), new Blob([cardsText(list)], { type: "text/plain;charset=utf-8" }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl">
        <DialogTitle>
          {fresh ? "تم توليد الدفعة" : "تنزيل الكروت"}
          {batch ? ` «${batch.name}»` : ""}
        </DialogTitle>
        <DialogDescription>
          اختر صيغة الملف: PDF جاهز للطباعة بالتصميم الذي تختاره، أو Excel، أو نص بسيط.
        </DialogDescription>
        {!batch || all.length === 0 ? (
          <p className="help-copy" role="status">
            جارٍ حفظ الكروت في RADIUS…
          </p>
        ) : (
          <div className="edit-form">
            <div className="form-grid">
              <FormSelect
                label="تصميم ملف PDF"
                value={String(design.id)}
                onChange={(v) => setDesignId(Number(v))}
                options={[
                  ...own.map((d) => ({ value: String(d.id), label: d.name })),
                  { value: "0", label: basic.name },
                ]}
              />
              <FormSelect
                label="الكروت"
                value={show}
                onChange={(v) => setShow(v === "all" ? "all" : "new")}
                options={[
                  { value: "new", label: "الكروت الجديدة فقط" },
                  { value: "all", label: "كل كروت الدفعة" },
                ]}
              />
            </div>
            <p className="table-count" data-testid="download-summary" style={{ padding: 0 }}>
              {n(list.length)} كرت · {n(perPage)} كرت في ورقة A4 ·{" "}
              {n(perPage > 0 ? Math.ceil(list.length / perPage) : 0)} ورقة
            </p>
            <div className="download-options">
              <button
                type="button"
                className="download-option"
                disabled={none || busy !== null || perPage === 0}
                onClick={() => void pdf()}
              >
                <FileType size={22} />
                <strong>PDF حسب التصميم</strong>
                <small>أوراق A4 جاهزة للطباعة</small>
              </button>
              <button type="button" className="download-option" disabled={none || busy !== null} onClick={excel}>
                <FileSpreadsheet size={22} />
                <strong>Excel (CSV)</strong>
                <small>جدول بكل بيانات الكروت</small>
              </button>
              <button type="button" className="download-option" disabled={none || busy !== null} onClick={plain}>
                <FileText size={22} />
                <strong>نص TXT</strong>
                <small dir="ltr">username:password</small>
              </button>
            </div>
            {busy && (
              <p className="form-success" role="status">
                {busy}
              </p>
            )}
            {none && <p className="help-copy">لا توجد كروت جديدة في الدفعة. اختر «كل كروت الدفعة».</p>}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
        <div className="button-row">
          {batch && (
            <Link to="/cards" search={{ batch: batch.id }} className="secondary-button" onClick={onClose}>
              عرض الكروت
            </Link>
          )}
          <button className="secondary-button" disabled={busy !== null} onClick={onClose}>
            إغلاق
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CardsPage() {
  const store = useDemo();
  const { managers, packages, cards, batches, session, settings, saveError } = store;
  const { batch: asked, tab: askedTab } = useSearch({ from: "/cards" });
  const navigate = useNavigate({ from: "/cards" });
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const [network, setNetwork] = useState("all");
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<CardBatch | null>(null);
  // The batch whose download window is open; `made` is one that was just generated.
  const [downloading, setDownloading] = useState<number | null>(null);
  const [made, setMade] = useState<{ managerId: number; name: string } | null>(null);
  const today = isoNow();
  const scope = own?.id ?? (network === "all" ? undefined : Number(network));
  const shown = batches.filter((b) => scope === undefined || b.managerId === scope);
  const scoped = cards.filter((c) => scope === undefined || c.managerId === scope);
  // Cards are grouped by batch once per refresh, not searched again for every batch row.
  const byBatch = useMemo(() => {
    const groups = new Map<number, typeof cards>();
    for (const card of cards) {
      if (card.batchId === null) continue;
      const group = groups.get(card.batchId);
      if (group) group.push(card);
      else groups.set(card.batchId, [card]);
    }
    return groups;
  }, [cards]);
  const cardsOf = (id: number) => byBatch.get(id) ?? [];
  const batchPages = usePaged(shown, String(scope ?? "all"));
  const packageOf = (id: number) => packages.find((p) => p.id === id);
  const networkOf = (id: number) => managers.find((m) => m.id === id)?.network ?? "—";
  const opened = batches.find((b) => b.id === asked);

  const madeBatch = made ? batches.find((b) => b.managerId === made.managerId && b.name === made.name) : undefined;
  const downloads =
    made && !(saveError && !madeBatch) ? (
      <BatchDownload batch={madeBatch} fresh onClose={() => setMade(null)} />
    ) : downloading !== null ? (
      <BatchDownload
        batch={batches.find((b) => b.id === downloading)}
        fresh={false}
        onClose={() => setDownloading(null)}
      />
    ) : null;

  const confirmRemove = (
    <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
      <DialogContent dir="rtl">
        <DialogTitle>حذف دفعة «{removing?.name}»</DialogTitle>
        <DialogDescription>
          تُحذف الدفعة وكل كروتها من اللوحة ومن RADIUS، والكروت المستخدمة منها تتوقف عن العمل. لا يمكن التراجع.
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

  if (!opened && askedTab === "online") {
    return (
      <DashboardShell title="متصلو الكروت">
        <OnlineCards list={scoped.filter((c) => c.onlineServerId !== null)} />
      </DashboardShell>
    );
  }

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
          onDownload={() => setDownloading(opened.id)}
          onRemove={() => setRemoving(opened)}
        />
        {downloads}
        {confirmRemove}
      </DashboardShell>
    );
  }

  const used = scoped.filter(cardUsed).length;
  return (
    <DashboardShell title="الكروت">
      <PageHeading
        title="الكروت"
        description="ولّد كروت الدخول على دفعات: كل كرت حساب جاهز يعمل على الهوتسبوت فور توليده."
      >
        {store.can("cards") && (
          <button className="primary-button" onClick={() => setCreating(true)} disabled={managers.length === 0}>
            <Plus size={17} />
            توليد دفعة كروت
          </button>
        )}
      </PageHeading>
      {!store.can("cards") && (
        <div className="info-box" role="note">
          توليد الكروت وتنزيلها غير متاح في خطة شبكتك. تواصل مع إدارة المنصة لترقيتها.
        </div>
      )}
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
          <>
            <TableTools name="batches" />
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>إجراءات</th>
                    <th>الدفعة</th>
                    {!ownerView && <th>الشبكة</th>}
                    <th>الباقة</th>
                    <th>السعر</th>
                    <th>عدد بطاقات الدفعة</th>
                    <th>البطاقات المستخدمة</th>
                    <th>الصلاحية</th>
                  </tr>
                </thead>
                <tbody>
                  {batchPages.rows.map((b) => {
                    const list = cardsOf(b.id);
                    const counts = batchCounts(list, today);
                    const pkg = packageOf(b.packageId);
                    const sample = list[0];
                    return (
                      <tr key={b.id}>
                        <td>
                          <PressMenu
                            className="action-trigger"
                            ariaLabel={`إجراءات ${b.name}`}
                            label={
                              <>
                                إجراءات
                                <ChevronDown size={15} />
                              </>
                            }
                          >
                              <DropdownMenuItem
                                onSelect={() => void navigate({ to: "/cards", search: { batch: b.id } })}
                              >
                                <Layers size={16} />
                                عرض الكروت
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => void navigate({ to: "/print", search: { batch: b.id } })}
                              >
                                <Printer size={16} />
                                طباعة
                              </DropdownMenuItem>
                              {store.can("cards") && (
                                <DropdownMenuItem onSelect={() => setDownloading(b.id)}>
                                  <Download size={16} />
                                  تنزيل
                                </DropdownMenuItem>
                              )}
                              {store.can("deleteAccounts") && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="danger-item" onSelect={() => setRemoving(b)}>
                                    <Trash2 size={16} />
                                    حذف الدفعة
                                  </DropdownMenuItem>
                                </>
                              )}
                          </PressMenu>
                        </td>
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
                                {timeLabel(pkg.timeMinutes)}
                              </small>
                            )}
                          </div>
                        </td>
                        <td dir="ltr">{b.price.toLocaleString("en-US")}</td>
                        <td>
                          <strong className="count-cell" data-testid={`batch-total-${b.id}`}>
                            {n(counts.total)}
                          </strong>
                        </td>
                        <td>
                          <div className="meter-line batch-meter">
                            <b dir="ltr" data-testid={`batch-used-${b.id}`}>
                              {n(counts.used)}
                            </b>
                            <Meter
                              value={counts.total ? (counts.used / counts.total) * 100 : 0}
                              label={`المستخدم من ${b.name}`}
                            />
                          </div>
                        </td>
                        <td className="date-cell">
                          {!sample ? (
                            "—"
                          ) : sample.firstUse ? (
                            <>من أول دخول{pkg ? ` · ${durationLabel(pkg.validMinutes)}` : ""}</>
                          ) : (
                            <span dir="ltr">{expiryLabel(sample.expiresAt, settings.timezone)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              page={batchPages.page}
              pages={batchPages.pages}
              total={batchPages.total}
              onPage={batchPages.setPage}
            />
          </>
        )}
        {shown.length === 0 && (
          <EmptyState
            icon={Ticket}
            title="لا توجد دفعات كروت بعد"
            text="اختر الباقة والعدد وطول اسم المستخدم، فتتولّد الكروت جاهزة للبيع والتنزيل PDF أو Excel أو نصاً."
          >
            {store.can("cards") && (
              <button className="primary-button" onClick={() => setCreating(true)} disabled={managers.length === 0}>
                <Plus size={17} />
                توليد دفعة كروت
              </button>
            )}
          </EmptyState>
        )}
      </section>
      {creating && (
        <BatchForm
          managerId={scope ?? managers[0]?.id ?? 0}
          onClose={() => setCreating(false)}
          onMade={(batch) => {
            setCreating(false);
            setMade(batch);
          }}
        />
      )}
      {downloads}
      {confirmRemove}
    </DashboardShell>
  );
}

function BatchCards({
  batch,
  list,
  tab,
  onTab,
  onDownload,
  onRemove,
}: {
  batch: CardBatch;
  list: Subscriber[];
  tab: CardTab;
  onTab: (tab: CardTab) => void;
  onDownload: () => void;
  onRemove: () => void;
}) {
  const store = useDemo();
  const { packages, servers, settings } = store;
  const [q, setQ] = useState("");
  const [kicked, setKicked] = useState<string | null>(null);
  const today = isoNow();
  const kick = (id: number) =>
    confirmAction("فصل الكرت", "سيتم فصل جميع جلسات الكرت. يمكنه العودة إذا كان اشتراكه سارياً.", async () => {
      const result = await store.disconnectSubscribers([id]);
      setKicked(
        result.ok ? (result.done > 0 ? "تم فصل الكرت عن الشبكة." : "لا توجد جلسة مفتوحة لفصلها.") : result.error,
      );
    });
  const pkg = packages.find((p) => p.id === batch.packageId);
  const first = list[0];
  const counts = batchCounts(list, today);
  const word = q.trim().toLowerCase();
  const rows = list.filter(
    (c) => (tab === "all" || cardState(c, today) === tab) && c.username.toLowerCase().includes(word),
  );
  const paged = usePaged(rows, `${tab}|${word}`);
  const ids = list.map((c) => c.id);
  const allStopped = list.length > 0 && list.every((c) => c.suspended);
  const router =
    first?.serverId == null ? "أي سيرفر في الشبكة" : (servers.find((s) => s.id === first.serverId)?.name ?? "—");
  return (
    <>
      <Link to="/cards" search={{}} className="back-link">
        <ArrowRight size={14} />
        كل الدفعات
      </Link>
      <PageHeading title={batch.name} description={`دفعة من ${n(list.length)} كرت، وُلّدت بتاريخ ${batch.createdAt}.`}>
        <Link to="/print" search={{ batch: batch.id }} className="primary-button">
          <Printer size={16} />
          طباعة الكروت
        </Link>
        {store.can("cards") && (
          <button className="secondary-button" onClick={onDownload} disabled={!list.length}>
            <Download size={16} />
            تنزيل
          </button>
        )}
        <button
          className="secondary-button"
          disabled={list.length === 0}
          onClick={() =>
            confirmAction(
              allStopped ? "تفعيل الدفعة" : "إيقاف الدفعة",
              `سيتم ${allStopped ? "تفعيل" : "إيقاف"} جميع كروت ${batch.name}.`,
              () => store.patchSubscribers(ids, { suspended: !allStopped }),
            )
          }
        >
          <TicketX size={16} />
          {allStopped ? "تفعيل الدفعة" : "إيقاف الدفعة"}
        </button>
        {store.can("deleteAccounts") && (
          <button className="danger-button secondary-button" onClick={onRemove}>
            <Trash2 size={16} />
            حذف الدفعة
          </button>
        )}
      </PageHeading>
      <div className="kpi-grid">
        <Kpi label="عدد بطاقات الدفعة" value={n(counts.total)} icon={Ticket} />
        <Kpi label="بطاقات مستخدمة" value={n(counts.used)} icon={CircleCheck} tone="orange" />
        <Kpi label="بطاقات جديدة" value={n(counts.fresh)} icon={TicketCheck} tone="violet" />
        <Kpi label="منتهية أو موقوفة" value={n(counts.ended)} icon={TicketX} tone="pink" />
      </div>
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
          <dd>{pkg ? timeLabel(pkg.timeMinutes) : "—"}</dd>
        </div>
        <div>
          <dt>الصلاحية</dt>
          <dd>{pkg ? durationLabel(pkg.validMinutes) : "—"}</dd>
        </div>
        <div>
          <dt>{first?.firstUse ? "بداية الصلاحية" : "ينتهي في"}</dt>
          <dd dir="auto">
            {!first ? "—" : first.firstUse ? "من أول دخول لكل كرت" : expiryLabel(first.expiresAt, settings.timezone)}
          </dd>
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
          }))}
        />
        <div className="table-toolbar">
          <SearchField value={q} onChange={setQ} placeholder="ابحث باسم المستخدم" />
        </div>
        {kicked && (
          <p className="form-success" role="status" style={{ margin: "0 18px 12px" }}>
            {kicked}
          </p>
        )}
        <p className="table-count">اجمالي النتائج ({n(rows.length)}) صف</p>
        <TableTools name="batch-cards" />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>اسم المستخدم</th>
                <th>كلمة المرور</th>
                <th>الحالة</th>
                <th>الجهاز (ماك)</th>
                <th>الاستهلاك</th>
                <th>الوقت</th>
                <th>الصلاحية</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map((c) => {
                const state = cardState(c, today);
                return (
                  <tr key={c.sessionKey ?? c.id}>
                    <td dir="ltr" className="code-cell">
                      {c.username}
                    </td>
                    <td dir="ltr" className="code-cell">
                      {c.password}
                    </td>
                    <td>
                      <Badge tone={stateTone[state]}>{CARD_STATE_LABEL[state]}</Badge>
                      {c.onlineServerId !== null && (
                        <Globe2 size={19} role="img" aria-label="متصل الآن" className="card-online-globe" />
                      )}
                    </td>
                    <td dir="ltr">{c.mac || c.lastMac || (c.lockMac ? "أول جهاز" : "—")}</td>
                    <td dir="ltr">{formatBytes(c.usedBytes)}</td>
                    <td>
                      <div className="owner-cell">
                        <strong>{connectionTimeLabel(c.usedSeconds)}</strong>
                        <small className="remaining-value">المتبقي {leftLabel(accountLeft(c, pkg, isoNow()))}</small>
                      </div>
                    </td>
                    <td>
                      <Validity card={c} pkg={pkg} />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="text-link"
                          aria-label={`${c.suspended ? "تفعيل" : "إيقاف"} ${c.username}`}
                          onClick={() =>
                            confirmAction(
                              c.suspended ? "تفعيل الكرت" : "إيقاف الكرت",
                              `الكرت ${c.username} — ${c.suspended ? "السماح بالدخول" : "منع الدخول وفصل الجلسات"}.`,
                              () => store.patchSubscribers([c.id], { suspended: !c.suspended }),
                            )
                          }
                        >
                          {c.suspended ? "تفعيل" : "إيقاف"}
                        </button>
                        {c.onlineServerId !== null && store.can("disconnect") && (
                          <button
                            className="text-link"
                            aria-label={`فصل ${c.username}`}
                            onClick={() => void kick(c.id)}
                          >
                            <PlugZap size={14} />
                            فصل
                          </button>
                        )}
                        {store.can("deleteAccounts") && (
                          <button
                            className="text-link text-danger"
                            aria-label={`حذف ${c.username}`}
                            onClick={() =>
                              confirmAction("حذف الكرت", `سيُحذف الكرت ${c.username} نهائياً ولا يمكن التراجع.`, () =>
                                store.removeSubscribers([c.id]),
                              )
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <EmptyState icon={Ticket} title="لا توجد كروت تطابق هذه التصفية" />}
        </div>
        <Pager page={paged.page} pages={paged.pages} total={paged.total} onPage={paged.setPage} />
      </section>
    </>
  );
}

/** The cards that have a session open on a router right now. */
function OnlineCards({ list }: { list: Subscriber[] }) {
  const store = useDemo();
  const { packages, servers, batches, managers, session } = store;
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const [q, setQ] = useState("");
  const [kicked, setKicked] = useState<{ ok: boolean; text: string } | null>(null);
  const word = q.trim().toLowerCase();
  const rows = onlineSessionRows(list).filter((c) =>
    `${c.username} ${c.ip} ${c.mac || c.lastMac}`.toLowerCase().includes(word),
  );
  const paged = usePaged(rows, word);
  const kick = (ids: number[]) =>
    confirmAction("فصل جلسات الكروت", "سيتم فصل جميع الجلسات المفتوحة للكروت المحددة.", async () => {
      setKicked(null);
      const result = await store.disconnectSubscribers(ids);
      setKicked(result.ok ? { ok: true, text: `تم فصل ${n(result.done)} جلسة.` } : { ok: false, text: result.error });
    });
  return (
    <>
      <PageHeading title="متصلو الكروت" description="البطاقات التي لها جلسة مفتوحة الآن على راوترات الشبكة.">
        <Link to="/cards" search={{}} className="secondary-button">
          <Ticket size={16} />
          كل الدفعات
        </Link>
        {store.can("disconnect") && (
          <button
            className="danger-button secondary-button"
            disabled={rows.length === 0}
            onClick={() => void kick(rows.map((c) => c.id))}
          >
            <PlugZap size={16} />
            فصل الكل
          </button>
        )}
      </PageHeading>
      <RouterRefresh />
      <section className="panel">
        <div className="table-toolbar">
          <SearchField value={q} onChange={setQ} placeholder="ابحث برقم الكرت أو IP أو الماك" />
        </div>
        {kicked && (
          <p className={kicked.ok ? "form-success" : "form-error"} role="status" style={{ margin: "0 18px 12px" }}>
            {kicked.text}
          </p>
        )}
        <p className="table-count">اجمالي النتائج ({n(rows.length)}) صف</p>
        <TableTools name="online-cards" />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>إجراءات</th>
                <th>الكرت</th>
                <th>الدفعة</th>
                {!ownerView && <th>الشبكة</th>}
                <th>الباقة</th>
                <th>السيرفر</th>
                <th>IP</th>
                <th>الجهاز (ماك)</th>
                <th>الاستهلاك</th>
                <th>الوقت</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map((c) => {
                const pkg = packages.find((p) => p.id === c.packageId);
                const batch = batches.find((b) => b.id === c.batchId);
                return (
                  <tr key={c.sessionKey ?? c.id}>
                    <td>
                      <button
                        className="text-link"
                        disabled={!store.can("disconnect")}
                        aria-label={`فصل ${c.username}`}
                        onClick={() => void kick([c.id])}
                      >
                        <PlugZap size={14} />
                        فصل
                      </button>
                    </td>
                    <td dir="ltr" className="code-cell">
                      {c.username}
                    </td>
                    <td>
                      {batch ? (
                        <Link to="/cards" search={{ batch: batch.id }} className="text-link">
                          {batch.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    {!ownerView && <td>{managers.find((m) => m.id === c.managerId)?.network ?? "—"}</td>}
                    <td>{pkg?.name ?? "—"}</td>
                    <td dir="ltr">{servers.find((s) => s.id === c.onlineServerId)?.name ?? "—"}</td>
                    <td dir="ltr" className="ip-value">
                      {c.ip || "—"}
                    </td>
                    <td dir="ltr">{c.mac || c.lastMac || "—"}</td>
                    <td dir="ltr">{formatBytes(c.usedBytes)}</td>
                    <td>
                      <div className="owner-cell">
                        <strong>{connectionTimeLabel(c.usedSeconds)}</strong>
                        <small className="remaining-value">المتبقي {leftLabel(accountLeft(c, pkg, isoNow()))}</small>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <EmptyState
              icon={Ticket}
              title="لا توجد كروت متصلة الآن"
              text="عند دخول أي كرت إلى الشبكة يظهر هنا مع عنوانه واستهلاكه."
            />
          )}
        </div>
        <Pager page={paged.page} pages={paged.pages} total={paged.total} onPage={paged.setPage} />
      </section>
    </>
  );
}

/** A new card may wait this long for its first login: 12 months of 30 days. */
const ACTIVATE_WITHIN = 12 * 43_200;
const lengths = (range: { min: number; max: number }) =>
  Array.from({ length: range.max - range.min + 1 }, (_, i) => range.min + i);

function BatchForm({
  managerId,
  onClose,
  onMade,
}: {
  managerId: number;
  onClose: () => void;
  /** The batch was accepted: the page offers its files for download. */
  onMade: (batch: { managerId: number; name: string }) => void;
}) {
  const { managers, servers, packages, batches, session, createBatch } = useDemo();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const today = isoNow();
  const start = packages.find((p) => p.managerId === managerId);
  const [draft, setDraft] = useState<BatchInput>({
    managerId,
    name: nextBatchName(isoToday(), batches.filter((b) => b.managerId === managerId).map((b) => b.name)),
    packageId: start?.id ?? 0,
    serverId: start?.serverId ?? null,
    service: "hotspot",
    price: start?.price ?? 0,
    sessions: 1,
    count: 50,
    prefix: "",
    userLength: USER_LENGTHS.start,
    passLength: PASS_LENGTHS.start,
    charset: "digits",
    samePassword: false,
    fixedPassword: "",
    lockMac: false,
    firstUse: true,
    expiresAt: addMinutes(today, ACTIVATE_WITHIN),
  });
  const [error, setError] = useState<string | null>(null);
  const [manualName, setManualName] = useState(false);
  const own = packages.filter((p) => p.managerId === draft.managerId);
  const routers = servers.filter((s) => s.managerId === draft.managerId);
  const set = (patch: Partial<BatchInput>) => setDraft((d) => ({ ...d, ...patch }));
  // The price, router and end date follow the package until the user changes them.
  const pickPackage = (packageId: number, owner = draft.managerId) => {
    const pkg = packages.find((p) => p.id === packageId);
    set({
      managerId: owner,
      ...(!manualName ? { name: nextBatchName(isoToday(), batches.filter((b) => b.managerId === owner).map((b) => b.name)) } : {}),
      packageId,
      price: pkg?.price ?? 0,
      serverId: pkg?.serverId ?? null,
      // A fixed end follows the package; a deadline for the first login does not.
      ...(draft.firstUse ? {} : { expiresAt: addMinutes(today, pkg?.validMinutes ?? 43_200) }),
    });
  };
  const validity = packages.find((p) => p.id === draft.packageId)?.validMinutes ?? 43_200;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="wide-dialog">
        <DialogTitle>توليد دفعة كروت</DialogTitle>
        <DialogDescription>
          كل كرت يتم اضافته الى RADIUS. صلاحيته تبدأ من أول تسجيل دخول به أو تنتهي في موعد ثابت تختاره. حتى{" "}
          {n(MAX_BATCH_CARDS)} كرت في الدفعة.
        </DialogDescription>
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            const problem = createBatch({ ...draft, prefix: draft.prefix.trim() });
            if (problem) setError(problem);
            else onMade({ managerId: draft.managerId, name: draft.name.trim() });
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
              <input required dir="ltr" value={draft.name} onChange={(e) => { setManualName(true); set({ name: e.target.value }); }} />
            </label>
            <FormSelect
              label="الباقة"
              value={String(draft.packageId)}
              onChange={(v) => pickPackage(Number(v))}
              options={own.map((p) => ({
                value: String(p.id),
                label: p.name,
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
            <FormSelect
              label="بداية الصلاحية"
              value={draft.firstUse ? "first" : "fixed"}
              onChange={(v) =>
                set({
                  firstUse: v === "first",
                  expiresAt: addMinutes(today, v === "first" ? ACTIVATE_WITHIN : validity),
                })
              }
              options={[
                { value: "first", label: `من أول تسجيل دخول (${durationLabel(validity)})` },
                { value: "fixed", label: "تنتهي في موعد ثابت لكل الدفعة" },
              ]}
            />
            <div className="form-field">
              <span>{draft.firstUse ? "آخر موعد لتفعيل الكرت" : "تاريخ ووقت انتهاء الكروت"}</span>
              <ExpiryInput
                label={draft.firstUse ? "آخر موعد للتفعيل" : "تاريخ الانتهاء"}
                value={draft.expiresAt}
                onChange={(expiresAt) => set({ expiresAt })}
              />
            </div>
            <label>
              بادئة (اختياري)
              <input dir="ltr" maxLength={12} value={draft.prefix} onChange={(e) => set({ prefix: e.target.value })} />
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
            <FormSelect
              label="طول اسم المستخدم"
              value={String(draft.userLength)}
              onChange={(v) => set({ userLength: Number(v) })}
              options={lengths({ ...USER_LENGTHS, max: draft.samePassword ? 7 : 10 }).map((l) => ({
                value: String(l),
                label: `${l} خانات`,
              }))}
            />
            {!draft.samePassword && (
              <FormSelect
                label="طول كلمة المرور"
                value={String(draft.passLength)}
                onChange={(v) => set({ passLength: Number(v) })}
                options={lengths(PASS_LENGTHS).map((l) => ({ value: String(l), label: `${l} خانات` }))}
              />
            )}
            {!draft.samePassword && (
              <label>
                باسورد ثابت لكل الكروت (اختياري)
                <input
                  dir="ltr"
                  autoComplete="off"
                  minLength={2}
                  maxLength={7}
                  value={draft.fixedPassword}
                  onChange={(e) => set({ fixedPassword: e.target.value })}
                />
              </label>
            )}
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
              onCheckedChange={(samePassword) =>
                set({
                  samePassword,
                  fixedPassword: "",
                  userLength: samePassword ? Math.min(draft.userLength, 7) : draft.userLength,
                })
              }
            />
          </div>
          {draft.samePassword && (
            <div className="info-box" data-testid="same-password-note">
              كلمة السر هي نفسها اسم المستخدم، لذلك لا تُكتب كلمة مرور لهذه الدفعة.
            </div>
          )}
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
          {draft.firstUse && (
            <div className="info-box" data-testid="first-use-note">
              كل كرت يبدأ عدّ صلاحيته ({durationLabel(validity)}) من لحظة أول دخول به، ويُحفظ وقت البداية والانتهاء
              بالثانية. الكرت الذي لا يُستخدم حتى آخر موعد للتفعيل يتوقف.
            </div>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="button-row form-actions">
            <button className="primary-button" type="submit" disabled={own.length === 0}>
              توليد الكروت
            </button>
            <button className="secondary-button" type="button" onClick={onClose}>
              إلغاء
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
