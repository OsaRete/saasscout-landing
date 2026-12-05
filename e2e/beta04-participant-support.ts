import { spawnSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { createParticipantReceipt, parseParticipantReceipt } from "../lib/validation/participant-receipt";

export async function checkParticipantReceipt(page: Page, publicPath: string, requestId: string) {
  const heading = page.getByRole("heading", { name: "Private submission receipt" });
  await expect(heading).toBeVisible();
  const code = (await heading.locator("..").locator("code").textContent()) ?? "";
  const parsed = await parseParticipantReceipt(code);
  expect(Boolean(parsed && parsed.requestId === requestId)).toBe(true);
  const run = (action: string, receipt: string) => spawnSync(process.execPath, [
    "scripts/beta04-participant-receipt.mjs", action, "disposable",
  ], { input: receipt, encoding: "utf8", timeout: 15000 });
  const unrelated = await createParticipantReceipt(parsed!.method, publicPath.split("/").pop()!);
  // Neither a raw database request identifier nor a distinct receipt for
  // the same publication can authorize removing the accepted response.
  expect(run("erase", requestId).status).toBe(1);
  expect(run("erase", unrelated.code).status).toBe(2);
  const match = run("locate", code);
  expect(match.status).toBe(0);
  expect(match.stdout.includes(code)).toBe(false);
  return () => {
    const result = run("erase", code);
    expect(result.status).toBe(0);
    expect(result.stdout.includes(code)).toBe(false);
    expect(run("locate", code).status).toBe(2);
  };
}
