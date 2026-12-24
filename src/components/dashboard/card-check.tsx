import { useState } from "react";
import { ScanSearch } from "lucide-react";
import {
  accountLeft,
  CARD_STATE_LABEL,
  cardState,
  connectionTimeLabel,
  expiryLabel,
  formatBytes,
  isoNow,
  leftLabel,
  momentLabel,
  speedLabel,
  timeLabel,
  timeLeft,
  type CardState,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { Badge, EmptyState, type Tone } from "./ui";

const stateTone: Record<CardState, Tone> = {
  new: "neutral",
  used: "success",
  expired: "danger",
  suspended: "warning",
};

/** Everything the panel knows about one card, found by its number. */
export function CardCheckPage() {
  const { cards, packages, batches, servers, settings } = useDemo();
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState("");
  const card = asked ? cards.find((c) => c.username.toLowerCase() === asked) : undefined;
  const pkg = card ? packages.find((p) => p.id === card.packageId) : undefined;
  const now = isoNow();
  const state = card ? cardState(card, now) : null;
  const left = card ? timeLeft(pkg, card.usedSeconds) : null;
  const moment = (stamp: string | null | undefined) =>
    stamp ? momentLabel(stamp, settings.timezone) : "—";
  return (
    <DashboardShell title="فحص البطاقة">
      <PageHeading
        title="فحص البطاقة"
        description="اكتب رقم البطاقة (اسم المستخدم) لعرض كل بياناتها في مكان واحد."
      />
      <section className="panel">
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            setAsked(typed.trim().toLowerCase());
          }}
        >
          <label>
            رقم البطاقة
            <input
              required
              dir="ltr"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <button className="primary-button" type="submit">
            <ScanSearch size={17} />
            فحص
          </button>
        </form>
        {asked && !card && (
          <p className="form-error" role="alert">
            لا توجد بطاقة بهذا الرقم في شبكتك.
          </p>
        )}
        {!asked && (
          <EmptyState
            icon={ScanSearch}
            title="افحص أي بطاقة"
            text="تظهر هنا حالة البطاقة، أول دخول وآخر دخول، بداية الصلاحية ونهايتها، المتبقي، الاستهلاك والجهاز."
          />
        )}
        {card && state && (
          <dl className="detail-grid" data-testid="card-details">
            <dt>الحالة</dt>
            <dd>
              <Badge tone={stateTone[state]}>{CARD_STATE_LABEL[state]}</Badge>{" "}
              {card.onlineServerId !== null && <Badge tone="success">متصل الآن</Badge>}
            </dd>
            <dt>اسم المستخدم</dt>
            <dd dir="ltr">{card.username}</dd>
            <dt>كلمة المرور</dt>
            <dd dir="ltr">{card.password}</dd>
            <dt>الدفعة</dt>
            <dd>{batches.find((b) => b.id === card.batchId)?.name ?? "—"}</dd>
            <dt>الباقة</dt>
            <dd>
              {pkg
                ? `${pkg.name} — ${speedLabel(pkg)} — ${timeLabel(pkg.timeMinutes)}`
                : "—"}
            </dd>
            <dt>أول دخول</dt>
            <dd dir="ltr">{moment(card.startedAt ?? card.firstUsedAt)}</dd>
            <dt>آخر دخول</dt>
            <dd dir="ltr">{moment(card.lastLoginAt)}</dd>
            <dt>{card.firstUse && !card.startedAt ? "آخر موعد للتفعيل" : "انتهاء الصلاحية"}</dt>
            <dd dir="ltr">{expiryLabel(card.expiresAt, settings.timezone)}</dd>
            <dt>وقت الاتصال المستخدم</dt>
            <dd>{connectionTimeLabel(card.usedSeconds)}</dd>
            <dt>المتبقي من وقت الاتصال</dt>
            <dd>{left === null ? "بلا حد" : connectionTimeLabel(left)}</dd>
            <dt>المتبقي حتى التوقف</dt>
            <dd>{state === "expired" ? "انتهى" : leftLabel(accountLeft(card, pkg, now))}</dd>
            <dt>البيانات المستهلكة</dt>
            <dd dir="ltr">{formatBytes(card.usedBytes)}</dd>
            <dt>الجهاز (الماك)</dt>
            <dd dir="ltr">{card.mac || card.lastMac || "—"}</dd>
            <dt>الجلسة الحالية</dt>
            <dd dir="ltr">
              {card.onlineServerId === null
                ? "غير متصل"
                : `${servers.find((s) => s.id === card.onlineServerId)?.name ?? "—"} · ${card.ip || "—"}`}
            </dd>
          </dl>
        )}
      </section>
    </DashboardShell>
  );
}
