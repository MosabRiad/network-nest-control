import { useEffect, useRef, useState } from "react";
import { Columns3, Rows3, Rows4 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DEFAULT_TABLE_PREFS, hiddenColumns, readTablePrefs, toggleColumn, type TablePrefs } from "./rules";

const KEY = "karty-table:";

/**
 * Columns and row density of the table that follows it, kept in this browser per table.
 * It reads the table's own headings, so a table needs no column list of its own.
 */
export function TableTools({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [prefs, setPrefs] = useState<TablePrefs>(DEFAULT_TABLE_PREFS);
  useEffect(() => setPrefs(readTablePrefs(localStorage.getItem(KEY + name))), [name]);
  // Headings change with the open tab or the account's role, so they are read after each draw.
  useEffect(() => {
    const cells = ref.current?.nextElementSibling?.querySelectorAll("thead th") ?? [];
    const next = Array.from(cells, (cell) => cell.textContent?.trim() ?? "");
    setHeaders((old) => (old.join("\n") === next.join("\n") ? old : next));
  });
  const save = (next: TablePrefs) => {
    setPrefs(next);
    localStorage.setItem(KEY + name, JSON.stringify(next));
  };
  const hidden = hiddenColumns(headers, prefs.hidden);
  const choices = headers.filter((h) => h !== "" && h !== "إجراءات");
  const scope = `.table-tools[data-table="${name}"] + .table-scroll`;
  return (
    <div ref={ref} className="table-tools" data-table={name} data-density={prefs.compact ? "compact" : "comfortable"}>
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
      <button
        type="button"
        className="tool-button"
        aria-pressed={prefs.compact}
        onClick={() => save({ ...prefs, compact: !prefs.compact })}
      >
        {prefs.compact ? <Rows4 size={15} /> : <Rows3 size={15} />}
        عرض مضغوط
      </button>
    </div>
  );
}
