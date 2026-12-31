// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Tape } from "@/lib/tape";
import type { Health, Models, Policies } from "@/lib/types";

import { DarkroomProvider, useDarkroom } from "./DarkroomProvider";

const { getHealth, getPolicies, getModels, staticDemo, loadTape } = vi.hoisted(() => ({
  getHealth: vi.fn(),
  getPolicies: vi.fn(),
  getModels: vi.fn(),
  staticDemo: vi.fn(() => false),
  loadTape: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  getHealth,
  getPolicies,
  getModels,
}));

vi.mock("@/lib/demo", () => ({
  staticDemo,
}));

vi.mock("@/lib/staticApi", () => ({
  loadTape,
}));

const policies = { default: "adult-granular", policies: [] } as Policies;
const models = { checkpoints: [], default_checkpoint: null, loras: [], vaes: [], workflows: [], samplers: [], schedulers: [] } as Models;

function health(version: string): Health {
  return {
    version,
    backends: { comfyui: true, ollama: true, singguard: true, nudenet: true, age: true },
    policies: ["adult-granular"],
    default_policy: "adult-granular",
    thinking: "cascade",
    nsfw_allowed: true,
    sfw_available: true,
    devmode: false,
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function Probe() {
  const room = useDarkroom();
  return (
    <>
      <span data-testid="health">{room.health?.version ?? ""}</span>
      <span data-testid="error">{room.error ?? ""}</span>
      <span data-testid="tape">{room.tape?.generated_at ?? ""}</span>
      <button type="button" onClick={room.reload}>
        Reload
      </button>
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  getHealth.mockReset();
  getPolicies.mockReset();
  getModels.mockReset();
  staticDemo.mockReset();
  staticDemo.mockReturnValue(false);
  loadTape.mockReset();
});

describe("DarkroomProvider health poll", () => {
  it("keeps a newer health poll when an older one answers later", async () => {
    vi.useFakeTimers();
    const boot = deferred<Health>();
    const slow = deferred<Health>();
    const fast = deferred<Health>();
    getHealth.mockImplementationOnce(() => boot.promise).mockImplementationOnce(() => slow.promise).mockImplementationOnce(() => fast.promise);
    getPolicies.mockResolvedValue(policies);
    getModels.mockResolvedValue(models);

    render(
      <DarkroomProvider>
        <Probe />
      </DarkroomProvider>,
    );
    await act(async () => {
      boot.resolve(health("boot"));
    });
    expect(screen.getByTestId("health").textContent).toBe("boot");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await act(async () => {
      fast.resolve(health("newer"));
    });
    expect(screen.getByTestId("health").textContent).toBe("newer");
    await act(async () => {
      slow.resolve(health("older"));
    });
    expect(screen.getByTestId("health").textContent).toBe("newer");
  });

  it("does not clear a catalogue error from a later health poll", async () => {
    vi.useFakeTimers();
    const boot = deferred<Health>();
    const hung = deferred<Policies>();
    let calls = 0;
    getHealth.mockImplementation(() => {
      calls += 1;
      return calls === 1 ? boot.promise : Promise.resolve(health("polled"));
    });
    getPolicies.mockImplementationOnce(() => Promise.reject(new Error("policies down"))).mockImplementation(() => hung.promise);
    getModels.mockResolvedValue(models);

    render(
      <DarkroomProvider>
        <Probe />
      </DarkroomProvider>,
    );
    await act(async () => {
      boot.resolve(health("boot"));
    });
    expect(screen.getByTestId("error").textContent).toBe("policies down");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByTestId("health").textContent).toBe("polled");
    expect(screen.getByTestId("error").textContent).toBe("policies down");
  });

  it("keeps a failed reload's error across a health poll and retries the catalogue", async () => {
    vi.useFakeTimers();
    const retry = deferred<Policies>();
    getHealth
      .mockResolvedValueOnce(health("boot"))
      .mockResolvedValueOnce(health("boot"))
      .mockResolvedValue(health("polled"));
    getPolicies
      .mockResolvedValueOnce(policies)
      .mockRejectedValueOnce(new Error("reload failed"))
      .mockImplementationOnce(() => retry.promise);
    getModels.mockResolvedValue(models);

    render(
      <DarkroomProvider>
        <Probe />
      </DarkroomProvider>,
    );
    await act(async () => {});
    expect(screen.getByTestId("health").textContent).toBe("boot");
    expect(screen.getByTestId("error").textContent).toBe("");

    await act(async () => {
      screen.getByRole("button", { name: "Reload" }).click();
    });
    expect(screen.getByTestId("error").textContent).toBe("reload failed");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByTestId("health").textContent).toBe("polled");
    expect(screen.getByTestId("error").textContent).toBe("reload failed");
    expect(getPolicies).toHaveBeenCalledTimes(3);

    await act(async () => {
      retry.resolve(policies);
    });
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("ignores a stale loadTape() result after reload cancels the earlier effect", async () => {
    staticDemo.mockReturnValue(true);
    const firstTape = deferred<Tape>();
    const secondTape = deferred<Tape>();
    getHealth.mockResolvedValue(health("demo"));
    getPolicies.mockResolvedValue(policies);
    getModels.mockResolvedValue(models);
    loadTape.mockImplementationOnce(() => firstTape.promise).mockImplementationOnce(() => secondTape.promise);

    render(
      <DarkroomProvider>
        <Probe />
      </DarkroomProvider>,
    );
    await act(async () => {});
    expect(loadTape).toHaveBeenCalledTimes(1);

    await act(async () => {
      screen.getByRole("button", { name: "Reload" }).click();
    });
    expect(loadTape).toHaveBeenCalledTimes(2);

    await act(async () => {
      secondTape.resolve({ generated_at: "fresh" } as unknown as Tape);
    });
    expect(screen.getByTestId("tape").textContent).toBe("fresh");

    await act(async () => {
      firstTape.resolve({ generated_at: "stale" } as unknown as Tape);
    });
    expect(screen.getByTestId("tape").textContent).toBe("fresh");
  });

  it("reloads the catalogue after ComfyUI transitions down then back up", async () => {
    vi.useFakeTimers();
    const down: Health = { ...health("down"), backends: { ...health("down").backends, comfyui: false } };
    getHealth
      .mockResolvedValueOnce(health("boot"))
      .mockResolvedValueOnce(down)
      .mockResolvedValue(health("recovered"));
    getPolicies.mockResolvedValue(policies);
    getModels.mockResolvedValue(models);

    render(
      <DarkroomProvider>
        <Probe />
      </DarkroomProvider>,
    );
    await act(async () => {});
    expect(getModels).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByTestId("health").textContent).toBe("down");
    expect(getModels).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByTestId("health").textContent).toBe("recovered");
    expect(getModels).toHaveBeenCalledTimes(2);
  });
});
