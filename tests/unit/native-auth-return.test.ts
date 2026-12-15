import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";

const { addListener, getLaunchUrl } = vi.hoisted(() => ({
  addListener: vi.fn(() => Promise.resolve({ remove: vi.fn() })),
  getLaunchUrl: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("@capacitor/app", () => ({ App: { addListener, getLaunchUrl } }));
vi.mock("@/lib/native/platform", () => ({ isNativo: () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import NativeAuthReturn from "@/components/native-auth-return";

describe("ritorno dal login Google nell'app", () => {
  beforeEach(() => {
    addListener.mockClear();
    getLaunchUrl.mockClear();
  });

  it("ascolta appUrlOpen e controlla l'URL di avvio", () => {
    render(createElement(NativeAuthReturn));
    expect(addListener).toHaveBeenCalledWith("appUrlOpen", expect.any(Function));
    expect(getLaunchUrl).toHaveBeenCalled();
  });

  it("è montato nel layout principale, quindi anche su /login", () => {
    const layout = readFileSync(path.resolve(__dirname, "../../app/layout.tsx"), "utf8");
    expect(layout).toMatch(/<NativeAuthReturn\s*\/>/);
    const bridge = readFileSync(path.resolve(__dirname, "../../components/native-bridge.tsx"), "utf8");
    expect(bridge).not.toContain('"appUrlOpen"'); // un solo gestore, niente doppio scambio
  });
});
