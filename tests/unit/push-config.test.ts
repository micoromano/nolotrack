import { describe, it, expect } from "vitest";
import { MARCATORE_FCM, pushNativiDisponibili } from "@/lib/native/push-config";

describe("push nativi disponibili", () => {
  const ua = "Mozilla/5.0 (Linux; Android 14; T612B) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36";
  it("Android senza Firebase: niente registrazione (evita il crash)", () => {
    expect(pushNativiDisponibili("android", ua)).toBe(false);
  });
  it("Android con l'APK compilato con google-services.json", () => {
    expect(pushNativiDisponibili("android", `${ua} ${MARCATORE_FCM}`)).toBe(true);
  });
  it("iOS usa APNs, sempre disponibile; web mai", () => {
    expect(pushNativiDisponibili("ios", "")).toBe(true);
    expect(pushNativiDisponibili("web", MARCATORE_FCM)).toBe(false);
  });
});
