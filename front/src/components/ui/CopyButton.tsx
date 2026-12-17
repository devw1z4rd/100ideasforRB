import { Check, Copy } from "lucide-react"
import { useState } from "react"
import { Button } from "./button"
import { t } from "@/lib/locale"

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState("")
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(value)
      setTimeout(() => setCopied(""), 2000)
    } catch {
      window.prompt(label, value)
    }
  }
  return (
    <Button type="button" variant="outline" onClick={copy} aria-live="polite">
      {copied === value ? (
        <>
          <Check />
          {t("Скопировано", "Скапіявана")}
        </>
      ) : (
        <>
          <Copy />
          {label}
        </>
      )}
    </Button>
  )
}
