import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { pb } from "./pb"
import type { UsersResponse } from "./pocketbase-types"

type LoginRequest = { enabled: false } | { enabled: true; url: string; verifier: string }

export function useTelegramLoginStart(waiting: boolean, register: boolean) {
  return useQuery({
    queryKey: ["telegram", "login", register],
    queryFn: () => pb.send<LoginRequest>("/api/eco/telegram-login/start", { method: "POST", body: { register }, cache: "no-store" }),
    enabled: !waiting,
    staleTime: 240_000,
    refetchInterval: waiting ? false : 240_000,
    gcTime: 0,
    retry: 1,
  })
}

export async function verifyTelegramLogin(verifier: string, code: string) {
  const auth = await pb.send<{ token: string; record: UsersResponse<never> }>("/api/eco/telegram-login/verify", {
    method: "POST",
    body: { verifier, code },
    cache: "no-store",
  })
  pb.authStore.save(auth.token, auth.record)
}

type TelegramStatus = { enabled: boolean; linked: boolean; telegramOnly: boolean; notifications: boolean; name: string; expires: number }
type Action = "connect" | "confirm" | "disconnect" | "resume"

export function useTelegram(userId: string) {
  const client = useQueryClient()
  const queryKey = ["telegram", userId] as const
  const status = useQuery({
    queryKey,
    queryFn: () => pb.send<TelegramStatus>("/api/eco/telegram/status", { method: "POST" }),
    refetchInterval: (query) => query.state.data?.expires ? 3000 : false,
    refetchOnWindowFocus: "always",
    retry: 1,
    gcTime: 0,
  })
  const change = useMutation({
    mutationFn: (action: Action) =>
      pb.send<{ url?: string }>(`/api/eco/telegram/${action}`, {
        method: "POST",
        body: action === "confirm" ? { name: status.data?.name } : {},
      }),
    onSettled: () => client.invalidateQueries({ queryKey }),
    gcTime: 0,
  })
  return { status, change }
}
