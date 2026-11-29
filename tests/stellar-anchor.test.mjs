import assert from "node:assert/strict";
import { test } from "node:test";

const base = process.env.SEP24_SMOKE_BASE_URL;
const endpoint = base && new URL("/api/anchor", base);

test("SEP-24 Testnet starts and tracks USDC deposits and withdrawals", { skip: !base }, async () => {
  const infoResponse = await fetch(endpoint);
  assert.equal(infoResponse.status, 200);
  const info = await infoResponse.json();

  for (const operation of ["deposit", "withdraw"]) {
    const limits = info[operation];
    assert.equal(limits.enabled, true);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, amount: String(limits.min_amount) }),
    });
    assert.equal(response.status, 200);
    const { id, url, account, token } = await response.json();
    assert.equal(new URL(url).origin, "https://anchor-ref-ui-testanchor.stellar.org");
    assert.match(account, /^G[A-Z2-7]{55}$/);
    assert.equal(token, undefined);
    const setCookie = response.headers.get("set-cookie");
    assert.match(setCookie, /HttpOnly/i);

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

  const readStatus = async () => {
    const status = await fetch(statusUrl, { headers });
    assert.equal(status.status, 200);
    return status.json();
  };
  const waiting = await readStatus();
  assert.equal(waiting.status, "pending_user_transfer_start");
  assert.equal(Number(waiting.amount_in), 1.2);
  assert.match(waiting.withdraw_anchor_account, /^G[A-Z2-7]{55}$/);
  assert.ok(waiting.withdraw_memo);
  assert.equal(waiting.withdraw_memo_type, "id");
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
  for (let i = 0; i < 12 && status === "pending_user_transfer_start"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    ({ status } = await readStatus());
  }
  assert.ok(["pending_anchor", "pending_external", "completed"].includes(status), `Anchor status: ${status}`);
  console.log(`Testnet payment ${hash}; anchor status: ${status}`);
});
