import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Eye, EyeOff, Gauge, Lock, ShieldCheck, User } from "lucide-react";
import { bootQuery } from "@/lib/boot";
import { lookupUsage, signIn } from "@/lib/platform.functions";
import type { UsageResult } from "@/lib/platform.types";
import { IDLE_SIGNED_OUT, SUBSCRIBER_STATE_LABEL, formatBytes, isoToday, speedLabel, subscriberState } from "./rules";
import { ACTIVITY_KEY, SIGNED_OUT_KEY } from "./shell";
import { BrandMark, BrandName } from "./brand";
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
  // False in the page the server sends: the browser cannot submit the form on its own.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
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
            <BrandMark size={42} />
            <BrandName height={40} />
          </div>
          <h1 style={{ fontSize: 21 }}>هذا الرابط غير مرتبط بأي شبكة</h1>
          <p style={{ marginTop: 10 }}>تأكد من عنوان شبكتك، أو تواصل مع إدارة المنصة للحصول على رابط الدخول الصحيح.</p>
        </section>
      </div>
    );
  }
  return (
    <div className="signin-page" dir="rtl">
      <div className="signin-card">
        <div className="signin-mark" aria-hidden="true">
          <i />
          <i />
          <i />
          <img src="/karty-icon.png" alt="" width={84} height={84} fetchPriority="high" />
          <b />
          <b />
        </div>
        <div className="signin-name">{network ? network.network : <BrandName height={58} />}</div>
        <div className="signin-chip">
          <ShieldCheck size={15} />
          {network ? "حساب صاحب الشبكة" : "حساب إدارة المنصة"}
        </div>
        <h1>أهلاً بعودتك</h1>
        <p className="signin-lead">
          {network ? `سجّل دخولك لإدارة ${network.network} على كرتي اونلاين.` : "سجّل دخولك لإدارة المنصة والشبكات."}
        </p>
        {notice && (
          <p className="login-notice" role="status">
            {notice}
          </p>
        )}
        {/* Sent by the handler only. Until the page is live the button is off, and the form is a
            POST, so a browser can never put the name and password in the address. */}
        <form
          className="edit-form"
          method="post"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void submit(String(form.get("username") ?? ""), String(form.get("password") ?? ""));
          }}
        >
          <label>
            اسم المستخدم
            <span className="input-wrap">
              <User size={18} />
              <input required dir="ltr" name="username" autoComplete="username" />
            </span>
          </label>
          <label>
            كلمة المرور
            <span className="input-wrap">
              <Lock size={18} />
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
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button signin-submit" type="submit" disabled={busy || !ready}>
            {busy ? "جارٍ التحقق..." : "دخول للوحة التحكم"}
            <ArrowLeft size={18} />
          </button>
        </form>
        {network && <p className="signin-help">نسيت كلمة المرور؟ تواصل مع إدارة المنصة لإعادة ضبطها.</p>}
        <div className="login-divider">أو</div>
        <Link to="/usage" className="usage-button">
          <Gauge size={18} />
          متابعة استهلاك المشتركين والكروت
        </Link>
        <Link to="/" className="login-back">
          العودة إلى الرئيسية
        </Link>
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
          <BrandMark size={42} />
          <BrandName height={40} />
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
              <Badge tone={result.state === "online" ? "success" : result.state === "offline" ? "neutral" : "danger"}>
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
