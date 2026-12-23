import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  Gauge,
  Globe,
  KeyRound,
  Layers,
  LogIn,
  Router,
  Server,
  ShieldCheck,
  TerminalSquare,
  Wifi,
} from "lucide-react";
import { useDemo } from "./store";

const pillars = [
  {
    title: "التحقق",
    text: "عند اتصال المشترك يسأل الراوتر خادم الريديس: هل اسم المستخدم وكلمة المرور صحيحان؟",
  },
  {
    title: "الصلاحيات",
    text: "يردّ الريديس بما يُسمح للمشترك به: سرعته، وقت الاتصال وتاريخ انتهاء اشتراكه.",
  },
  {
    title: "المحاسبة",
    text: "يسجّل الريديس مدة كل جلسة وحجم البيانات المستهلكة، فتعرف استهلاك كل مشترك.",
  },
];

const features = [
  {
    icon: Layers,
    title: "شبكات معزولة",
    text: "لكل صاحب شبكة حساب وبيانات لا يراها غيره، وإيقاف شبكة لا يؤثر على باقي الشبكات.",
  },
  {
    icon: Server,
    title: "أكثر من سيرفر لكل مدير",
    text: "تضيف الإدارة أكثر من راوتر MikroTik لكل مدير، وتظهر بيانات كل سيرفر لوحده.",
  },
  {
    icon: CalendarClock,
    title: "اشتراك بتاريخ انتهاء وخطة",
    text: "لكل مدير تاريخ انتهاء وخطة تحدد عدد السيرفرات وحدّ المشتركين النشطين.",
  },
  {
    icon: Gauge,
    title: "حدّ المشتركين دون قطع الخدمة",
    text: "عند بلوغ حدّ الخطة يكمل المشتركون الحاليون عملهم، ويُمنع قبول مشتركين جدد فقط.",
  },
  {
    icon: TerminalSquare,
    title: "سكريبت تفعيل جاهز",
    text: "لكل سيرفر سكريبت يُنسخ إلى Terminal المايكروتيك لربطه بالمنصة، لـ RouterOS v6 و v7.",
  },
  {
    icon: KeyRound,
    title: "مفاتيح خاصة بكل راوتر",
    text: "حساب نفق ومفتاح RADIUS وحساب API محدود الصلاحية لكل راوتر، داخل نفق مشفّر.",
  },
  {
    icon: Globe,
    title: "رابط دخول لكل شبكة",
    text: "تحدد الإدارة دوميناً فرعياً لكل شبكة يفتح صفحة دخول تحمل اسمها.",
  },
  {
    icon: Activity,
    title: "مراقبة الخادم والخدمات",
    text: "معالج الخادم وذاكرته وقرصه، وحالة خدمة FreeRADIUS وخادم النفق.",
  },
];

const steps = [
  {
    title: "حساب للمدير",
    text: "تنشئ الإدارة حساب صاحب الشبكة بخطته وتاريخ انتهائه ودومين شبكته الفرعي.",
  },
  {
    title: "إضافة السيرفر",
    text: "تضيف الإدارة راوتر المدير، فيأخذ عنواناً ثابتاً داخل النفق ومفاتيحه الخاصة.",
  },
  {
    title: "لصق السكريبت",
    text: "يُنسخ سكريبت التفعيل إلى Terminal المايكروتيك، فيتصل الراوتر بالمنصة عبر L2TP/IPsec أو SSTP.",
  },
  {
    title: "الريديس يعمل",
    text: "من الآن يتحقق الراوتر من كل مشترك عبر خادم الريديس، ويرسل له استهلاكه.",
  },
];

