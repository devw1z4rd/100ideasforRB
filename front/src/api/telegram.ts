import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { pb } from "./pb"

type TelegramStatus = { enabled: boolean; linked: boolean; name: string; expires: number }
type Action = "connect" | "confirm" | "disconnect"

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
