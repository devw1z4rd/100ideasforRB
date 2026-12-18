import { useState, type FormEvent } from "react"
import { Send } from "lucide-react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { login, register, useAuth } from "@/api/auth"
import { useTelegramLoginStart, verifyTelegramLogin } from "@/api/telegram"
import { t } from "@/lib/locale"
import { errorStatus, fieldError } from "@/api/reports"
import { Container } from "@/components/layout/Container"
import { Button } from "@/components/ui/button"
import { authPage as text } from "@/content/reports"
import { useDocumentTitle } from "@/lib/useDocumentTitle"
import { cn } from "@/lib/utils"

const input =
  "mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login")
  useDocumentTitle(mode === "login" ? text.login : text.register)
  const { user } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = params.get("next")
  const asked = next?.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : null
  const home = (role?: string) => asked ?? (role === "moderator" || role === "admin" ? "/moderation" : "/me")

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (user) return <Navigate to={home(user.role)} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const auth =
        mode === "login"
          ? await login(email, password)
          : await register({ email, password, name: name.trim() || undefined })
      navigate(home(auth.record.role), { replace: true })
    } catch (err) {
      const taken = fieldError(err, "email")
      setError(
        mode === "login" && errorStatus(err) === 400
          ? text.wrong
          : taken
            ? text.taken
            : (fieldError(err, "password") ?? text.failed),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container className="flex justify-center py-16 md:py-24">
      <div className="w-full max-w-[400px]">
        <div role="tablist" className="flex gap-1 rounded-xl bg-muted p-1">
          {(["login", "register"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m)
                setError(null)
              }}
              className={cn(
                "h-9 flex-1 rounded-lg text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                mode === m
                  ? "bg-background text-foreground shadow-sm dark:bg-input"
                  : "text-muted-foreground",
              )}
            >
              {m === "login" ? text.login : text.register}
            </button>
          ))}
        </div>
        {mode === "register" && <p className="mt-6 text-sm text-fg-secondary">{text.lead}</p>}
        <TelegramLogin key={mode} register={mode === "register"} disabled={busy} />

        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          {mode === "register" && (
            <label className="text-sm font-medium">
              {text.name}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                className={input}
              />
            </label>
          )}
          <label className="text-sm font-medium">
            {text.email}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className={input}
            />
          </label>
          <label className="text-sm font-medium">
            {text.password}
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className={input}
            />
            {mode === "register" && (
              <span className="mt-1 block text-[13px] font-normal text-muted-foreground">
                {text.passwordHint}
              </span>
            )}
          </label>
          {mode === "login" && (
            <Link to="/reset-password" className="self-start text-sm text-link hover:text-link-hover">
              {text.forgotPassword}
            </Link>
          )}
          {error && (
            <p role="alert" className="text-[13px] text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" disabled={busy} className="mt-2">
            {mode === "login" ? text.submitLogin : text.submitRegister}
          </Button>
        </form>
      </div>
    </Container>
  )
}

function TelegramLogin({ disabled, register }: { disabled: boolean; register: boolean }) {
  const [verifier, setVerifier] = useState("")
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const start = useTelegramLoginStart(Boolean(verifier), register)
  const request = start.data?.enabled && !disabled ? start.data : null
  const unavailable = !start.isPending && !start.data?.enabled

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      await verifyTelegramLogin(verifier, code)
    } catch (err) {
      setError(errorStatus(err) === 400
        ? t("Код неверный или устарел. Проверьте его или запросите новый.", "Код няправільны або састарэў. Праверце яго або запытайце новы.")
        : text.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-6">
      {verifier ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="text-sm font-medium">
            {t("Код из Telegram", "Код з Telegram")}
            <span className="mt-1 block font-normal text-fg-secondary">
              {t("Нажмите «Старт» в боте и вставьте или введите 6 цифр. Код действует 5 минут.",
                 "Націсніце «Старт» у боце і ўстаўце або ўвядзіце 6 лічбаў. Код дзейнічае 5 хвілін.")}
            </span>
            <input className={cn(input, "text-center text-xl tracking-[0.3em] tabular-nums")}
              inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required
              value={code}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData("text/plain")
                // The bot sends the code on its own line, followed by the expiry in minutes.
                const digits = pasted.match(/^\s*(\d{6})\s*$/m)?.[1] ?? pasted.replace(/\D/g, "")
                if (digits.length !== 6) return
                event.preventDefault()
                setCode(digits)
                setError("")
              }}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                setError("")
              }} />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-11" disabled={busy || disabled || code.length !== 6}>
            {register ? t("Создать аккаунт", "Стварыць акаўнт") : t("Войти по коду", "Увайсці па кодзе")}
          </Button>
          <Button type="button" variant="ghost" disabled={busy || start.isFetching} onClick={async () => {
            const result = await start.refetch()
            if (result.isError) return setError(text.failed)
            setCode("")
            setError("")
            setVerifier("")
          }}>
            {t("Запросить новую ссылку", "Запытаць новую спасылку")}
          </Button>
        </form>
      ) : (
        <>
          <Button asChild variant="outline" className="h-11 w-full transition-[opacity,background-color] duration-200 motion-reduce:transition-none aria-disabled:pointer-events-none aria-disabled:opacity-60">
            <a
              href={request?.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!request}
              aria-busy={start.isPending}
              onClick={() => request && setVerifier(request.verifier)}
            >
              <Send aria-hidden />
              {register
                ? t("Регистрация через Telegram", "Рэгістрацыя праз Telegram")
                : t("Войти через Telegram", "Увайсці праз Telegram")}
            </a>
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground" aria-live="polite">
            {unavailable
              ? t("Telegram временно недоступен", "Telegram часова недаступны")
              : register
                ? t("Без почты и пароля. Код для входа и уведомления об обращениях будут приходить в бот.",
                    "Без пошты і пароля. Код для ўваходу і апавяшчэнні пра звароты будуць прыходзіць у бот.")
                : t("Для аккаунтов, связанных с Telegram", "Для акаўнтаў, звязаных з Telegram")}
          </p>
        </>
      )}
      <div className="mt-6 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />{t("или по почте", "або праз пошту")}<span className="h-px flex-1 bg-border" />
      </div>
    </div>
  )
}
