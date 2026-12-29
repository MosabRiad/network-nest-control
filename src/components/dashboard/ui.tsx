import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { CalendarDays, Check, Clock, Copy, RefreshCw, Router, type LucideIcon } from "lucide-react";
import { createPortal } from "react-dom";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQueryClient } from "@tanstack/react-query";
import { bootQuery } from "@/lib/boot";
import { useDemo } from "./store";
import {
  DURATION_UNITS,
  UNIT_LABEL,
  UNIT_MINUTES,
  expiryMs,
  fromZone,
  isoNow,
  remainingLabel,
  splitDuration,
  toZone,
  tunnelLabel,
  type DurationUnit,
  type RadiusStatus,
  type Server,
} from "./rules";

export type Tone = "success" | "warning" | "danger" | "neutral";

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`status-badge ${tone}`}>
      <span />
      {children}
    </span>
  );
}

const radiusTone: Record<RadiusStatus["state"], Tone> = {
  running: "success",
  full: "warning",
  expired: "danger",
  suspended: "danger",
};

export function RadiusBadge({ status }: { status: RadiusStatus }) {
  return <Badge tone={radiusTone[status.state]}>{status.label}</Badge>;
}

export function Meter({ value, label }: { value: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  const tone = clamped >= 90 ? "bad" : clamped >= 70 ? "warn" : "";
  return (
    <div
      className={`meter ${tone}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ width: `${clamped}%` }} />
    </div>
  );
}

export type KpiTone = "teal" | "blue" | "violet" | "orange" | "pink" | "green" | "red" | "slate";

/** Decorative circuitry, not a chart or a reading from the server. */
export function CardArtwork({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="card-artwork" aria-hidden="true">
      <svg className="artwork-circuit" viewBox="0 0 180 120" fill="none">
        <g stroke="currentColor" strokeWidth="1">
          <path d="M0 28h28l16 16h28M0 94h36l18-18h18M108 44h22l16-16h34M108 76h28l18 18h26M90 0v22M90 98v22" />
          <circle cx="90" cy="60" r="37" /><circle cx="90" cy="60" r="48" strokeDasharray="3 8" />
          <circle cx="28" cy="28" r="3" /><circle cx="36" cy="94" r="3" />
          <circle cx="146" cy="28" r="3" /><circle cx="154" cy="94" r="3" />
        </g>
      </svg>
      <Icon className="artwork-symbol" size={46} strokeWidth={1.3} />
    </span>
  );
}

export function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  tone = "teal",
  wording = false,
}: {
  label: string;
  value: string;
  hint?: string;
  /** The value is words ("12 يوم و5 ساعة"), not a number: it reads right to left and may wrap. */
  wording?: boolean;
  icon: LucideIcon;
  tone?: KpiTone;
}) {
  return (
    <div className={`kpi-card kpi-${tone}`}>
      <CardArtwork icon={Icon} />
      <span className={`icon-tile ${tone}`}>
        <Icon size={20} />
      </span>
      <div>
        <strong dir={wording ? "rtl" : "ltr"} className={wording ? "kpi-words" : undefined}>
          {value}
        </strong>
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
    </div>
  );
}

export function FormSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="form-field">
      <span>{label}</span>
      <Select value={value} onValueChange={onChange} dir="rtl">
        <SelectTrigger className="form-select" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      className="primary-button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
      }}
    >
      {state === "done" ? <Check size={16} /> : <Copy size={16} />}
      {state === "done"
        ? "تم النسخ"
        : state === "failed"
          ? "تعذّر النسخ — حدّد النص يدوياً"
          : label}
    </button>
  );
}

export function PingValue({ ping }: { ping: number | null }) {
  if (ping === null) return <span className="text-danger">Timeout</span>;
  return (
    <span className={ping > 120 ? "text-warning" : "text-success"} dir="ltr">
      {ping}ms
    </span>
  );
}

export function LossValue({ loss }: { loss: number }) {
  return (
    <span className={loss === 0 ? "text-success" : "text-danger"} dir="ltr">
      {loss}%
    </span>
  );
}

/** One router's own readings. Used wherever a manager's servers are listed separately. */
export function ServerCard({ server, children }: { server: Server; children?: ReactNode }) {
  const connected = server.ping !== null && server.state !== "موقوف";
  return (
    <section className="panel server-card" data-connection={connected ? "online" : "offline"}>
      <CardArtwork icon={Router} />
      <div className="server-card-head">
        <div>
          <h2 dir="ltr">{server.name}</h2>
          <p dir="ltr">
            #{server.id} · {server.ip}
          </p>
        </div>
        <TunnelBadge server={server} />
      </div>
      <dl className="stat-row">
        <div>
          <dt>المشتركون</dt>
          <dd>{server.subscribers.toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt>النشطون</dt>
          <dd>{server.activeSubscribers.toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt>الأونلاين</dt>
          <dd>{server.online.toLocaleString("en-US")}</dd>
        </div>
      </dl>
      {/* Shown only when the router reported them: a zero that was never read is not a reading. */}
      {(server.cpu > 0 || server.ram > 0) && (
        <>
          <div className="meter-line">
            <span>المعالج</span>
            <Meter value={server.cpu} label={`معالج ${server.name}`} />
            <b dir="ltr">{server.cpu}%</b>
          </div>
          <div className="meter-line">
            <span>الذاكرة</span>
            <Meter value={server.ram} label={`ذاكرة ${server.name}`} />
            <b dir="ltr">{server.ram}%</b>
          </div>
        </>
      )}
      <div className="server-card-foot">
        <span dir="ltr">
          RouterOS {server.routeros} · {tunnelLabel(server.tunnel)} · {server.model}
        </span>
        <span>
          Ping <PingValue ping={server.ping} />
        </span>
      </div>
      {children}
    </section>
  );
}

export type TabDot = "success" | "info" | "warning" | "danger";

export type TabItem<T extends string> = {
  value: T;
  label: string;
  count?: number;
  icon?: LucideIcon;
  dot?: TabDot;
};

/** One row of tabs with a line that slides under the open one. */
export function Tabs<T extends string>({
  label,
  value,
  onChange,
  items,
  className = "",
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: TabItem<T>[];
  className?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState<{ left: number; width: number } | null>(null);
  const shape = items.map((item) => `${item.label}${item.count ?? ""}`).join("|");
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const place = () => {
      const open = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (open) setInk({ left: open.offsetLeft, width: open.offsetWidth });
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [value, shape]);
  return (
    <div
      className={`tabs ${ink ? "has-ink" : ""} ${className}`}
      role="group"
      aria-label={label}
      ref={bar}
    >
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          className="tab"
          data-value={item.value}
          data-tone={item.dot ?? "primary"}
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.dot && <span className={`tab-dot tab-dot-${item.dot}`} aria-hidden="true" />}
          {item.icon && <item.icon size={15} />}
          <span className="tab-label">{item.label}</span>
          {item.count !== undefined && <b>{item.count.toLocaleString("en-US")}</b>}
        </button>
      ))}
      {ink && <i className="tab-ink" style={{ left: ink.left, width: ink.width }} />}
    </div>
  );
}

/** What a page shows instead of an empty table: what belongs here and how to start. */
export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={26} />
      </span>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {children && <div className="button-row">{children}</div>}
    </div>
  );
}

/**
 * A number box that can be emptied and retyped: it keeps what was typed and reports a
 * number only when there is one. Whole numbers unless `step` says otherwise.
 */
export function NumberInput({
  value,
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const whole = rest.step === undefined || Number.isInteger(Number(rest.step));
  const read = (raw: string) => (whole ? Math.floor(Number(raw)) : Number(raw));
  // A value changed from outside (another field, a reset) replaces what was typed.
  useEffect(() => {
    setText((typed) => (typed.trim() !== "" && read(typed) === value ? typed : String(value)));
    // `read` only depends on `whole`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, whole]);
  return (
    <input
      {...rest}
      type="number"
      inputMode={whole ? "numeric" : "decimal"}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (raw.trim() !== "" && Number.isFinite(Number(raw))) onChange(read(raw));
      }}
      onBlur={(e) => {
        if (text.trim() === "") setText(String(value));
        rest.onBlur?.(e);
      }}
    />
  );
}

export function RouterRefresh() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <div className="router-refresh">
      <button
        className="secondary-button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
          } finally {
            setBusy(false);
          }
        }}
      >
        <RefreshCw size={15} />
        {busy ? "جارٍ الفحص…" : "تحديث الاتصال والمتصلين"}
      </button>
    </div>
  );
}

export function TunnelBadge({ server }: { server: Server }) {
  const up = server.ping !== null && server.state !== "موقوف";
  return <Badge tone={up ? "success" : "danger"}>{up ? "Up · متصل" : "Down · غير متصل"}</Badge>;
}

/** A length of time as a number and its unit (minute, hour, day or month); reports minutes. */
export function DurationInput({
  label,
  value,
  onChange,
  min = 0,
}: {
  label: string;
  /** Minutes. */
  value: number;
  onChange: (minutes: number) => void;
  min?: number;
}) {
  const [unit, setUnit] = useState<DurationUnit>(() =>
    value === 0 ? "hour" : splitDuration(value).unit,
  );
  // A value that the shown unit cannot express (set from outside) picks the unit that can.
  const shown = value % UNIT_MINUTES[unit] === 0 ? unit : splitDuration(value).unit;
  return (
    <div className="form-field duration-field">
      <span>{label}</span>
      <div className="duration-row">
        <NumberInput
          required
          min={min}
          dir="ltr"
          aria-label={label}
          value={value / UNIT_MINUTES[shown]}
          onChange={(n) => onChange(n * UNIT_MINUTES[shown])}
        />
        <Select
          value={shown}
          dir="rtl"
          onValueChange={(next) => {
            const picked = DURATION_UNITS.find((u) => u === next) ?? "hour";
            setUnit(picked);
            onChange((value / UNIT_MINUTES[shown]) * UNIT_MINUTES[picked]);
          }}
        >
          <SelectTrigger className="form-select" aria-label={`وحدة ${label}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DURATION_UNITS.map((u) => (
              <SelectItem key={u} value={u}>
                {UNIT_LABEL[u]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

const QUICK_ENDS: [label: string, minutes: number][] = [
  ["+ ساعة", 60],
  ["+ يوم", 1440],
  ["+ أسبوع", 10_080],
  ["+ شهر", 43_200],
];

/**
 * The date and time an account ends, typed on the platform's own clock: a day, a time, quick
 * steps that push the end further, and how long is left until it.
 */
export function ExpiryInput({
  label,
  value,
  onChange,
}: {
  /** Names the two boxes for screen readers: "تاريخ الانتهاء". */
  label: string;
  value: string;
  onChange: (expiresAt: string) => void;
}) {
  const { settings } = useDemo();
  const [day = "", clock = "00:00"] = toZone(value, settings.timezone).split("T");
  const set = (nextDay: string, nextClock: string) => {
    if (nextDay && nextClock) onChange(fromZone(`${nextDay}T${nextClock}`, settings.timezone));
  };
  const now = isoNow();
  const left = remainingLabel(value, now);
  return (
    <div className="expiry-box">
      <div className="expiry-fields">
        <span className="expiry-part">
          <CalendarDays size={16} />
          <input
            required
            type="date"
            lang="en-GB"
            dir="ltr"
            aria-label={`${label} — اليوم`}
            value={day}
            onChange={(e) => set(e.target.value, clock)}
          />
        </span>
        <span className="expiry-part">
          <Clock size={16} />
          <input
            required
            type="time"
            lang="en-GB"
            dir="ltr"
            aria-label={`${label} — الساعة`}
            value={clock}
            onChange={(e) => set(day, e.target.value)}
          />
        </span>
      </div>
      <div className="expiry-steps" role="group" aria-label={`تمديد ${label}`}>
        {QUICK_ENDS.map(([text, minutes]) => (
          <button
            key={text}
            type="button"
            onClick={() =>
              // An end that already passed is pushed from now, not from the past.
              onChange(
                new Date(Math.max(expiryMs(value), Date.now()) + minutes * 60_000)
                  .toISOString()
                  .slice(0, 16),
              )
            }
          >
            {text}
          </button>
        ))}
      </div>
      <small className={`expiry-left ${left === "انتهى" ? "ended" : ""}`} data-testid="expiry-left">
        {left === "انتهى" ? "هذا الموعد مضى" : `بعد ${left}`} · بتوقيت{" "}
        <span dir="ltr">{settings.timezone}</span>
      </small>
    </div>
  );
}

const DONE_EVENT = "karty-done";
type Done = { title: string; text: string };

/** Shows the "done" card: a file was saved, or another long action finished. */
export function notifyDone(title: string, text: string) {
  window.dispatchEvent(new CustomEvent<Done>(DONE_EVENT, { detail: { title, text } }));
}

/** Hands a file to the browser and confirms it with the "done" card. */
export function saveFile(name: string, file: Blob) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser starts the download first; freeing the address at once can cancel it.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  notifyDone("تم التنزيل بنجاح", name);
}

/** The card `notifyDone` opens; it closes by itself or on a click. Rendered once by the shell. */
export function DoneCard() {
  const [done, setDone] = useState<Done | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (event: Event) => {
      setDone((event as CustomEvent<Done>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setDone(null), 3200);
    };
    window.addEventListener(DONE_EVENT, show);
    return () => {
      window.removeEventListener(DONE_EVENT, show);
      clearTimeout(timer);
    };
  }, []);
  if (!done) return null;
  return createPortal(
    <div className="done-layer" dir="rtl">
      <button type="button" className="done-card" role="status" onClick={() => setDone(null)}>
        <span className="done-check" aria-hidden="true">
          <Check size={34} strokeWidth={3} />
        </span>
        <strong>{done.title}</strong>
        <span dir="auto">{done.text}</span>
      </button>
    </div>,
    document.body,
  );
}
