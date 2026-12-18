import { Bell, BellRing } from "lucide-react"
import { useTelegram } from "@/api/telegram"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/locale"

export function TelegramSettings({ userId }: { userId: string }) {
  const { status, change } = useTelegram(userId)
  const data = status.data
  if (status.isPending || (data && !data.enabled && !data.linked)) return null

  const pending = !!data?.expires
  const linked = data?.linked
  const url = change.data?.url
  const Icon = linked ? BellRing : Bell
  const description = linked
    ? data.notifications
      ? t("Можно входить по коду из бота и получать уведомления об обращениях.", "Можна ўваходзіць па кодзе з бота і атрымліваць апавяшчэнні пра звароты.")
      : t("Уведомления отключены. Вы по-прежнему можете войти через Telegram.", "Апавяшчэнні адключаны. Вы па-ранейшаму можаце ўвайсці праз Telegram.")
    : data?.name
      ? t(`Разрешить вход через ${data.name}? Подтвердите, только если это ваш Telegram.`, `Дазволіць уваход праз ${data.name}? Пацвердзіце, толькі калі гэта ваш Telegram.`)
      : pending && url
        ? t("Нажмите «Старт» в боте и вернитесь сюда для подтверждения. Ссылка действует 5 минут.", "Націсніце «Старт» у боце і вярніцеся сюды для пацвярджэння. Спасылка дзейнічае 5 хвілін.")
        : t("Входите по коду из бота и получайте уведомления об обращениях.", "Уваходзьце па кодзе з бота і атрымлівайце апавяшчэнні пра звароты.")

  return (
    <section className="mt-8 flex flex-wrap items-center gap-4 rounded-2xl border border-border p-4 md:p-5">
      <div className="flex min-w-0 flex-[1_1_310px] gap-3">
        <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div className="min-w-0" aria-live="polite">
          <h2 className="font-medium">{linked
            ? t("Telegram подключён", "Telegram падключаны")
            : t("Вход и уведомления в Telegram", "Уваход і апавяшчэнні ў Telegram")}</h2>
          <p className="mt-1 text-sm break-words text-muted-foreground">
            {data ? description : t("Не удалось загрузить настройки.", "Не ўдалося загрузіць налады.")}
          </p>
          {change.isError && <p role="alert" className="mt-2 text-sm text-destructive">
            {t("Не удалось изменить настройки. Попробуйте ещё раз.", "Не ўдалося змяніць налады. Паспрабуйце яшчэ раз.")}
          </p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!data ? (
          <Button variant="outline" onClick={() => void status.refetch()}>{t("Повторить", "Паўтарыць")}</Button>
        ) : !linked && (data.name ? (
          <Button disabled={change.isPending} onClick={() => change.mutate("confirm")}>{t("Подтвердить", "Пацвердзіць")}</Button>
        ) : pending && url ? (
          <Button asChild><a href={url} target="_blank" rel="noopener noreferrer">{t("Открыть бота", "Адкрыць бота")}</a></Button>
        ) : (
          <Button disabled={change.isPending} onClick={() => change.mutate("connect")}>
            {pending ? t("Новая ссылка", "Новая спасылка") : t("Подключить", "Падключыць")}
          </Button>
        ))}
        {data?.telegramOnly ? (
          <Button variant="outline" disabled={change.isPending}
            onClick={() => change.mutate(data.notifications ? "disconnect" : "resume")}>
            {data.notifications
              ? t("Отключить уведомления", "Адключыць апавяшчэнні")
              : t("Включить уведомления", "Уключыць апавяшчэнні")}
          </Button>
        ) : (linked || pending) && (
          <Button variant="outline" disabled={change.isPending} onClick={() => change.mutate("disconnect")}>
            {linked ? t("Отключить", "Адключыць") : t("Отменить", "Скасаваць")}
          </Button>
        )}
      </div>
    </section>
  )
}
