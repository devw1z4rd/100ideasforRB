import PocketBase, { type SendOptions } from "pocketbase"
import type { TypedPocketBase } from "./pocketbase-types"

export const pb = new PocketBase(import.meta.env.VITE_PB_URL ?? "/") as TypedPocketBase

// TanStack Query handles cancellation and dedup; the SDK's auto-cancellation would abort parallel requests.
pb.autoCancellation(false)

if (pb.authStore.token && !pb.authStore.isValid) pb.authStore.clear()

// PocketBase rejects even public reads with an invalid token. Let Query retry as a guest,
// but never let a late response sign out a newer session.
pb.afterSend = (response: Response, data: unknown, options?: SendOptions) => {
  const token = options?.headers?.Authorization
  if (response.status === 401 && token && token === pb.authStore.token) pb.authStore.clear()
  return data
}
