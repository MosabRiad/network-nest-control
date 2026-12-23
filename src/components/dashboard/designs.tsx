import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowRight, Check, ImagePlus, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { DesignCard, shrinkImage } from "./card-design";
import {
  NOT_IN_PLAN,
  DESIGN_FIELDS,
  DESIGN_FIELD_LABEL,
  DESIGN_SIZES,
  MIN_CARD,
  cardFace,
  defaultDesign,
  fitCardSize,
  sheetLayout,
  sheetSize,
  type CardDesign,
  type DesignField,
  type FieldLayout,
  type SheetSettings,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { EmptyState, FormSelect, NumberInput } from "./ui";

const SAMPLE_CARD = { username: "48213907", password: "5172" };
const SAMPLE_PACKAGE = { name: "كرت ساعتين", timeMinutes: 120, validMinutes: 10_080, price: 2 };

/** A small drawing of the printed sheet: where each card lands. */
function SheetPreview({ design }: { design: Pick<CardDesign, "width" | "height" | "sheet"> }) {
  const page = sheetSize(design.sheet);
  const { columns, rows } = sheetLayout(design);
  const { gap, margin, cutLines } = design.sheet;
  const left = (page.width - (columns * design.width + (columns - 1) * gap)) / 2;
  return (
    <svg
      className="sheet-preview"
      viewBox={`0 0 ${page.width} ${page.height}`}
      role="img"
      aria-label={`ورقة A4 عليها ${columns} عمود و${rows} صف`}
    >
      <rect width={page.width} height={page.height} className="sheet-preview-page" />
      {Array.from({ length: columns * rows }, (_, i) => (
        <rect
          key={i}
          x={left + (i % columns) * (design.width + gap)}
          y={margin + Math.floor(i / columns) * (design.height + gap)}
          width={design.width}
          height={design.height}
          className={`sheet-preview-card ${cutLines ? "is-cut" : ""}`}
        />
      ))}
    </svg>
  );
}

/** The words a design is shown with before real cards are printed on it. */
function useSampleFace(design: Pick<CardDesign, "managerId" | "currency">) {
  const { managers, packages } = useDemo();
  const pkg = packages.find((p) => p.managerId === design.managerId) ?? SAMPLE_PACKAGE;
  const network = managers.find((m) => m.id === design.managerId)?.network ?? "اسم الشبكة";
  return cardFace(SAMPLE_CARD, pkg.price, pkg, network, design.currency);
}

function DesignTile({
  design,
  network,
  onRemove,
}: {
  design: CardDesign;
  network: string | null;
  onRemove: () => void;
}) {
  const face = useSampleFace(design);
  const { perPage } = sheetLayout(design);
  return (
    <article className="design-tile">
      <div className="design-tile-art">
        <DesignCard design={design} face={face} />
      </div>
      <div className="design-tile-body">
        <strong>{design.name}</strong>
        <small>
          <span dir="ltr">
            {design.width} × {design.height}
          </span>{" "}
          مم · {perPage} كرت في الورقة
        </small>
        <small>
          {network ? `${network} · ` : ""}أنشأه <span dir="ltr">{design.createdBy}</span>
        </small>
      </div>
      <div className="row-actions">
        <Link to="/designs" search={{ edit: String(design.id) }} className="text-link">
          <Pencil size={14} />
          تعديل
        </Link>
        <button
          className="text-link text-danger"
          aria-label={`حذف ${design.name}`}
          onClick={onRemove}
        >
          <Trash2 size={14} />
          حذف
        </button>
      </div>
    </article>
  );
}

export function DesignsPage() {
  const store = useDemo();
  const { designs, managers, session } = store;
  const { edit } = useSearch({ from: "/designs" });
  const navigate = useNavigate({ from: "/designs" });
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const own = ownerView ? managers[0] : undefined;
  const [network, setNetwork] = useState("all");
  const [removing, setRemoving] = useState<CardDesign | null>(null);
  const scope = own?.id ?? (network === "all" ? undefined : Number(network));
  const shown = designs.filter((d) => scope === undefined || d.managerId === scope);
  const editing =
    edit === "new"
      ? defaultDesign(scope ?? managers[0]?.id ?? 0)
      : designs.find((d) => String(d.id) === edit);

  if (!store.can("designs")) return <DashboardShell title="التصميمات"><p className="info-box">{NOT_IN_PLAN}</p></DashboardShell>;

  if (editing && managers.length > 0) {
    return (
      <DashboardShell title="التصميمات">
        <DesignEditor
          key={edit}
          start={editing}
          onDone={() => void navigate({ to: ".", search: {} })}
        />
      </DashboardShell>
    );
  }

  const add = (
    <Link
      to="/designs"
      search={{ edit: "new" }}
      className="primary-button"
      disabled={managers.length === 0}
    >
      <Plus size={17} />
      إضافة تصميم
    </Link>
  );
  return (
    <DashboardShell title="التصميمات">
      <PageHeading
        title="التصميمات"
        description="شكل الكرت المطبوع: المقاس والخلفية ومكان اسم المستخدم وكلمة المرور والسعر."
      >
        {add}
      </PageHeading>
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
            <p className="table-count">اجمالي النتائج ({shown.length}) تصميم</p>
            <div className="design-grid">
              {shown.map((d) => (
                <DesignTile
                  key={d.id}
                  design={d}
                  network={
                    ownerView ? null : (managers.find((m) => m.id === d.managerId)?.network ?? "—")
                  }
                  onRemove={() => setRemoving(d)}
                />
              ))}
            </div>
          </>
        )}
        {shown.length === 0 && (
          <EmptyState
            icon={Palette}
            title="لا توجد تصميمات بعد"
            text="اختر مقاس الكرت، ارفع صورة الخلفية إن أردت، ثم اسحب كل قيمة إلى مكانها. بعدها اطبع أي دفعة كروت بهذا التصميم."
          >
            {add}
          </EmptyState>
        )}
      </section>
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>حذف تصميم «{removing?.name}»</DialogTitle>
          <DialogDescription>
            يُحذف التصميم وصورته. الكروت نفسها لا تتأثر وتبقى تعمل، ويمكن طباعتها بتصميم آخر.
          </DialogDescription>
          <div className="button-row">
            <button
              className="danger-button primary-button"
              onClick={() => {
                if (removing) store.removeDesign(removing.id);
                setRemoving(null);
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
    </DashboardShell>
  );
}

function DesignEditor({ start, onDone }: { start: CardDesign; onDone: () => void }) {
  const { managers, session, saveDesign } = useDemo();
  const ownerView = session.user?.role === "manager" || session.label !== null;
  const [draft, setDraft] = useState(start);
  const [picked, setPicked] = useState<DesignField>("username");
  const [error, setError] = useState<string | null>(null);
  const face = useSampleFace(draft);
  const set = (patch: Partial<CardDesign>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(null);
  };
  const setField = (field: DesignField, patch: Partial<FieldLayout>) =>
    setDraft((d) => ({ ...d, fields: { ...d.fields, [field]: { ...d.fields[field], ...patch } } }));
  const size =
    DESIGN_SIZES.find((s) => s.width === draft.width && s.height === draft.height)?.id ?? "custom";
  const [custom, setCustom] = useState(size === "custom");
  const { columns, rows, perPage } = sheetLayout(draft);
  const fresh = start.id === 0;
  const byCount = draft.sheet.columns > 0 && draft.sheet.rows > 0;
  // With a chosen count the card takes the largest size that fills the sheet.
  const setSheet = (patch: Partial<SheetSettings>) => {
    const sheet = { ...draft.sheet, ...patch };
    const counted = sheet.columns > 0 && sheet.rows > 0;
    const fit = fitCardSize(sheet);
    set({
      sheet,
      ...(counted
        ? {
            width: Math.max(MIN_CARD.width, fit.width),
            height: Math.max(MIN_CARD.height, fit.height),
          }
        : {}),
    });
  };
  return (
    <>
      <Link to="/designs" search={{}} className="back-link">
        <ArrowRight size={14} />
        كل التصميمات
      </Link>
      <PageHeading
        title={fresh ? "تصميم جديد" : `تعديل «${start.name}»`}
        description="اسحب كل قيمة على الكرت إلى مكانها، أو اخترها وحرّكها بأسهم لوحة المفاتيح."
      />
      <form
        className="design-editor"
        onSubmit={(e) => {
          e.preventDefault();
          const problem = saveDesign(draft);
          if (problem) setError(problem);
          else onDone();
        }}
      >
        <section className="panel design-stage">
          <DesignCard
            design={draft}
            face={face}
            edit={{
              picked,
              onPick: setPicked,
              onMove: (field, x, y) => setField(field, { x, y }),
            }}
          />
          <p className="design-stage-note">
            <span dir="ltr">
              {draft.width} × {draft.height}
            </span>{" "}
            مم · {perPage > 0 ? `${columns} × ${rows} = ${perPage} كرت في ورقة A4` : "أكبر من ورقة A4"}
          </p>
          <SheetPreview design={draft} />
        </section>
        <section className="panel edit-form design-controls">
          <div className="form-grid">
            <label>
              اسم التصميم
              <input
                required
                maxLength={60}
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
            {!ownerView && (
              <FormSelect
                label="تابع إلى (الشبكة)"
                value={String(draft.managerId)}
                onChange={(v) => set({ managerId: Number(v) })}
                options={managers.map((m) => ({ value: String(m.id), label: m.network }))}
              />
            )}
            <FormSelect
              label="ترتيب الكروت في الورقة"
              value={byCount ? "count" : "size"}
              onChange={(v) =>
                setSheet(v === "count" ? { columns: Math.max(1, columns), rows: Math.max(1, rows) } : { columns: 0, rows: 0 })
              }
              options={[
                { value: "size", label: "حسب مقاس الكرت (تلقائي)" },
                { value: "count", label: "أحدد عدد الأعمدة والصفوف" },
              ]}
            />
            {byCount && (
              <>
                <label>
                  عدد الأعمدة (أفقي)
                  <NumberInput
                    required
                    min={1}
                    max={12}
                    dir="ltr"
                    value={draft.sheet.columns}
                    onChange={(v) => setSheet({ columns: Math.min(12, Math.max(1, v)) })}
                  />
                </label>
                <label>
                  عدد الصفوف (عمودي)
                  <NumberInput
                    required
                    min={1}
                    max={30}
                    dir="ltr"
                    value={draft.sheet.rows}
                    onChange={(v) => setSheet({ rows: Math.min(30, Math.max(1, v)) })}
                  />
                </label>
              </>
            )}
            <FormSelect
              label="اتجاه الورقة"
              value={draft.sheet.landscape ? "landscape" : "portrait"}
              onChange={(v) => setSheet({ landscape: v === "landscape" })}
              options={[
                { value: "portrait", label: "عمودي" },
                { value: "landscape", label: "أفقي" },
              ]}
            />
            <label>
              هامش الورقة (مم)
              <NumberInput
                required
                min={0}
                max={30}
                dir="ltr"
                value={draft.sheet.margin}
                onChange={(v) => setSheet({ margin: Math.min(30, Math.max(0, v)) })}
              />
            </label>
            <label>
              المسافة بين الكروت (مم)
              <NumberInput
                required
                min={0}
                max={20}
                dir="ltr"
                value={draft.sheet.gap}
                onChange={(v) => setSheet({ gap: Math.min(20, Math.max(0, v)) })}
              />
            </label>
            {!byCount && (
            <FormSelect
              label="مقاس الكرت"
              value={custom ? "custom" : size}
              onChange={(v) => {
                const preset = DESIGN_SIZES.find((s) => s.id === v);
                setCustom(!preset);
                if (preset) set({ width: preset.width, height: preset.height });
              }}
              options={[
                ...DESIGN_SIZES.map((s) => ({ value: s.id, label: s.label })),
                { value: "custom", label: "مقاس آخر" },
              ]}
            />
            )}
            {custom && !byCount && (
              <>
                <label>
                  العرض (مم)
                  <NumberInput
                    required
                    min={MIN_CARD.width}
                    max={281}
                    dir="ltr"
                    value={draft.width}
                    onChange={(width) => set({ width })}
                  />
                </label>
                <label>
                  الارتفاع (مم)
                  <NumberInput
                    required
                    min={MIN_CARD.height}
                    max={281}
                    dir="ltr"
                    value={draft.height}
                    onChange={(height) => set({ height })}
                  />
                </label>
              </>
            )}
            <label>
              رمز العملة بعد السعر
              <input
                maxLength={8}
                value={draft.currency}
                onChange={(e) => set({ currency: e.target.value })}
              />
            </label>
          </div>
          <div className="switch-row">
            <span id="cut-lines-label">
              خطوط القصّ
              <small>خط متقطع رفيع حول كل كرت يسهّل قصّ الورقة.</small>
            </span>
            <Switch
              dir="ltr"
              aria-labelledby="cut-lines-label"
              checked={draft.sheet.cutLines}
              onCheckedChange={(cutLines) => setSheet({ cutLines })}
            />
          </div>
          <div className="design-background">
            <label className="color-field">
              لون الخلفية
              <input
                type="color"
                value={draft.background}
                onChange={(e) => set({ background: e.target.value })}
              />
            </label>
            <label className="secondary-button upload-button">
              <ImagePlus size={16} />
              {draft.image ? "تغيير صورة الخلفية" : "رفع صورة خلفية"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  void shrinkImage(file).then((image) => {
                    if (image) set({ image });
                    else setError("تعذّرت قراءة الصورة أو أنها كبيرة جداً. اختر صورة PNG أو JPG أصغر.");
                  });
                }}
              />
            </label>
            {draft.image && (
              <button type="button" className="text-link text-danger" onClick={() => set({ image: "" })}>
                <Trash2 size={14} />
                إزالة الصورة
              </button>
            )}
          </div>
          <div className="switch-row">
            <span id="design-labels-label">
              كتابة عناوين القيم
              <small>مثل «كلمة المرور:» و«السعر:». اسم المستخدم يُدرج تلقائياً بلا عنوان. أوقفها إذا كانت مكتوبة في صورة الخلفية.</small>
            </span>
            <Switch
              dir="ltr"
              aria-labelledby="design-labels-label"
              checked={draft.labels}
              onCheckedChange={(labels) => set({ labels })}
            />
          </div>
          <div className="design-fields" role="group" aria-label="القيم المطبوعة على الكرت">
            {DESIGN_FIELDS.map((field) => {
              const at = draft.fields[field];
              const name = DESIGN_FIELD_LABEL[field];
              return (
                <div
                  key={field}
                  className={`design-field-row ${picked === field ? "is-picked" : ""}`}
                >
                  <Switch
                    dir="ltr"
                    aria-label={`إظهار ${name}`}
                    checked={at.show}
                    disabled={field === "username"}
                    onCheckedChange={(show) => {
                      setField(field, { show });
                      setPicked(field);
                    }}
                  />
                  <button type="button" className="design-field-name" onClick={() => setPicked(field)}>
                    {name}
                  </button>
                  <input
                    type="range"
                    min={3}
                    max={40}
                    step={0.5}
                    dir="ltr"
                    aria-label={`حجم خط ${name}`}
                    disabled={!at.show}
                    value={at.size}
                    onChange={(e) => {
                      setField(field, { size: Number(e.target.value) });
                      setPicked(field);
                    }}
                  />
                  <input
                    type="color"
                    aria-label={`لون ${name}`}
                    disabled={!at.show}
                    value={at.color}
                    onChange={(e) => {
                      setField(field, { color: e.target.value });
                      setPicked(field);
                    }}
                  />
                </div>
              );
            })}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="button-row">
            <button className="primary-button" type="submit">
              <Check size={17} />
              حفظ التصميم
            </button>
            <Link to="/designs" search={{}} className="secondary-button">
              إلغاء
            </Link>
          </div>
        </section>
      </form>
    </>
  );
}
