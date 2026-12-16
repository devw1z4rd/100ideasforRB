import { afterEach, describe, expect, it, vi } from "vitest"
import { analyticsPath, track } from "./track"

const auth = vi.hoisted(() => ({ role: "user" }))
vi.mock("./pb", () => ({ pb: { authStore: { record: auth } } }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  auth.role = "user"
})

describe("Umami", () => {
  it.each(["/me", "/reports/private", "/reset-password", "/moderation", "/admin/analytics", "/login"])(
    "excludes %s",
    (path) => expect(analyticsPath(path)).toBeNull(),
  )

  it("only sends public paths and the referrer origin", () => {
    vi.stubEnv("VITE_UMAMI_WEBSITE_ID", "test")
    vi.stubEnv("VITE_UMAMI_ENDPOINT", "/metrics/send")
    vi.stubGlobal("document", { referrer: "https://example.com/secret?q=private" })
    vi.stubGlobal("location", new URL("https://ecogomel.by/news/story?key=private#token"))
    vi.stubGlobal("screen", { width: 375, height: 812 })
    vi.stubGlobal("navigator", { language: "ru" })
    const send = vi.fn().mockResolvedValue({})
    vi.stubGlobal("fetch", send)
    track()
    const request = send.mock.calls[0][1]
    expect(request.referrerPolicy).toBe("no-referrer")
    expect(request.credentials).toBe("omit")
    expect(JSON.parse(request.body).payload).toMatchObject({
      url: "/news/article",
      referrer: "https://example.com",
    })
    expect(request.body).not.toMatch(/secret|story|private|token/)
    auth.role = "admin"
    track()
    auth.role = "moderator"
    track()
    auth.role = "user"
    vi.stubGlobal("navigator", { doNotTrack: "1" })
    track()
    expect(send).toHaveBeenCalledTimes(1)
  })
})
