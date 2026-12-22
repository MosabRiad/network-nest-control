import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowLeft,
  ArrowUpLeft,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Network,
  Plus,
  Radio,
  ShieldCheck,
  Users,
  Wifi,
} from "lucide-react";
import { DashboardShell, Metric, PageHeading } from "./shell";
import { NetworkTable } from "./network-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export function RevenueChart() {
  const [period, setPeriod] = useState("year");
  const values =
    period === "year"
      ? [45, 64, 52, 82, 72, 98, 84, 115, 102, 127, 114, 147]
      : [35, 56, 68, 48, 82, 105, 74, 96, 89, 120, 105, 132];
  return (
    <section className="panel revenue-panel">
      <div className="panel-header">
        <div>
          <h2>نظرة على الإيرادات</h2>
          <p>إيرادات الاشتراكات وأداء المنصة</p>
        </div>
        <Select value={period} onValueChange={setPeriod} dir="rtl">
          <SelectTrigger className="period-select" aria-label="الفترة الزمنية">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="year">هذا العام</SelectItem>
            <SelectItem value="last">العام الماضي</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="chart-summary">
        <strong dir="ltr">
          {period === "year" ? "48,650" : "39,200"} <small>$</small>
        </strong>
        <span className="trend-badge">↗ {period === "year" ? "18.6" : "12.4"}%</span>
        <span className="chart-legend">
          <i />
          الإيرادات
        </span>
      </div>
      <div className="bar-chart" aria-label="رسم الإيرادات الشهرية التجريبية">
        <div className="chart-axis">
          <span>$6,000</span>
          <span>$4,000</span>
          <span>$2,000</span>
          <span>$0</span>
        </div>
        <div className="chart-plot">
          <div className="grid-lines">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="bars" dir="ltr">
            {values.map((v, i) => (
              <div className="bar-column" key={i}>
                <div
                  className={`chart-bar ${i === 11 ? "highlight" : ""}`}
                  style={{ height: `${v}px` }}
                  title={`شهر ${i + 1}: $${v * 35}`}
                />
                <span>
                  {
                    [
                      "يناير",
                      "فبراير",
                      "مارس",
                      "أبريل",
                      "مايو",
                      "يونيو",
                      "يوليو",
                      "أغسطس",
                      "سبتمبر",
                      "أكتوبر",
                      "نوفمبر",
                      "ديسمبر",
                    ][i]
                  }
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="chart-footer">
        <span>
          <span className="status-dot" />
          نمو مستمر في إيرادات الاشتراكات
        </span>
        <span>بيانات تجريبية لعام {period === "year" ? "2026" : "2025"}</span>
      </div>
    </section>
  );
}
export function Overview() {
  return (
    <DashboardShell>
      <PageHeading title="نظرة عامة" description="أهلاً بك مجدداً، إليك ما يحدث في منصتك اليوم.">
        <span className="date-button">
          <CalendarDays size={17} />
          22 ديسمبر 2026
        </span>
        <Link to="/networks" className="primary-button">
          <Plus size={18} />
          إضافة شبكة
        </Link>
      </PageHeading>
      <div className="welcome-banner">
        <div className="welcome-text">
          <span className="banner-label">
            <span /> منصتك، تحت السيطرة
          </span>
          <h2>كل شبكاتك. في مكان واحد.</h2>
          <p>تابع نمو أعمالك، وأدِر اشتراكات عملائك بثقة ووضوح.</p>
          <Link to="/customers">
            استعرض تجربة صاحب الشبكة
            <ArrowUpLeft size={16} />
          </Link>
        </div>
        <div className="network-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="art-core">
            <Wifi size={35} />
          </div>
          <span className="art-node node-a">
            <Users size={19} />
          </span>
          <span className="art-node node-b">
            <Network size={19} />
          </span>
          <span className="art-node node-c">
            <ShieldCheck size={19} />
          </span>
          <span className="art-pill">
            <span />
            متصل دائماً
          </span>
          <i className="art-dot dot-a" />
          <i className="art-dot dot-b" />
        </div>
      </div>
      <div className="metrics-grid">
        <Metric label="إجمالي الشبكات" value="24" trend="12.5%" icon={Network} />
        <Metric label="إجمالي المشتركين" value="12,846" trend="8.2%" icon={Users} tone="blue" />
        <Metric
          label="الإيرادات الشهرية"
          value="4,850"
          unit="$"
          trend="18.6%"
          icon={CircleDollarSign}
          tone="violet"
        />
        <Metric
          label="الشبكات النشطة"
          value="21"
          unit="/ 24"
          trend="4.8%"
          icon={Radio}
          tone="orange"
        />
      </div>
      <div className="analytics-grid">
        <RevenueChart />
        <section className="panel subscription-panel">
          <div className="panel-header">
            <div>
              <h2>حالة الاشتراكات</h2>
              <p>توزيع اشتراكات الشبكات</p>
            </div>
            <span className="icon-button">
              <Activity size={18} />
            </span>
          </div>
          <div className="donut">
            <div>
              <strong>24</strong>
              <span>إجمالي الشبكات</span>
            </div>
          </div>
          <div className="donut-legend">
            <div>
              <span>
                <i className="legend-dot green" />
                اشتراكات نشطة
              </span>
              <strong>
                21<span>87.5%</span>
              </strong>
            </div>
            <div>
              <span>
                <i className="legend-dot amber" />
                تنتهي قريباً
              </span>
              <strong>
                2<span>8.3%</span>
              </strong>
            </div>
            <div>
              <span>
                <i className="legend-dot gray" />
                اشتراكات موقوفة
              </span>
              <strong>
                1<span>4.2%</span>
              </strong>
            </div>
          </div>
          <Link to="/plans" className="subscription-link">
            إدارة الاشتراكات
            <ArrowLeft size={15} />
          </Link>
        </section>
      </div>
      <NetworkTable />
      <div className="bottom-grid">
        <section className="panel activity-panel">
          <div className="panel-header">
            <div>
              <h2>آخر النشاطات</h2>
              <p>آخر التحديثات على منصتك</p>
            </div>
            <span className="muted-label">اليوم</span>
          </div>
          <div className="activity-list">
            {[
              {
                icon: Plus,
                tone: "teal",
                title: "انضمام شبكة جديدة",
                text: "شبكة المدار انضمت إلى الباقة الأساسية",
                time: "منذ 15 دقيقة",
              },
              {
                icon: Check,
                tone: "blue",
                title: "تجديد اشتراك فايبر نت",
                text: "تم تجديد باقة الأعمال لمدة شهر",
                time: "منذ 45 دقيقة",
              },
              {
                icon: Clock3,
                tone: "orange",
                title: "اشتراك يقترب من الانتهاء",
                text: "اشتراك شبكة النور ينتهي خلال يومين",
                time: "منذ ساعة",
              },
            ].map((a) => (
              <div className="activity-item" key={a.title}>
                <span className={`icon-tile ${a.tone}`}>
                  <a.icon size={18} />
                </span>
                <div>
                  <strong>{a.title}</strong>
                  <p>{a.text}</p>
                </div>
                <small>{a.time}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="panel quick-panel">
          <div className="panel-header">
            <div>
              <h2>إجراءات سريعة</h2>
              <p>كل ما تحتاجه، على بُعد خطوة</p>
            </div>
          </div>
          <div className="quick-grid">
            <Link to="/networks">
              <Network size={20} />
              <strong>إدارة الشبكات</strong>
              <ArrowUpLeft size={14} />
            </Link>
            <Link to="/subscribers">
              <Users size={20} />
              <strong>استعراض المشتركين</strong>
              <ArrowUpLeft size={14} />
            </Link>
            <Link to="/invoices">
              <CircleDollarSign size={20} />
              <strong>متابعة الفواتير</strong>
              <ArrowUpLeft size={14} />
            </Link>
            <Link to="/reports">
              <Activity size={20} />
              <strong>تقارير المنصة</strong>
              <ArrowUpLeft size={14} />
            </Link>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
