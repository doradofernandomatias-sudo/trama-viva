"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";

type Operation = "deposit" | "withdraw";
type Limits = {
  enabled: boolean;
  min_amount: number;
  max_amount: number;
  fee_fixed?: number;
  fee_percent?: number;
};
type Transfer = { id: string; url: string; account: string; canSend: boolean; requestedAmount: string };
type TransferStatus = {
  status: string;
  amount_in?: string | number | null;
  amount_in_asset?: string | null;
  amount_fee?: string | number | null;
  fee_details?: { total: string | number; asset: string } | null;
  withdraw_anchor_account?: string | null;
  withdraw_memo?: string | null;
  withdraw_memo_type?: string | null;
};

const labels: Record<string, string> = {
  incomplete: "Falta completar el formulario del ancla",
  pending_user_transfer_start: "Esperando la transferencia de prueba",
  pending_user_transfer_complete: "Esperando que termine la transferencia de prueba",
  pending_anchor: "El ancla está procesando la operación",
  pending_stellar: "Esperando confirmación de Stellar",
  pending_external: "Esperando confirmación externa",
  pending_trust: "Esperando la habilitación del activo en Stellar",
  pending_customer_info_update: "El ancla solicita información adicional",
  pending_transaction_info_update: "El ancla solicita datos de la operación",
  completed: "Operación de prueba completada",
  refunded: "Operación de prueba reembolsada",
  expired: "Operación vencida",
  error: "El ancla indicó un error",
  no_market: "No hay mercado disponible",
  too_small: "El monto es menor al mínimo",
  too_large: "El monto supera el máximo",
};
const finalStatuses = new Set(["completed", "refunded", "expired", "error", "no_market", "too_small", "too_large"]);
const money = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 7 });

