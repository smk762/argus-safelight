// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GenerateHandlers } from "@/lib/api";
import type { GenerationRecord, Preflight } from "@/lib/types";

import { ComposeProvider, useCompose, type Compose } from "./ComposeProvider";

const calls = vi.hoisted(() => ({
  preflight: [] as ((value: unknown) => void)[],
  generate: [] as { handlers: GenerateHandlers; resolve: (record: GenerationRecord) => void }[],
  push: vi.fn(),
  replace: vi.fn(),
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: calls.push, replace: calls.replace }),
  usePathname: () => calls.pathname,
}));
vi.mock("./DarkroomProvider", () => ({ useDarkroom: () => ({ health: null, policies: null, models: null, error: null }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  preflight: () => new Promise((resolve) => calls.preflight.push(resolve)),
  generate: (_request: unknown, handlers: GenerateHandlers) =>
    new Promise<GenerationRecord>((resolve) => {
      calls.generate.push({ handlers, resolve });
    }),
}));

const verdict = (name: string) => ({ name, enforcing_policy: "default", advisory_policies: [], outcome: "ok" }) as unknown as Preflight;

const seen: { compose: Compose | null } = { compose: null };
function Probe() {
  const value = useCompose();
  useEffect(() => {
    seen.compose = value;
  });
  return null;
}
const compose = () => seen.compose!;

afterEach(() => {
  cleanup();
  calls.preflight.length = 0;
  calls.generate.length = 0;
  calls.push.mockReset();
  calls.replace.mockReset();
  calls.pathname = "/";
});

describe("pre-flight in the compose provider", () => {
  it("shows the latest check's verdict, though an earlier check answers last", async () => {
    render(
      <ComposeProvider>
        <Probe />
      </ComposeProvider>,
    );
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = compose().check();
    });
    act(() => compose().update({ userPrompt: "a flat green field" }));
    act(() => {
      second = compose().check();
    });
    await act(async () => {
      calls.preflight[1](verdict("newer"));
      await second;
    });
    await act(async () => {
      calls.preflight[0](verdict("older"));
      await first;
    });
    expect(compose().preflight.result).toEqual(verdict("newer"));
  });

  it("keeps the generation's own pre-flight over a manual check that answers after Generate", async () => {
    render(
      <ComposeProvider>
        <Probe />
      </ComposeProvider>,
    );
    let pending!: Promise<unknown>;
    act(() => {
      pending = compose().check();
    });
    act(() => compose().start());
    act(() => calls.generate[0].handlers.onPreflight?.(verdict("generation")));
    await act(async () => {
      calls.preflight[0](verdict("manual"));
      await pending;
    });
    expect(compose().preflight.result).toEqual(verdict("generation"));
  });

  it("keeps a manual check run after Generate over the stream's own pre-flight that arrives later", async () => {
    render(
      <ComposeProvider>
        <Probe />
      </ComposeProvider>,
    );
    act(() => compose().start());
    act(() => compose().update({ userPrompt: "a flat green field" }));
    let pending!: Promise<unknown>;
    act(() => {
      pending = compose().check();
    });
    await act(async () => {
      calls.preflight[0](verdict("manual"));
      await pending;
    });
    act(() => calls.generate[0].handlers.onPreflight?.(verdict("generation")));
    expect(compose().preflight.result).toEqual(verdict("manual"));
  });

  it("redirects to the new record only when the user is still on the live view", async () => {
    const { rerender } = render(
      <ComposeProvider>
        <Probe />
      </ComposeProvider>,
    );
    act(() => compose().start());
    calls.pathname = "/history";
    rerender(
      <ComposeProvider>
        <Probe />
      </ComposeProvider>,
    );
    await act(async () => {
      calls.generate[0].resolve({ id: "rec-away" } as GenerationRecord);
    });
    expect(calls.replace).not.toHaveBeenCalled();

    calls.pathname = "/";
    rerender(
      <ComposeProvider>
        <Probe />
      </ComposeProvider>,
    );
    act(() => compose().start());
    await act(async () => {
      calls.generate[1].resolve({ id: "rec-here" } as GenerationRecord);
    });
    expect(calls.replace).toHaveBeenCalledWith("/record/rec-here");
  });
});
