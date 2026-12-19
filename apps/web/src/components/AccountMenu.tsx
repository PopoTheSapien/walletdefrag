import { useState } from "react";
import { Cloud, CloudOff, Eye, EyeOff, LogOut, RefreshCw, UserRound } from "lucide-react";
import { api, API_URL, ApiError } from "../sync/api";
import { signedIn, signOut, syncNow, useSync } from "../sync/sync";
import { Button, Field, Popover, Segmented, TextInput } from "./ui";
import { DefragWait } from "./DefragWait";

type Mode = "signin" | "signup";
type Step = "form" | "wait" | "code" | "account" | "leaving";

/** Every attempt waits at least this long, right password or wrong, so the answer's timing tells nothing. */
const MIN_WAIT = 1600;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const mins = (s: number) => (s >= 90 ? `${Math.ceil(s / 60)} minutes` : s > 60 ? "a minute or two" : `${s} seconds`);

function since(t: number | null): string {
  if (!t) return "not yet";
  const s = Math.round((Date.now() - t) / 1000);
  return s < 10 ? "just now" : s < 60 ? `${s} seconds ago` : `${Math.round(s / 60)} min ago`;
}

export function AccountMenu() {
  const { email: signedEmail, status, lastSynced, pending } = useSync();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!API_URL) return null;

  const openMenu = () => { setOpen((o) => !o); setError(null); setStep(signedEmail ? "account" : "form"); if (!signedEmail) setMode("signin"); };
  const close = () => { setOpen(false); setCode(""); setPassword(""); setError(null); };

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStep("wait");
    const started = Date.now();
    let next: Step = "form", msg: string | null = null;
    try {
      const r = await api<{ challengeId: string }>(mode === "signin" ? "/auth/signin" : "/auth/signup", { body: { email, password } });
      setChallengeId(r.challengeId);
      setCode("");
      next = "code";
    } catch (err) {
      const b = err instanceof ApiError ? err.body : {};
      msg = err instanceof ApiError && err.status === 429 ? `Too many tries. Try again in ${mins(Number(b.retryAfter ?? 900))}.`
        : err instanceof ApiError && err.status === 401 ? "That email and password don't match."
        : err instanceof ApiError && err.status === 400 && mode === "signup" ? "Check the email, and use a password of at least 10 characters."
        : err instanceof ApiError && err.status === 0 ? "Can't reach the server. Check your connection." : "Something went wrong. Try again.";
    }
    await pause(Math.max(0, MIN_WAIT - (Date.now() - started)));
    setError(msg);
    setStep(next);
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token: string; email: string }>("/auth/code", { body: { challengeId, code } });
      setPassword("");
      setStep("account");
      await signedIn(r.token, r.email);
    } catch (err) {
      const b = err instanceof ApiError ? err.body : {};
      if (err instanceof ApiError && err.status === 401) setError(`That code isn't right. ${b.left === 1 ? "1 try" : `${b.left} tries`} left.`);
      else if (err instanceof ApiError && err.status === 410) { setStep("form"); setError("That code has expired or was used up. Sign in again for a new one."); }
      else if (err instanceof ApiError && err.status === 429) setError(`Too many wrong codes. Try again in ${mins(Number(b.retryAfter ?? 3600))}.`);
      else setError("Can't reach the server. Check your connection.");
    } finally { setBusy(false); }
  }

  const Icon = signedEmail ? (status === "offline" || status === "error" ? CloudOff : Cloud) : UserRound;
  return (
    <Popover open={open} onClose={close} align="end" width={340} solid trigger={
      <button type="button" className="dock-item" aria-expanded={open} onClick={openMenu} data-testid="account-menu">
        <Icon size={15} className={status === "syncing" ? "animate-pulse" : undefined} />
        {signedEmail ? <span className="max-w-[160px] truncate">{signedEmail}</span> : "Sign in"}
      </button>
    }>
      <div className="p-2 flex flex-col gap-3">
        {step === "form" && (
          <form className="flex flex-col gap-3" onSubmit={submitCredentials}>
            <Segmented value={mode} onChange={(m) => { setMode(m); setError(null); }} className="self-start"
              options={[{ value: "signin", label: "Sign in" }, { value: "signup", label: "Create account" }]} />
            <p className="text-xs text-muted">{mode === "signin" ? "Sign in to see your budgets on any device." : "Your budgets on this browser move into the account and stay in sync."}</p>
            <Field label="Email">
              <TextInput type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} data-testid="auth-email" />
            </Field>
            <Field label="Password" {...(mode === "signup" ? { hint: "At least 10 characters" } : {})}>
              <TextInput type={show ? "text" : "password"} autoComplete={mode === "signin" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 10 : 1}
                value={password} onChange={(e) => setPassword(e.target.value)} data-testid="auth-password"
                trailing={<button type="button" className="text-muted hover:text-ink" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>} />
            </Field>
            {error && <p className="text-xs text-neg" role="alert" data-testid="auth-error">{error}</p>}
            <Button variant="primary" type="submit" data-testid="auth-submit">{mode === "signin" ? "Continue" : "Create account"}</Button>
          </form>
        )}

        {step === "wait" && <DefragWait label={mode === "signin" ? "Checking your details…" : "Setting up your account…"} />}

        {step === "code" && (
          <form className="flex flex-col gap-3" onSubmit={submitCode}>
            <p className="text-sm">We've emailed a 6-digit code to <span className="font-medium">{email.trim().toLowerCase()}</span>. It works for 10 minutes.</p>
            <Field label="Code">
              <TextInput inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} pattern="\d{6}" required className="tnum tracking-[0.3em]"
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} data-testid="auth-code" />
            </Field>
            {error && <p className="text-xs text-neg" role="alert" data-testid="auth-error">{error}</p>}
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" onClick={() => { setStep("form"); setError(null); }}>Back</Button>
              <Button variant="primary" type="submit" disabled={busy || code.length !== 6} data-testid="auth-verify">Verify</Button>
            </div>
          </form>
        )}

        {step === "account" && signedEmail && (
          <div className="flex flex-col gap-3" data-testid="account-panel">
            <div>
              <p className="text-xs text-muted">Signed in as</p>
              <p className="font-medium truncate">{signedEmail}</p>
            </div>
            <p className="text-sm" data-testid="sync-status">
              {status === "syncing" ? "Syncing…"
                : status === "offline" ? `Offline. ${pending ? `${pending} change${pending === 1 ? "" : "s"} will sync when you're back.` : "Will sync when you're back."}`
                : status === "error" ? "Sync hit a problem. It will try again."
                : `Synced ${since(lastSynced)}.`}
            </p>
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" onClick={() => setStep("leaving")}><LogOut size={14} />Sign out</Button>
              <Button onClick={() => void syncNow()} disabled={status === "syncing"} data-testid="sync-now"><RefreshCw size={14} />Sync now</Button>
            </div>
          </div>
        )}
        {step === "account" && !signedEmail && <DefragWait label="Bringing in your budgets…" />}

        {step === "leaving" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">Signing out removes your budgets from this browser. They stay in your account, and come back when you sign in again.</p>
            <div className="flex items-center justify-between gap-2">
              <Button variant="ghost" onClick={() => setStep("account")}>Cancel</Button>
              <Button variant="danger" disabled={busy} onClick={async () => { setBusy(true); await signOut(); setBusy(false); close(); }} data-testid="sign-out">Sign out</Button>
            </div>
          </div>
        )}
      </div>
    </Popover>
  );
}
