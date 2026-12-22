import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowRight, Palette, Printer, Ticket } from "lucide-react";
import { DesignCard } from "./card-design";
import {
  SHEET,
  cardFace,
  cardState,
  defaultDesign,
  isoToday,
  sheetLayout,
  sheetPages,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { EmptyState, FormSelect } from "./ui";

const n = (value: number) => value.toLocaleString("en-US");
/** Width of an A4 sheet on screen (CSS millimetres are 96/25.4 pixels). */
const SHEET_PIXELS = (SHEET.width * 96) / 25.4;

export function PrintPage() {
  const { batch: asked, design: askedDesign, show } = useSearch({ from: "/print" });
  const navigate = useNavigate({ from: "/print" });
  const { batches, cards, designs, packages, managers } = useDemo();
  const batch = batches.find((b) => b.id === asked);

  // The sheet is drawn at its real size and only shrunk on screen to fit a narrow window.
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setZoom(Math.min(1, el.clientWidth / SHEET_PIXELS));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [batch?.id]);

  if (!batch) {
    return (
      <DashboardShell title="طباعة الكروت">
        <section className="panel">
          <EmptyState
            icon={Ticket}
            title="اختر دفعة لطباعتها"
            text="افتح صفحة الكروت واضغط «طباعة» بجانب الدفعة التي تريدها."
          >
            <Link to="/cards" search={{}} className="primary-button">
              صفحة الكروت
            </Link>
          </EmptyState>
        </section>
      </DashboardShell>
    );
  }

  const today = isoToday();
  const own = designs.filter((d) => d.managerId === batch.managerId);
  const basic = { ...defaultDesign(batch.managerId), name: "التصميم الأساسي" };
  const design = (askedDesign === 0 ? undefined : own.find((d) => d.id === askedDesign) ?? own[0]) ?? basic;
  const onlyNew = show !== "all";
  const list = cards
    .filter((c) => c.batchId === batch.id && (!onlyNew || cardState(c, today) === "new"))
    .sort((a, b) => a.id - b.id);
  const pkg = packages.find((p) => p.id === batch.packageId);
  const network = managers.find((m) => m.id === batch.managerId)?.network ?? "";
  const { columns, perPage } = sheetLayout(design);
  const pages = sheetPages(list, perPage);
  const go = (patch: { design?: number; show?: string }) =>
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
    });

  return (
    <DashboardShell title="طباعة الكروت">
      <div className="no-print">
        <Link to="/cards" search={{ batch: batch.id }} className="back-link">
          <ArrowRight size={14} />
          {batch.name}
        </Link>
        <PageHeading
          title={`طباعة «${batch.name}»`}
          description="اختر التصميم ثم اضغط طباعة. في نافذة الطابعة اختر ورق A4 وهوامش «بلا» ومقياس 100%."
        >
          <Link to="/designs" search={{}} className="secondary-button">
            <Palette size={16} />
            التصميمات
          </Link>
          <button
            className="primary-button"
            disabled={list.length === 0}
            onClick={() => window.print()}
          >
            <Printer size={17} />
            طباعة
          </button>
        </PageHeading>
        <section className="panel print-options">
          <div className="form-grid">
            <FormSelect
              label="التصميم"
              value={String(design.id)}
              onChange={(v) => go({ design: Number(v) })}
              options={[
                ...own.map((d) => ({ value: String(d.id), label: d.name })),
                { value: "0", label: basic.name },
              ]}
            />
            <FormSelect
              label="الكروت المطبوعة"
              value={onlyNew ? "new" : "all"}
              onChange={(v) => go({ show: v })}
              options={[
                { value: "new", label: "الكروت الجديدة فقط" },
                { value: "all", label: "كل كروت الدفعة" },
              ]}
            />
          </div>
          <p className="table-count" data-testid="print-summary">
            {n(list.length)} كرت على {n(pages.length)} ورقة A4 · {n(perPage)} كرت في الورقة
          </p>
        </section>
      </div>
      <div className="sheet-frame" ref={frame}>
        {list.length === 0 && (
          <section className="panel no-print">
            <EmptyState
              icon={Ticket}
              title="لا توجد كروت جديدة في هذه الدفعة"
              text="كل كروتها استُخدمت أو أُوقفت أو انتهت. اختر «كل كروت الدفعة» لطباعتها كلها."
            />
          </section>
        )}
        <div className="sheet" style={{ zoom }}>
          {pages.map((page, i) => (
            <div
              className="sheet-page"
              key={page[0]?.id ?? i}
              aria-label={`ورقة ${i + 1}`}
              role="group"
              style={{
                padding: `${SHEET.margin}mm`,
                gap: `${SHEET.gap}mm`,
                gridTemplateColumns: `repeat(${columns}, ${design.width}mm)`,
                gridAutoRows: `${design.height}mm`,
              }}
            >
              {page.map((card) => (
                <DesignCard
                  key={card.id}
                  design={design}
                  face={cardFace(card, batch.price, pkg, network, design.currency)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