/** The public page of the main domain: what RADIUS is and what the platform does with it. */
export function LandingPage() {
  const { session, settings } = useDemo();
  const signedIn = session.user !== null;
  return (
    <div className="lp" dir="rtl">
      <header className="lp-header">
        <Link to="/" className="lp-brand">
          <span className="brand-symbol">
            <Wifi size={22} />
          </span>
          كرتي اونلاين
        </Link>
        <nav className="lp-nav" aria-label="أقسام الصفحة">
          <a href="#radius">ما هو الريديس؟</a>
          <a href="#features">المزايا</a>
          <a href="#how">طريقة العمل</a>
        </nav>
        <Link to={signedIn ? "/dashboard" : "/login"} className="primary-button">
          <LogIn size={17} />
          {signedIn ? "لوحة الإدارة" : "تسجيل الدخول"}
        </Link>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">RADIUS لشبكات MikroTik</p>
            <h1>كل شبكاتك. لوحة واحدة. تحكّم أوضح.</h1>
            <p>
              كرتي اونلاين منصة عربية تربط راوترات MikroTik بخادم RADIUS مركزي عبر نفق مشفّر: حسابات
              المشتركين، السرعات، الاستهلاك وتواريخ الانتهاء لكل شبكة من لوحة واحدة.
            </p>
            <div className="lp-actions">
              <Link to={signedIn ? "/dashboard" : "/login"} className="primary-button">
                <LogIn size={17} />
                {signedIn ? "افتح لوحة الإدارة" : "دخول الإدارة"}
              </Link>
              <Link to="/usage" className="secondary-button">
                <Gauge size={17} />
                متابعة استهلاك المشتركين
              </Link>
            </div>
          </div>
          <div className="lp-diagram" aria-hidden="true">
            <div className="lp-node">
              <Router size={22} />
              <strong>راوتر MikroTik</strong>
              <small>PPPoE و Hotspot</small>
            </div>
            <div className="lp-wire">
              <span>نفق مشفّر · L2TP/IPsec</span>
            </div>
            <div className="lp-node lp-node-main">
              <ShieldCheck size={22} />
              <strong>خادم RADIUS</strong>
              <small dir="ltr">{settings.vpnHost}</small>
            </div>
            <ul className="lp-checks">
              <li>اسم المستخدم وكلمة المرور</li>
              <li>السرعة المسموحة</li>
              <li>الاستهلاك</li>
              <li>تاريخ الانتهاء</li>
            </ul>
          </div>
        </section>

        <section className="lp-section" id="radius">
          <h2>ما هو الريديس؟</h2>
          <p className="lp-lead">
            RADIUS هو الخادم الذي يسأله الراوتر قبل أن يسمح لأي مشترك بالاتصال. بدلاً من حفظ
            المشتركين داخل كل راوتر، تُحفظ حساباتهم في مكان واحد، ويقوم الريديس بثلاث مهام:
          </p>
          <div className="lp-pillars">
            {pillars.map((p, i) => (
              <article key={p.title}>
                <span className="lp-number">{i + 1}</span>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section" id="features">
          <h2>ماذا تقدّم المنصة؟</h2>
          <div className="lp-features">
            {features.map((f) => (
              <article key={f.title}>
                <span className="lp-icon">
                  <f.icon size={20} />
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section" id="how">
          <h2>طريقة العمل</h2>
          <ol className="lp-steps">
            {steps.map((s, i) => (
              <li key={s.title}>
                <span className="lp-number">{i + 1}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-band">
          <div>
            <h2>صاحب شبكة؟</h2>
            <p>
              ادخل من رابط شبكتك الخاص الذي أعطتك إياه الإدارة، وهو على الشكل{" "}
              <span dir="ltr">network.{settings.domain}</span>
            </p>
          </div>
          <Link to="/usage" className="lp-band-link">
            متابعة استهلاك اشتراكي
            <ArrowLeft size={16} />
          </Link>
        </section>
      </main>

      <footer className="lp-footer">
        <span>كرتي اونلاين · إدارة RADIUS وسيرفرات MikroTik</span>
        <span dir="ltr">{settings.domain}</span>
      </footer>
    </div>
  );
}
