import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  Eye,
  EyeOff,
  Gauge,
  Lock,
  LogIn,
  Server,
  ShieldCheck,
  User,
  Wifi,
} from "lucide-react";
import { demoSubscribers } from "./data";
import { Badge } from "./ui";

export function LoginPage() {
  const navigate = useNavigate();
  const [show, setShow] = useState(false);
  return (
    <div className="login-page" dir="rtl">
      <div className="login-form-side">
        <div className="login-card">
          <div className="login-brand">
            <span className="brand-symbol">
              <Wifi size={22} />
            </span>
            كرتي اونلاين
          </div>
          <h1>تسجيل الدخول</h1>
          <p>ادخل إلى لوحة إدارة الريديس وسيرفرات MikroTik.</p>
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              void navigate({ to: "/" });
            }}
          >
            <label>
              إسم المستخدم
              <span className="input-wrap">
                <User size={17} />
                <input required dir="ltr" name="username" autoComplete="username" />
              </span>
            </label>
            <label>
              كلمة المرور
              <span className="input-wrap">
                <Lock size={17} />
                <input
                  required
                  dir="ltr"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            <div className="login-options">
              <label>
                <input type="checkbox" name="remember" />
                تذكرني
              </label>
              <span>اللغة: العربية</span>
            </div>
            <button className="primary-button login-submit" type="submit">
              <LogIn size={18} />
              دخول
            </button>
          </form>
          <div className="login-divider">أو</div>
          <Link to="/usage" className="usage-button">
            <Gauge size={18} />
            متابعة استهلاك المشتركين اضغط هنا
          </Link>
          <div className="info-box login-note">
            معاينة للشاشة: لا يوجد تحقق من الحسابات بعد، وأي بيانات تفتح العرض التجريبي. تسجيل
            الدخول الحقيقي يُفعَّل عند ربط المنصة بخادمك.
          </div>
        </div>
      </div>
      <div className="login-visual" aria-hidden="true">
        <h2>كل شبكاتك وسيرفراتك تحت تحكم واحد.</h2>
        <p>منصة عربية لإدارة RADIUS وراوترات MikroTik لأصحاب الشبكات.</p>
        <ul className="login-points">
          <li>
            <Server size={19} />
            أكثر من سيرفر لكل مدير، وكل سيرفر ببياناته
          </li>
          <li>
            <ShieldCheck size={19} />
            كل شبكة معزولة عن غيرها بمفاتيحها الخاصة
          </li>
          <li>
            <Activity size={19} />
            مراقبة المعالج والذاكرة وحالة الاتصال
          </li>
        </ul>
      </div>
    </div>
  );
}

export function UsagePage() {
  const [username, setUsername] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const found = asked === null ? undefined : demoSubscribers.find((s) => s.username === asked);
  return (
    <div className="usage-page" dir="rtl">
      <section className="panel usage-card">
        <div className="login-brand" style={{ marginBottom: 18 }}>
          <span className="brand-symbol">
            <Wifi size={22} />
          </span>
          كرتي اونلاين
        </div>
        <h1 style={{ fontSize: 21 }}>متابعة استهلاك المشترك</h1>
        <form
          className="edit-form"
          onSubmit={(e) => {
            e.preventDefault();
            setAsked(username.trim().toLowerCase());
          }}
        >
          <label>
            اسم المستخدم
            <input
              required
              dir="ltr"
              placeholder="mahmoud.ah"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <button className="primary-button" type="submit">
            <Gauge size={17} />
            عرض الاستهلاك
          </button>
        </form>
        {asked !== null && !found && (
          <p className="form-error" style={{ marginTop: 16 }}>
            لا يوجد مشترك بهذا الاسم في البيانات التجريبية.
          </p>
        )}
        {found && (
          <dl className="detail-grid">
            <dt>المشترك</dt>
            <dd>{found.name}</dd>
            <dt>الحالة</dt>
            <dd>
              <Badge
                tone={
                  found.status === "متصل"
                    ? "success"
                    : found.status === "منتهي"
                      ? "danger"
                      : "warning"
                }
              >
                {found.status}
              </Badge>
            </dd>
            <dt>السرعة</dt>
            <dd dir="ltr">{found.plan}</dd>
            <dt>الاستهلاك</dt>
            <dd dir="ltr">{found.usage}</dd>
            <dt>انتهاء الاشتراك</dt>
            <dd dir="ltr">{found.expiry}</dd>
          </dl>
        )}
        <div className="info-box" style={{ marginTop: 16 }}>
          بيانات تجريبية — جرّب الاسم <span dir="ltr">mahmoud.ah</span>.
        </div>
        <Link to="/login" className="text-link" style={{ marginTop: 16 }}>
          العودة إلى تسجيل الدخول
        </Link>
      </section>
    </div>
  );
}
