import { afterEach, expect, it, vi } from "vitest"
import { pb } from "./pb"
import { queryClient } from "./queryClient"
import { radiationQuery } from "./radiation"

afterEach(() => {
  queryClient.clear()
  pb.authStore.clear()
  vi.unstubAllGlobals()
})

it("retries public map reads as a guest after PocketBase rejects the saved token", async () => {
  pb.authStore.save("rejected", null)
  const headers: (string | null)[] = []
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    const token = new Headers(options.headers).get("Authorization")
    headers.push(token)
    return token ? Response.json({}, { status: 401 }) : Response.json({ items: [{ station: "Гомель" }] })
  })

  const posts = await queryClient.fetchQuery({ ...radiationQuery(), retryDelay: 0 })
  expect(posts).toEqual([{ station: "Гомель" }])
  expect(headers).toEqual(["rejected", null])
  expect(pb.authStore.token).toBe("")
})

it("preserves a newer session when an earlier request fails", async () => {
  pb.authStore.save("old", null)
  vi.stubGlobal("fetch", async () => {
    pb.authStore.save("new", null)
    return Response.json({}, { status: 401 })
  })
  await expect(pb.send("/api/eco/firms", {})).rejects.toMatchObject({ status: 401 })
  expect(pb.authStore.token).toBe("new")
})

it("does not replay writes or discard a session on forbidden responses", async () => {
  pb.authStore.save("current", null)
  const send = vi.fn(async () => Response.json({}, { status: 403 }))
  vi.stubGlobal("fetch", send)
  await expect(pb.send("/api/realtime", { method: "POST" })).rejects.toMatchObject({ status: 403 })
  expect(send).toHaveBeenCalledTimes(1)
  expect(pb.authStore.token).toBe("current")
})
