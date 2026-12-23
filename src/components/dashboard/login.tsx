import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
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
import { bootQuery } from "@/lib/boot";
import { lookupUsage, signIn } from "@/lib/platform.functions";
import type { UsageResult } from "@/lib/platform.types";
import {
  IDLE_SIGNED_OUT,
  SUBSCRIBER_STATE_LABEL,
  formatBytes,
  isoToday,
  speedLabel,
  subscriberState,
} from "./rules";
import { ACTIVITY_KEY, SIGNED_OUT_KEY } from "./shell";
import { useDemo } from "./store";
import { Badge } from "./ui";

/** On a network's own address the page carries that network's name and signs its manager in. */
export function LoginPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const send = useServerFn(signIn);
  const { managers, session } = useDemo();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Set by the panel when it signs an idle account out.
  useEffect(() => {
    if (sessionStorage.getItem(SIGNED_OUT_KEY) === "idle") setNotice(IDLE_SIGNED_OUT);
    sessionStorage.removeItem(SIGNED_OUT_KEY);
  }, []);
  const networkLabel = session.label;
  const networkName = !networkLabel
    ? null
    : session.live
      ? session.network
      : (managers.find((m) => m.subdomain === networkLabel)?.network ?? null);
  const network = networkName ? { network: networkName } : undefined;
  const submit = async (username: string, password: string) => {
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    if (!session.live) {
      await navigate({ to: network ? "/customers" : "/dashboard" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await send({ data: { username, password } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: bootQuery.queryKey });
      await router.invalidate();
      await navigate({ to: result.role === "admin" ? "/dashboard" : "/customers" });
    } catch {
      setError("تعذّر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  };
  if (networkLabel && !network) {
    return (
      <div className="usage-page" dir="rtl">
        <section className="panel usage-card">
          <div className="login-brand" style={{ marginBottom: 18 }}>
            <span className="brand-symbol">
              <Wifi size={22} />
            </span>
            كرتي اونلاين
          </div>
          <h1 style={{ fontSize: 21 }}>هذا الرابط غير مرتبط بأي شبكة</h1>
          <p style={{ marginTop: 10 }}>
            تأكد من عنوان شبكتك، أو تواصل مع إدارة المنصة للحصول على رابط الدخول الصحيح.
          </p>
        </section>
      </div>
    );
  }
  return (
    <div className="login-page" dir="rtl">
      <div className="login-form-side">
        <div className="login-card">
          <div className="login-brand">
            <span className="brand-symbol">
              <Wifi size={22} />
            </span>
            {network ? network.network : "كرتي اونلاين"}
          </div>
          <h1>تسجيل الدخول</h1>
          {notice && (
            <p className="login-notice" role="status">
              {notice}
            </p>
          )}
          <p>
            {network
              ? `لوحة ${network.network} على كرتي اونلاين: مشتركوك وسيرفراتك.`
              : "ادخل إلى لوحة إدارة الريديس وسيرفرات MikroTik."}
          </p>
          <div className="login-audience">{network ? "هذه الصفحة لمدير الشبكة فقط." : "هذه الصفحة لحساب إدارة المنصة فقط، على رابط الإدارة الخاص. مدير الشبكة يدخل من رابط شبكته."} لديك كرت أو حساب مشترك؟ استخدم متابعة الاستهلاك أدناه.</div>
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void submit(String(form.get("username") ?? ""), String(form.get("password") ?? ""));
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
            <p className="login-keep">
              تبقى مسجّلاً بعد تحديث الصفحة، ويُسجَّل خروجك تلقائياً بعد ساعة من عدم النشاط.
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="primary-button login-submit" type="submit" disabled={busy}>
              <LogIn size={18} />
              {busy ? "جارٍ التحقق..." : "دخول"}
            </button>
          </form>
          <div className="login-divider">أو</div>
          <Link to="/usage" className="usage-button">
            <Gauge size={18} />
            متابعة استهلاك المشتركين والكروت
          </Link>
          <Link to="/" className="login-back">العودة إلى الرئيسية</Link>
        </div>
      </div>
      <div className="login-visual" aria-hidden="true">
        <h2>شبكتك أوضح. إدارتك أسهل.</h2>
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
  const [password, setPassword] = useState("");
  const [result, setResult] = useState<UsageResult | null>(null);
  const [busy, setBusy] = useState(false);
  const { subscribers, packages, session } = useDemo();
  const ask = useServerFn(lookupUsage);
  const look = async (): Promise<UsageResult> => {
    const name = username.trim();
    if (session.live) return ask({ data: { username: name, password } });
    const sub = subscribers.find((s) => s.username === name && s.password === password);
    const pkg = packages.find((p) => p.id === sub?.packageId);
    if (!sub) return { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة." };
    return {
      ok: true,
      name: `${sub.firstName} ${sub.lastName}`.trim(),
      state: subscriberState(sub, isoToday()),
      speed: pkg ? speedLabel(pkg) : "—",
      usedBytes: sub.usedBytes,
      expiresAt: sub.expiresAt,
    };
  };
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
            setBusy(true);
            look()
              .then(setResult)
              .catch(() => setResult({ ok: false, error: "تعذّر الاتصال بالخادم. حاول مرة أخرى." }))
              .finally(() => setBusy(false));
          }}
        >
          <label>
            اسم المستخدم
            <input
              required
              dir="ltr"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label>
            كلمة المرور
            <input
              required
              dir="ltr"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="primary-button" type="submit" disabled={busy}>
            <Gauge size={17} />
            عرض الاستهلاك
          </button>
        </form>
        {result && !result.ok && (
          <p className="form-error" role="alert" style={{ marginTop: 16 }}>
            {result.error}
          </p>
        )}
        {result?.ok && (
          <dl className="detail-grid">
            <dt>المشترك</dt>
            <dd>{result.name}</dd>
            <dt>الحالة</dt>
            <dd>
              <Badge
                tone={
                  result.state === "online"
                    ? "success"
                    : result.state === "offline"
                      ? "neutral"
                      : "danger"
                }
              >
                {SUBSCRIBER_STATE_LABEL[result.state]}
              </Badge>
            </dd>
            <dt>السرعة</dt>
            <dd dir="ltr">{result.speed}</dd>
            <dt>الاستهلاك</dt>
            <dd dir="ltr">{formatBytes(result.usedBytes)}</dd>
            <dt>انتهاء الاشتراك</dt>
            <dd dir="ltr">{result.expiresAt}</dd>
          </dl>
        )}
        {session.label || session.adminHost ? (
          <Link to="/login" className="text-link" style={{ marginTop: 16 }}>
            العودة إلى تسجيل الدخول
          </Link>
        ) : (
          <Link to="/" className="text-link" style={{ marginTop: 16 }}>
            العودة إلى الرئيسية
          </Link>
        )}
      </section>
    </div>
  );
}
