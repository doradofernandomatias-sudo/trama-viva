import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  StellarToml,
  TransactionBuilder,
  WebAuth,
} from "@stellar/stellar-sdk";
import { z } from "zod";

export const operationSchema = z.enum(["deposit", "withdraw"]);
type OperationName = z.infer<typeof operationSchema>;

const domain = "testanchor.stellar.org";
const assetCode = "USDC";
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const limitsSchema = z.object({
  enabled: z.boolean(),
  min_amount: z.number().nonnegative(),
  max_amount: z.number().positive(),
  fee_fixed: z.number().nonnegative().optional(),
  fee_percent: z.number().nonnegative().optional(),
});
const infoSchema = z.object({
  deposit: z.object({ USDC: limitsSchema }),
  withdraw: z.object({ USDC: limitsSchema }),
  fee: z.object({ enabled: z.boolean() }).optional(),
});
const amountSchema = z.union([z.string(), z.number()]);
const transactionSchema = z.object({
  id: z.string(),
  status: z.string(),
  amount_in: amountSchema.nullish(),
  amount_in_asset: z.string().nullish(),
  amount_out: amountSchema.nullish(),
  amount_out_asset: z.string().nullish(),
  amount_fee: amountSchema.nullish(),
  fee_details: z.object({ total: amountSchema, asset: z.string() }).nullish(),
});

function anchorEndpoint(endpoint: string | undefined) {
  const url = new URL(endpoint ?? "");
  if (url.origin !== `https://${domain}`) throw new Error("Invalid anchor endpoint");
  return url;
}

async function discover() {
  const toml = await StellarToml.Resolver.resolve(domain, { timeout: 10_000 });
  const issuer = toml.CURRENCIES?.find(({ code }) => code === assetCode)?.issuer;
  if (toml.NETWORK_PASSPHRASE !== Networks.TESTNET || !toml.SIGNING_KEY || !issuer) {
    throw new Error("Invalid Testnet anchor configuration");
  }
  return {
    auth: anchorEndpoint(toml.WEB_AUTH_ENDPOINT),
    transfer: anchorEndpoint(toml.TRANSFER_SERVER_SEP0024).href.replace(/\/$/, ""),
    signingKey: toml.SIGNING_KEY,
    issuer,
  };
}

async function anchorJson(url: string | URL, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Anchor returned HTTP ${response.status}`);
  return response.json();
}

async function readInfo(transfer: string) {
  return infoSchema.parse(await anchorJson(`${transfer}/info`));
}

export async function getAnchorInfo() {
  const { transfer } = await discover();
  const info = await readInfo(transfer);
  return { deposit: info.deposit.USDC, withdraw: info.withdraw.USDC };
}

async function demoAccount(issuer: string) {
  const secret = process.env.SEP24_TESTNET_SECRET_KEY;
  const key = secret ? Keypair.fromSecret(secret) : Keypair.random();
  if (!secret) {
    await anchorJson(`https://friendbot.stellar.org/?addr=${key.publicKey()}`);
  }
  const account = await horizon.loadAccount(key.publicKey());
  if (!account.balances.some((balance) =>
    balance.asset_type === "credit_alphanum4" &&
    balance.asset_code === assetCode &&
    balance.asset_issuer === issuer
  )) {
    const trustline = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(Operation.changeTrust({ asset: new Asset(assetCode, issuer) }))
      .setTimeout(30)
      .build();
    trustline.sign(key);
    await horizon.submitTransaction(trustline);
  }
  return key;
}

async function authenticate(anchor: Awaited<ReturnType<typeof discover>>, key: Keypair) {
  const challengeUrl = new URL(anchor.auth);
  challengeUrl.searchParams.set("account", key.publicKey());
  challengeUrl.searchParams.set("home_domain", domain);
  const { transaction, network_passphrase } = z.object({
    transaction: z.string(),
    network_passphrase: z.string().optional(),
  }).parse(await anchorJson(challengeUrl));
  if (network_passphrase && network_passphrase !== Networks.TESTNET) {
    throw new Error("Unexpected challenge network");
  }
  const { tx, clientAccountID } = WebAuth.readChallengeTx(
    transaction, anchor.signingKey, Networks.TESTNET, domain, anchor.auth.host,
  );
  if (clientAccountID !== key.publicKey()) throw new Error("Unexpected challenge account");
  tx.sign(key);
  const { token } = z.object({ token: z.string().min(1) }).parse(await anchorJson(anchor.auth, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transaction: tx.toXDR() }),
  }));
  return token;
}

export async function startTransfer(operation: OperationName, amount: string) {
  const anchor = await discover();
  const info = await readInfo(anchor.transfer);
  const limits = info[operation].USDC;
  if (!limits.enabled || Number(amount) < limits.min_amount || Number(amount) > limits.max_amount) {
    return null;
  }

  const key = await demoAccount(anchor.issuer);
  const token = await authenticate(anchor, key);
  const form = new FormData();
  form.set("account", key.publicKey());
  form.set("asset_code", assetCode);
  form.set("asset_issuer", anchor.issuer);
  form.set("amount", amount);
  form.set("lang", "es");
  const result = z.object({
    type: z.literal("interactive_customer_info_needed"),
    id: z.uuid(),
    url: z.url(),
  }).parse(await anchorJson(`${anchor.transfer}/transactions/${operation}/interactive`, {
    method: "POST",
    body: form,
    headers: { Authorization: `Bearer ${token}` },
  }));
  const interactiveUrl = new URL(result.url);
  if (interactiveUrl.origin !== "https://anchor-ref-ui-testanchor.stellar.org") {
    throw new Error("Invalid interactive anchor origin");
  }
  return { id: result.id, url: interactiveUrl.href, token, account: key.publicKey() };
}

export async function getTransfer(id: string, token: string) {
  const { transfer } = await discover();
  const url = new URL(`${transfer}/transaction`);
  url.searchParams.set("id", id);
  url.searchParams.set("lang", "es");
  const { transaction } = z.object({ transaction: transactionSchema }).parse(
    await anchorJson(url, { headers: { Authorization: `Bearer ${token}` } }),
  );
  if (transaction.id !== id) throw new Error("Unexpected transaction ID");
  return transaction;
}
