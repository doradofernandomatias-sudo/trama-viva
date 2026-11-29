import assert from "node:assert/strict";
import { test } from "node:test";

const base = process.env.SEP24_SMOKE_BASE_URL;
const endpoint = base && new URL("/api/anchor", base);

test("The artesana can request a clearly labeled gross ARS reference", { skip: !base }, async () => {
  const quoteUrl = new URL(endpoint);
  quoteUrl.searchParams.set("quoteUsdc", "1");
  const response = await fetch(quoteUrl);
  assert.equal(response.status, 200);
  const { grossArs, source } = await response.json();
  assert.ok(Number.isFinite(grossArs) && grossArs > 0);
  assert.ok(["stellar_market", "static_reference"].includes(source));
  if (source === "static_reference") assert.equal(grossArs, 1215);
  quoteUrl.searchParams.set("quoteUsdc", "0");
  assert.equal((await fetch(quoteUrl)).status, 400);
  console.log(`Read-only 1 USDC reference: ${grossArs} ARS (${source})`);
});

test("SEP-24 Testnet starts and tracks USDC deposits and withdrawals", { skip: !base }, async () => {
  const infoResponse = await fetch(endpoint);
  assert.equal(infoResponse.status, 200);
  const info = await infoResponse.json();
  assert.equal(info.transfer, undefined);
  assert.equal(info.receipt, undefined);

  for (const operation of ["deposit", "withdraw"]) {
    const limits = info[operation];
    assert.equal(limits.enabled, true);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, amount: String(limits.min_amount) }),
    });
    assert.equal(response.status, 200);
    const { id, url, account, token, canSend } = await response.json();
    assert.equal(new URL(url).origin, "https://anchor-ref-ui-testanchor.stellar.org");
    assert.match(account, /^G[A-Z2-7]{55}$/);
    assert.equal(token, undefined);
    const setCookie = response.headers.get("set-cookie");
    assert.match(setCookie, /HttpOnly/i);
    const resumed = await fetch(endpoint, { headers: { Cookie: setCookie.split(";")[0] } });
    assert.equal(resumed.status, 200);
    assert.deepEqual((await resumed.json()).transfer, {
      id, url, account, canSend, operation, requestedAmount: String(limits.min_amount),
    });

    const statusUrl = new URL(endpoint);
    statusUrl.searchParams.set("id", id);
    assert.equal((await fetch(statusUrl)).status, 403);
    const statusResponse = await fetch(statusUrl, {
      headers: { Cookie: setCookie.split(";")[0] },
    });
    assert.equal(statusResponse.status, 200);
    const transaction = await statusResponse.json();
    assert.equal(transaction.id, id);
    assert.equal(transaction.status, "incomplete");
    assert.equal(transaction.terminal, false);
    assert.equal(statusResponse.headers.get("set-cookie"), null);
  }

  const invalidResponse = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation: "withdraw", amount: "0" }),
  });
  assert.equal(invalidResponse.status, 400);
});

test("A funded Testnet demo account pays the withdrawal amount confirmed by the anchor", {
  skip: !base || process.env.SEP24_SMOKE_WITHDRAWAL !== "1",
  timeout: 120_000,
}, async () => {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation: "withdraw", amount: "1.05" }),
  });
  assert.equal(response.status, 200);
  const { id, url, canSend } = await response.json();
  assert.equal(canSend, true);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const statusUrl = new URL(endpoint);
  statusUrl.searchParams.set("id", id);
  const headers = { Cookie: cookie };
  const pay = (cookieHeaders) => fetch(statusUrl, { method: "PUT", headers: cookieHeaders });
  assert.equal((await pay({})).status, 403);
  assert.equal((await pay(headers)).status, 409);

  const hosted = "https://anchor-reference-server-testanchor.stellar.org";
  const token = new URL(url).searchParams.get("token");
  const session = await fetch(`${hosted}/start`, {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(session.status, 200);
  const { sessionId } = await session.json();
  assert.ok(sessionId);
  const submitted = await fetch(`${hosted}/submit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sessionId}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: "1.2", name: "Demo", surname: "Test", email: "demo@example.com",
      bank: "Test Bank", account: "123456789",
    }),
  });
  assert.equal(submitted.status, 200);

  let receiptCookie;
  const readStatus = async () => {
    const status = await fetch(statusUrl, { headers });
    assert.equal(status.status, 200);
    const result = await status.json();
    if (result.status === "completed") {
      assert.equal(result.terminal, true);
      const setCookie = status.headers.get("set-cookie") ?? "";
      assert.match(setCookie, /^sep24-demo=receipt%3A[^;]+;.*Path=\/api\/anchor;.*HttpOnly/i);
      receiptCookie = setCookie.split(";")[0];
    }
    return result;
  };
  const waiting = await readStatus();
  assert.equal(waiting.status, "pending_user_transfer_start");
  assert.equal(Number(waiting.amount_in), 1.2);
  assert.match(waiting.withdraw_anchor_account, /^G[A-Z2-7]{55}$/);
  assert.ok(waiting.withdraw_memo);
  assert.equal(waiting.withdraw_memo_type, "id");
  const reload = await fetch(endpoint, { headers });
  assert.equal(reload.status, 200);
  const { transfer: restored } = await reload.json();
  assert.equal(restored.id, id);
  assert.equal(restored.operation, "withdraw");
  assert.equal(restored.requestedAmount, "1.05");
  assert.equal(restored.canSend, true);
  assert.deepEqual(await readStatus(), waiting);
  const paid = await pay(headers);
  assert.equal(paid.status, 200);
  const { hash } = await paid.json();
  assert.match(hash, /^[a-f0-9]{64}$/);
  const retry = await pay(headers);
  if (retry.status === 200) assert.equal((await retry.json()).hash, hash);
  else assert.equal(retry.status, 409);

  const horizon = "https://horizon-testnet.stellar.org";
  const transaction = await fetch(`${horizon}/transactions/${hash}`).then((res) => res.json());
  assert.equal(transaction.successful, true);
  assert.equal(transaction.memo, waiting.withdraw_memo);
  const operations = await fetch(`${horizon}/transactions/${hash}/operations`).then((res) => res.json());
  const [payment] = operations._embedded.records;
  assert.equal(payment.type, "payment");
  assert.equal(payment.to, waiting.withdraw_anchor_account);
  assert.equal(payment.asset_code, "USDC");
  assert.equal(Number(payment.amount), 1.2);

  let status = "pending_user_transfer_start";
  for (let i = 0; i < 22 && status !== "completed"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    ({ status } = await readStatus());
  }
  assert.ok(["pending_anchor", "pending_external", "completed"].includes(status), `Anchor status: ${status}`);
  console.log(`Testnet payment ${hash}; anchor status: ${status}`);
  assert.equal(status, "completed");
  const receiptHeaders = { Cookie: receiptCookie };
  const returned = await fetch(endpoint, { headers: receiptHeaders });
  assert.equal(returned.status, 200);
  const { transfer: active, receipt } = await returned.json();
  assert.equal(active, undefined);
  assert.equal(receipt.id, id);
  assert.equal(receipt.operation, "withdraw");
  assert.equal(receipt.status, "completed");
  assert.equal(Number(receipt.amount_in), 1.2);
  assert.ok(Number(receipt.amount_out) > 0);
  assert.ok(receipt.stellar_transaction_id?.split(",").map((value) => value.trim()).includes(hash));
  assert.equal((await pay(receiptHeaders)).status, 403);
});
