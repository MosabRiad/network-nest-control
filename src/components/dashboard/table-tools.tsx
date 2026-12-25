import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Columns3 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DEFAULT_TABLE_PREFS,
  PAGE_SIZE,
  hiddenColumns,
  pageOf,
  readTablePrefs,
  toggleColumn,
  type TablePrefs,
} from "./rules";

const KEY = "karty-table:";

/**
 * Which columns the table that follows it shows, kept in this browser per table. It reads the
 * table's own headings, so a table needs no column list of its own. Rows are always compact.
 */
export function TableTools({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [prefs, setPrefs] = useState<TablePrefs>(DEFAULT_TABLE_PREFS);
  useEffect(() => setPrefs(readTablePrefs(localStorage.getItem(KEY + name))), [name]);
  // Headings change with the open tab or the account's role: they are read when the heading
  // row itself changes, not on every refresh of the rows.
  useEffect(() => {
    const table = ref.current?.nextElementSibling;
    const head = table?.querySelector("thead");
    if (!head) return;
    const read = () => {
      const next = Array.from(head.querySelectorAll("th"), (cell) => cell.textContent?.trim() ?? "");
      setHeaders((old) => (old.join("\n") === next.join("\n") ? old : next));
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [name]);
  const save = (next: TablePrefs) => {
    setPrefs(next);
    localStorage.setItem(KEY + name, JSON.stringify(next));
  };
  const hidden = hiddenColumns(headers, prefs.hidden);
  const choices = headers.filter((h) => h !== "" && h !== "إجراءات");
  const scope = `.table-tools[data-table="${name}"] + .table-scroll`;
  return (
    <div ref={ref} className="table-tools" data-table={name}>
      {hidden.length > 0 && (
        <style>{`${hidden.map((i) => `${scope} :is(th, td):nth-child(${i})`).join(",")}{display:none}`}</style>
      )}
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <button type="button" className="tool-button" disabled={choices.length === 0}>
            <Columns3 size={15} />
            الأعمدة
            {hidden.length > 0 && <b dir="ltr">{choices.length - hidden.length}/{choices.length}</b>}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="action-menu">
          <DropdownMenuLabel>الأعمدة الظاهرة</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {choices.map((h) => (
            <DropdownMenuCheckboxItem
              key={h}
              checked={!prefs.hidden.includes(h)}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={() => save(toggleColumn(prefs, h, choices))}
            >
              {h}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** One page of a long list; `resetKey` (the filters) sends it back to the first page. */
export function usePaged<T>(rows: T[], resetKey: string) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  return { ...pageOf(rows, page), total: rows.length, setPage };
}

/** Page buttons under a table; nothing when everything fits one page. */
export function Pager({
  page,
  pages,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (pages <= 1) return null;
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(total, page * PAGE_SIZE);
  return (
    <nav className="pager" aria-label="صفحات الجدول">
      <button type="button" className="tool-button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronRight size={15} />
        السابق
      </button>
      <span dir="ltr">
        {first.toLocaleString("en-US")}–{last.toLocaleString("en-US")} / {total.toLocaleString("en-US")}
      </span>
      <span>
        صفحة <b dir="ltr">{page}</b> من <b dir="ltr">{pages}</b>
      </span>
      <button type="button" className="tool-button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        التالي
        <ChevronLeft size={15} />
      </button>
    </nav>
  );
}