export default function RetiroPage() {
  const [operation, setOperation] = useState<Operation>("withdraw");
  const [amount, setAmount] = useState("5");
  const [info, setInfo] = useState<Record<Operation, Limits> | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [status, setStatus] = useState<TransferStatus | null>(null);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentHash, setPaymentHash] = useState("");
  const awaitingPayment = status?.status === "pending_user_transfer_start" && Boolean(status.withdraw_anchor_account);
  const limits = info?.[operation];
  const normalizedAmount = amount.trim().replace(",", ".");
  const value = Number(normalizedAmount);
  const valid = limits?.enabled && /^\d{1,7}(?:\.\d{1,7})?$/.test(normalizedAmount) &&
    value >= limits.min_amount && value <= limits.max_amount;
  const estimate = valid && (limits.fee_fixed != null || limits.fee_percent != null)
    ? (limits.fee_fixed ?? 0) + value * (limits.fee_percent ?? 0) / 100
    : null;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/anchor", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setInfo(await response.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("No pudimos consultar el ancla. Recargá la página para reintentar.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!transfer) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      try {
        const response = await fetch(`/api/anchor?id=${encodeURIComponent(id)}`, { signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setStatusError(data.error ?? "No pudimos actualizar el estado.");
          if (response.status === 403) return;
        } else {
          setStatus(data);
          setStatusError("");
          if (finalStatuses.has(data.status)) return;
        }
      } catch {
        if (controller.signal.aborted) return;
        setStatusError("No pudimos actualizar el estado. Reintentando…");
      }
      timer = setTimeout(() => void poll(id), 5000);
    }
    void poll(transfer.id);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [transfer]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    setStatusError("");
    setPaymentError("");
    setPaymentHash("");
    setTransfer(null);
    setStatus(null);
    try {
      const response = await fetch("/api/anchor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, amount: normalizedAmount }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setTransfer({ ...data, requestedAmount: normalizedAmount });
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "No pudimos iniciar la operación.");
    } finally {
      setBusy(false);
    }
  }

  async function sendPayment(id: string) {
    setSending(true);
    setPaymentError("");
    try {
      const response = await fetch(`/api/anchor?id=${encodeURIComponent(id)}`, { method: "PUT" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setPaymentHash(data.hash);
    } catch (err) {
      setPaymentError(err instanceof Error && err.message ? err.message : "No pudimos confirmar el envío.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <Link href="/artesana" className="text-sm font-semibold text-[#2B5B44] underline">
        ← Volver a mi saldo
      </Link>
      <div className="mt-4 rounded-3xl border border-[#D8C8B4] bg-[#FBF8F3] p-6 shadow-sm sm:p-8">
        <p className="inline-block rounded-full bg-[#EFE6D8] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#6E5B4B]">
          Demo · Stellar Testnet
        </p>
        <h1 className="mt-3 font-serif text-3xl font-semibold text-[#1F1916]">Cambiar USDC y pesos</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5B4C40]">
          Probá el flujo de carga y retiro con el ancla de prueba de Stellar. Usa USDC de
          Testnet: no mueve pesos reales ni tu saldo de artesana. No ingreses datos
          personales ni bancarios reales en el formulario.
        </p>

        <form onSubmit={start} className="mt-6 space-y-4">
          <fieldset disabled={busy} className="grid gap-2 rounded-xl border border-[#D8C8B4] p-3">
            <legend className="px-1 text-sm font-semibold text-[#1F1916]">Elegí una operación</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="operation" checked={operation === "withdraw"} onChange={() => setOperation("withdraw")} />
              Retirar a pesos (USDC → ARS)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="operation" checked={operation === "deposit"} onChange={() => setOperation("deposit")} />
              Cargar desde pesos (ARS → USDC)
            </label>
          </fieldset>

          <div>
            <label htmlFor="amount" className="block text-sm font-semibold text-[#1F1916]">Monto de prueba (USDC)</label>
            <input
              id="amount"
              inputMode="decimal"
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              disabled={busy}
              aria-describedby="amount-help"
              className="mt-1 w-full rounded-xl border border-[#D8C8B4] bg-white px-3 py-2.5"
            />
            <p id="amount-help" className="mt-1 text-xs text-[#634F40]">
              {!limits ? "Consultando límites…" : limits.enabled
                ? `Entre ${money.format(limits.min_amount)} y ${money.format(limits.max_amount)} USDC de prueba.`
                : "El ancla no tiene habilitada esta operación."}
            </p>
          </div>

          <p className="rounded-xl bg-[#F5EDE1] p-3 text-sm text-[#57493E]">
            <strong>Comisión de prueba: </strong>
            {estimate !== null
              ? `${money.format(estimate)} USDC estimados.`
              : limits?.fee_fixed != null || limits?.fee_percent != null
                ? "Ingresá un monto válido para estimarla."
                : limits ? "El ancla no publica una estimación previa." : "Consultando el ancla…"}
            {" "}No se cotizan pesos reales en Testnet.
          </p>

          <button
            type="submit"
            disabled={!valid || busy || sending}
            className="w-full rounded-full bg-[#2B5B44] px-5 py-3 text-sm font-semibold text-white hover:bg-[#214735] disabled:opacity-50"
          >
            {busy ? "Conectando con Stellar Testnet…" : "Iniciar operación de prueba"}
          </button>
        </form>

        {error && <p role="alert" className="mt-3 text-sm text-[#8E2B1D]">{error}</p>}

        {transfer && (
          <div className="mt-6 space-y-3 rounded-2xl border border-[#2B5B44]/35 bg-white p-4">
            <a href={transfer.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#2B5B44] underline">
              Abrir formulario del ancla en otra ventana ↗
            </a>
            {(!status || status.status === "incomplete") && status?.amount_in == null && (
              <p className="text-sm text-[#57493E]">
                Si el formulario pide el monto, ingresá {transfer.requestedAmount} USDC de prueba.
              </p>
            )}
            <div role="status" className="text-sm text-[#1E4432]">
              <strong>Estado: </strong>{status ? labels[status.status] ?? status.status : "Consultando…"}
              {status?.amount_in != null && (
                <p>Monto de entrada informado por el ancla: {money.format(Number(status.amount_in))} {status.amount_in_asset?.split(":")[1] ?? "USDC"}.</p>
              )}
              {status?.fee_details && (
                <p>Comisión informada por el ancla: {status.fee_details.total} ({status.fee_details.asset.split(":")[1] ?? status.fee_details.asset}).</p>
              )}
              {!status?.fee_details && status?.amount_fee != null && (
                <p>Comisión informada por el ancla: {status.amount_fee}.</p>
              )}
              {statusError && <p className="text-[#8E2B1D]">{statusError}</p>}
            </div>
            {awaitingPayment && (
              <div className="space-y-2 text-sm text-[#57493E]">
                <p className="break-all">Destino Testnet: {status?.withdraw_anchor_account}</p>
                {status?.withdraw_memo != null && (
                  <p className="break-all">Memo ({status.withdraw_memo_type}): {status.withdraw_memo}</p>
                )}
                {!transfer.canSend ? (
                  <p>Para enviar desde Trama Viva, configurá una cuenta Testnet y cargala con USDC de prueba antes de iniciar el retiro.</p>
                ) : !paymentHash && (
                  <button
                    type="button"
                    onClick={() => void sendPayment(transfer.id)}
                    disabled={sending}
                    className="rounded-full bg-[#2B5B44] px-4 py-2 font-semibold text-white hover:bg-[#214735] disabled:opacity-50"
                  >
                    {sending ? "Enviando USDC de prueba…" : "Enviar USDC al ancla"}
                  </button>
                )}
              </div>
            )}
            {paymentHash && <p role="status" className="break-all text-xs text-[#1E4432]">Pago enviado en Testnet: {paymentHash}</p>}
            {paymentError && <p role="alert" className="text-sm text-[#8E2B1D]">{paymentError}</p>}
            <details className="text-xs text-[#57493E]">
              <summary>Datos de la operación de prueba</summary>
              <p className="mt-1 break-all">Cuenta Testnet: {transfer.account}</p>
              <p className="mt-1 break-all">ID: {transfer.id}</p>
            </details>
          </div>
        )}

        <div className="mt-6 border-t border-[#D8C8B4] pt-4 text-sm leading-relaxed text-[#5B4C40]">
          <strong>En producción:</strong> un ancla argentina como Anclap puede operar
          con CBU/CVU en pesos y requiere verificar identidad. Su rampa publica tarifas
          para el token ARS, no una cotización USDC ↔ ARS. Para usar USDC hace falta
          un paso de conversión y confirmar el monto neto y el tipo de cambio.
        </div>
      </div>
    </section>
  );
}
