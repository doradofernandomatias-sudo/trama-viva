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
