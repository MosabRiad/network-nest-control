import { useState } from "react";
import { CalendarClock, Gauge, ScanSearch, Ticket, Wifi } from "lucide-react";
import {
  accountLeft, CARD_STATE_LABEL, cardState, connectionTimeLabel, expiryLabel,
  formatBytes, isoNow, leftLabel, momentLabel, speedLabel, timeLabel, timeLeft, type CardState,
} from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { Badge, EmptyState, RouterRefresh, type Tone } from "./ui";

const stateTone: Record<CardState, Tone> = { new: "neutral", used: "success", expired: "danger", suspended: "warning" };

export function CardCheckPage() {
  const { cards, packages, batches, servers, settings } = useDemo();
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState("");
  const card = asked ? cards.find((c) => c.username.toLowerCase() === asked) : undefined;
  const pkg = card ? packages.find((p) => p.id === card.packageId) : undefined;
  const now = isoNow();
  const state = card ? cardState(card, now) : null;
  const left = card ? timeLeft(pkg, card.usedSeconds) : null;
  const moment = (stamp: string | null | undefined) => stamp ? momentLabel(stamp, settings.timezone) : "—";
  return (
    <DashboardShell title="فحص البطاقة">
      <PageHeading title="فحص البطاقة" description="كل تفاصيل البطاقة، من أول دخول حتى نهاية الاشتراك." />
      <section className="panel card-search-panel">
        <div className="card-search-intro"><span className="icon-tile violet"><ScanSearch size={26} /></span><div><h2>ابحث عن بطاقة</h2><p>اكتب رقمها للاطّلاع على حالتها ووقتِها المتبقي</p></div></div>
        <form className="card-search-form" onSubmit={(e) => { e.preventDefault(); setAsked(typed.trim().toLowerCase()); }}>
          <label>رقم البطاقة<input required dir="ltr" autoComplete="off" placeholder="أدخل رقم البطاقة" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
          <button className="primary-button" type="submit"><ScanSearch size={17} />فحص</button>
        </form>
        {asked && !card && <p className="form-error" role="alert">لا توجد بطاقة بهذا الرقم في شبكتك.</p>}
        {!asked && <EmptyState icon={Ticket} title="تفاصيل بطاقتك في مكان واحد" text="ابحث برقم البطاقة لعرض الحساب، الصلاحية، الاستهلاك والجهاز." />}
      </section>
      {card && state && <div className="card-check-result" key={card.id} data-testid="card-details">
        <section className="panel card-result-heading">
          <div className="card-search-intro"><span className="icon-tile violet"><Ticket size={27} /></span><div><small>البطاقة</small><h2 dir="ltr">{card.username}</h2><p>{pkg?.name ?? "—"} · {batches.find((b) => b.id === card.batchId)?.name ?? "—"}</p></div></div>
          <div className="button-row"><Badge tone={stateTone[state]}>{CARD_STATE_LABEL[state]}</Badge>{card.onlineServerId !== null && <Badge tone="success">متصل الآن</Badge>}</div>
        </section>
        <RouterRefresh />
        <div className="card-detail-sections">
          <section className="panel detail-section"><h2><Ticket size={19} /> بيانات الحساب</h2><dl>
            <div><dt>اسم المستخدم</dt><dd dir="ltr">{card.username}</dd></div>
            <div><dt>كلمة المرور</dt><dd dir="ltr">{card.password}</dd></div>
            <div><dt>الدفعة</dt><dd>{batches.find((b) => b.id === card.batchId)?.name ?? "—"}</dd></div>
            <div><dt>الباقة</dt><dd>{pkg?.name ?? "—"}</dd></div>
            <div><dt>السرعة (تنزيل / رفع)</dt><dd dir="ltr">{pkg ? speedLabel(pkg) : "—"}</dd></div>
          </dl></section>
          <section className="panel detail-section"><h2><CalendarClock size={19} /> الصلاحية والدخول</h2><dl>
            <div><dt>أول دخول</dt><dd dir="ltr">{card.startedAt || card.firstUsedAt ? moment(card.startedAt ?? card.firstUsedAt) : "لم يدخل بعد"}</dd></div>
            <div><dt>آخر دخول</dt><dd dir="ltr">{moment(card.lastLoginAt)}</dd></div>
            <div><dt>بداية الصلاحية</dt><dd dir="ltr">{card.firstUse ? moment(card.startedAt) : moment(card.createdAt)}</dd></div>
            <div><dt>{card.firstUse && !card.startedAt ? "آخر موعد للتفعيل" : "انتهاء الصلاحية"}</dt><dd dir="ltr">{expiryLabel(card.expiresAt, settings.timezone)}</dd></div>
            <div className="remaining-highlight"><dt>المتبقي حتى التوقف</dt><dd>{state === "expired" ? "انتهى" : leftLabel(accountLeft(card, pkg, now))}</dd></div>
          </dl></section>
          <section className="panel detail-section"><h2><Gauge size={19} /> الوقت والاستهلاك</h2><dl>
            <div><dt>وقت الباقة</dt><dd>{pkg ? timeLabel(pkg.timeMinutes) : "—"}</dd></div>
            <div><dt>وقت الاتصال المستخدم</dt><dd>{connectionTimeLabel(card.usedSeconds)}</dd></div>
            <div><dt>المتبقي من وقت الاتصال</dt><dd>{left === null ? "بلا حد" : connectionTimeLabel(left)}</dd></div>
            <div><dt>البيانات المستهلكة</dt><dd dir="ltr">{formatBytes(card.usedBytes)}</dd></div>
          </dl></section>
          <section className="panel detail-section"><h2><Wifi size={19} /> الاتصال والجهاز</h2><dl>
            <div><dt>الجلسة الحالية</dt><dd><Badge tone={card.onlineServerId === null ? "neutral" : "success"}>{card.onlineServerId === null ? "غير متصل" : "متصل الآن"}</Badge></dd></div>
            <div><dt>السيرفر</dt><dd dir="ltr">{servers.find((s) => s.id === card.onlineServerId)?.name ?? "—"}</dd></div>
            <div><dt>عنوان IP</dt><dd dir="ltr" className="ip-value">{card.ip || "—"}</dd></div>
            <div><dt>الجهاز (الماك)</dt><dd dir="ltr">{card.mac || card.lastMac || "—"}</dd></div>
          </dl></section>
        </div>
      </div>}
    </DashboardShell>
  );
}
