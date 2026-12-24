import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { createIngestionScheduler } from "../../src/ingestion/ingestion-scheduler.ts";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settled) => {
    resolve = settled;
  });
  return { promise, resolve };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

test("reconciles immediately without overlap and waits ten seconds after completion", async () => {
  const first = deferred();
  const second = deferred();
  const work = [first, second];
  let calls = 0;
  const scheduler = createIngestionScheduler({
    reconcile: async () => {
      const call = calls;
      calls += 1;
      await work[call]?.promise;
    },
  });

  await scheduler.start();
  await flushPromises();
  expect(calls).toBe(1);
  expect(jest.getTimerCount()).toBe(0);

  first.resolve();
  expect(await scheduler.waitForFirstReconciliation()).toEqual({ ok: true });
  await flushPromises();
  jest.advanceTimersByTime(9999);
  await flushPromises();
  expect(calls).toBe(1);

  jest.advanceTimersByTime(1);
  await flushPromises();
  expect(calls).toBe(2);
  expect(jest.getTimerCount()).toBe(0);

  second.resolve();
  await flushPromises();
  expect(jest.getTimerCount()).toBe(1);

  await scheduler.stop();
  expect(jest.getTimerCount()).toBe(0);
});

test("stop waits for an active reconciliation and does not schedule another", async () => {
  const work = deferred();
  let stopSettled = false;
  const scheduler = createIngestionScheduler({ reconcile: () => work.promise });

  await scheduler.start();
  await flushPromises();
  const stopping = scheduler.stop().finally(() => {
    stopSettled = true;
  });
  await flushPromises();
  expect(stopSettled).toBe(false);

  work.resolve();
  await stopping;
  expect(jest.getTimerCount()).toBe(0);
});

test("reports a failure, keeps the loop running, and stays unready until a retry succeeds", async () => {
  const failure = new Error("reconciliation failed");
  const errors: Error[] = [];
  let attempts = 0;
  const scheduler = createIngestionScheduler({
    onError: (error) => errors.push(error),
    reconcile: () => {
      attempts += 1;
      return attempts === 1 ? Promise.reject(failure) : Promise.resolve();
    },
  });

  await scheduler.start();
  await flushPromises();
  expect(errors).toEqual([failure]);

  let settled = false;
  const ready = scheduler.waitForFirstReconciliation().finally(() => {
    settled = true;
  });
  await flushPromises();
  expect(settled).toBe(false);

  jest.advanceTimersByTime(9999);
  await flushPromises();
  expect(attempts).toBe(1);

  jest.advanceTimersByTime(1);
  await flushPromises();
  expect(await ready).toEqual({ ok: true });
  await scheduler.stop();
});
