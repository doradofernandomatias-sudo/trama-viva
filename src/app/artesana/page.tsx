"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  DEMO_ACCOUNTS,
  DemoAccount,
  getStoredDemoAccount,
  setStoredDemoRole,
} from "@/lib/auth/demo-auth";
import {
  StoredPasskeyInfo,
  getStoredPasskey,
  isWebAuthnAvailable,
  registerDevicePasskey,
  verifyDevicePasskey,
} from "@/lib/auth/passkey-client";

interface PendingStatus {
  artisanAddress: string;
  contractId: string;
  pendingStroops: string;
  pendingUsdcFormatted: string;
  chainMode: "soroban_testnet" | "preview_local";
}

interface ClaimResult {
  txHash: string;
  claimedStroops: string;
  claimedUsdcFormatted: string;
  artisanAddress: string;
  explorerTxUrl: string;
  chainMode: "soroban_testnet" | "preview_local";
}

interface ArsReference {
  amountUsdc: string;
  grossArs: number;
  source: "stellar_market" | "static_reference";
}

export default function ArtesanaClaimPage() {
  const [status, setStatus] = useState<PendingStatus | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [demoAccount, setDemoAccount] = useState<DemoAccount | null>(null);

  // Passkey biométrica no-custodial (WebAuthn secp256r1)
  const [passkey, setPasskey] = useState<StoredPasskeyInfo | null>(null);
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [passkeyMsg, setPasskeyMsg] = useState<string | null>(null);

  // Salida opcional a Pesos vía Anchor SEP-24
  const [payoutRail, setPayoutRail] = useState<"usdc_wallet" | "sep24_ars">(
    "usdc_wallet"
  );
  const [arsReference, setArsReference] = useState<ArsReference | null>(null);
  const pendingUsdc = status?.pendingUsdcFormatted;
  const retiroHref = pendingUsdc && Number(pendingUsdc) > 0
    ? `/retiro?mode=withdraw&amount=${encodeURIComponent(pendingUsdc)}`
    : "/retiro?mode=withdraw";
  const activeReference = arsReference?.amountUsdc === pendingUsdc ? arsReference : null;

  async function refreshPendingBalance() {
    setLoadingBalance(true);
    try {
      const res = await fetch("/api/claim", { cache: "no-store" });
      const data = (await res.json()) as { status?: PendingStatus };
      if (data.status) setStatus(data.status);
    } finally {
      setLoadingBalance(false);
    }
  }

  useEffect(() => {
    let active = true;
    const syncLocal = () => {
      setDemoAccount(getStoredDemoAccount());
      setPasskey(getStoredPasskey());
      setPasskeySupported(isWebAuthnAvailable());
    };
    const timer = window.setTimeout(syncLocal, 0);
    window.addEventListener("trama-auth-change", syncLocal);

    fetch("/api/claim", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ status?: PendingStatus }>)
      .then((data) => {
        if (active && data.status) setStatus(data.status);
      })
      .finally(() => {
        if (active) setLoadingBalance(false);
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("trama-auth-change", syncLocal);
    };
  }, []);

  useEffect(() => {
    if (!pendingUsdc || Number(pendingUsdc) <= 0) return;
    const controller = new AbortController();
    fetch(`/api/anchor?quoteUsdc=${encodeURIComponent(pendingUsdc)}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json() as Omit<ArsReference, "amountUsdc">;
        if (!controller.signal.aborted) setArsReference({ ...data, amountUsdc: pendingUsdc });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [pendingUsdc]);

  async function handleRegisterPasskey() {
    setError(null);
    setPasskeyMsg(null);
    try {
      const created = await registerDevicePasskey(
        demoAccount?.personOrEntity || "Fabricio Lizarraga"
      );
      setPasskey(created);
      setPasskeyMsg(
        "Passkey biométrica creada en el chip seguro de tu dispositivo (secp256r1 / Soroban Smart Wallet)."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo registrar la Passkey en este dispositivo."
      );
    }
  }

  async function handleClaim() {
    setLoading(true);
    setError(null);
    try {
      // Si el dispositivo ya vinculó su Passkey biométrica, exige huella/PIN real antes de liberar fondos
      if (passkey) {
        const verified = await verifyDevicePasskey(passkey.credentialId);
        if (!verified) {
          throw new Error("Autorización biométrica cancelada.");
        }
      }

      const res = await fetch("/api/claim", { method: "POST" });
      const data = (await res.json()) as { claim?: ClaimResult; error?: string };
      if (!res.ok || !data.claim) {
        throw new Error(data.error || "No se pudo ejecutar el retiro");
      }
      setResult(data.claim);
      await refreshPendingBalance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <div className="rounded-3xl border border-[#D8C8B4] bg-[#FBF8F3] p-6 shadow-sm sm:p-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3D6C5] bg-white px-3.5 py-2.5 text-xs">
          {demoAccount?.role === "artesana" ? (
            <>
              <span className="font-semibold text-[#1E4432]">
                ✓ Sesión activa: {demoAccount.personOrEntity} (Ley 7.237 #SAL-1042)
              </span>
              <Link
                href="/creador/fabricio-lizarraga"
                className="font-semibold text-[#A64429] underline"
              >
                Ver mi vitrina pública →
              </Link>
            </>
          ) : (
            <>
              <span className="text-[#57493E]">
                Demo Jurado · Perfil creador listo:
              </span>
              <button
                type="button"
                onClick={() => setStoredDemoRole("artesana")}
                className="cursor-pointer rounded-full bg-[#191411] px-3 py-1 font-semibold text-white hover:bg-[#382E28]"
              >
                Ingresar 1 clic como {DEMO_ACCOUNTS.artesana.personOrEntity} →
              </button>
            </>
          )}
        </div>

        <span className="inline-block rounded-full bg-[#EFE6D8] px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[#6E5B4B]">
          Custodia sin intermediarios · Soroban + Passkeys
        </span>

        <h1 className="mt-3 font-serif text-3xl font-bold text-[#191411] sm:text-4xl">
          Retiro directo para el artesano/a
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[#5B4C40]">
          El <strong>contrato inteligente Soroban</strong> resguarda tu
          porcentaje de cada venta o donación en su propio balance (con vigencia
          extendida a 365 días), sin pasar jamás por cuentas bancarias de
          terceros ni generar custodia PSAV.
        </p>

        {/* Tarjeta en vivo del saldo custodiado */}
        <div className="mt-5 rounded-2xl border border-[#2B5B44]/30 bg-[#EBF4EE] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2B5B44]">
            Saldo custodiado hoy en el contrato Soroban
          </p>
          <p className="mt-1 font-serif text-4xl font-bold text-[#1E4432]">
            {loadingBalance
              ? "Consultando red…"
              : `${status?.pendingUsdcFormatted || "0.00"} USDC`}
          </p>
          {activeReference && (
            <p className="mt-1 text-xs font-medium text-[#2B5B44]">
              Referencia bruta: ≈ {activeReference.grossArs.toLocaleString("es-AR", { maximumFractionDigits: 2 })} tokens ARS
              {activeReference.source === "stellar_market" ? " según el mercado de Stellar" : " con un tipo de cambio fijo de referencia"}.
              No incluye comisiones y no es una cotización bancaria.
            </p>
          )}
          {status?.artisanAddress && (
            <p className="mt-2 font-mono text-[10px] break-all text-[#3B5E4C]">
              Beneficiario exclusivo on-chain: {status.artisanAddress}
            </p>
          )}
        </div>

        {/* Seguridad No-Custodial: Passkey Biométrica WebAuthn */}
        <div className="mt-4 rounded-2xl border border-[#DED2C2] bg-white p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-[#191411]">
                🔐 Firma Biométrica No-Custodial (WebAuthn Passkey)
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B5B4E]">
                {passkey
                  ? `Passkey activa en este dispositivo (${passkey.label}) · Requerirá huella/PIN al retirar.`
                  : "Vinculá tu huella digital o PIN del celular para autorizar retiros sin frases semilla."}
              </p>
            </div>
            {passkey ? (
              <span className="rounded-full bg-[#E9F2EC] px-3 py-1 text-[11px] font-semibold text-[#1E4432]">
                Passkey activa ✓
              </span>
            ) : (
              passkeySupported && (
                <button
                  type="button"
                  onClick={handleRegisterPasskey}
                  className="cursor-pointer rounded-full border border-[#191411] bg-[#FBF8F3] px-3.5 py-1.5 font-semibold text-[#191411] transition hover:bg-[#191411] hover:text-white"
                >
                  Vincular huella / Passkey
                </button>
              )
            )}
          </div>
          {passkeyMsg && (
            <p className="mt-2 text-[11px] font-medium text-[#1E4432]">
              ✓ {passkeyMsg}
            </p>
          )}
        </div>

        {/* Selector de Destino: Billetera USDC vs. Salida a Pesos vía Anchor SEP-24 */}
        <div className="mt-4 rounded-2xl border border-[#E3D6C5] bg-[#F5EDE1] p-4 text-xs">
          <p className="font-semibold text-[#191411]">
            ¿Cómo querés recibir tu dinero al retirar?
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPayoutRail("usdc_wallet")}
              className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                payoutRail === "usdc_wallet"
                  ? "border-[#2B5B44] bg-white shadow-xs"
                  : "border-[#D8C8B4] bg-[#FBF8F3]"
              }`}
            >
              <p className="font-semibold text-[#191411]">
                💵 Ahorrar en Dólares Digitales (USDC)
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B5B4E]">
                Abre tu trustline patrocinada y acredita 100 % en tu cuenta Stellar.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setPayoutRail("sep24_ars")}
              className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                payoutRail === "sep24_ars"
                  ? "border-[#9E3520] bg-white shadow-xs"
                  : "border-[#D8C8B4] bg-[#FBF8F3]"
              }`}
            >
              <p className="font-semibold text-[#191411]">
                🏦 Convertir a Pesos (demo)
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B5B4E]">
                Probá el retiro SEP-24 con el ancla de Stellar Testnet.
              </p>
            </button>
          </div>

          {payoutRail === "sep24_ars" && (
            <div className="mt-3 space-y-2 rounded-xl border border-[#D8C8B4] bg-white p-3 text-[#4B3E35]">
              <p>La demo usa USDC de prueba, no mueve tu saldo Soroban ni acredita pesos en un CBU/CVU.</p>
              <p>
                <a href="https://api.anclap.com/transfer24/info" className="font-semibold underline">Tarifas SEP-24 de Anclap</a>
                {" "}para su token ARS: carga 10 ARS + 1 %; retiro 10 ARS + 2 %. No incluyen el cambio a USDC, cuyo spread no está publicado.
              </p>
            </div>
          )}
        </div>

        {payoutRail === "sep24_ars" ? (
          <Link
            href={retiroHref}
            className="mt-6 block w-full rounded-full bg-[#23533D] px-6 py-4 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B402F]"
          >
            Abrir retiro SEP-24 de prueba →
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleClaim}
            disabled={
              loading ||
              loadingBalance ||
              (status !== null && status.pendingStroops === "0")
            }
            className="mt-6 w-full cursor-pointer rounded-full bg-[#23533D] px-6 py-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B402F] disabled:opacity-50"
          >
            {loading
              ? "Verificando autorización y retirando desde Soroban…"
              : status?.pendingStroops === "0"
              ? "Sin saldo pendiente por retirar (0.00 USDC)"
              : `Retirar ${status?.pendingUsdcFormatted || ""} USDC directo a mi cuenta Stellar`}
          </button>
        )}

        {error && (
          <div className="mt-4 rounded-2xl border border-[#C94A38]/40 bg-[#FDF0ED] p-3.5 text-xs text-[#8E2B1D]">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-6 rounded-2xl border border-[#2B5B44]/35 bg-white p-4 text-xs text-[#1E4432]">
            <p className="text-sm font-semibold">
              ✓ Retiro confirmado en Stellar: {result.claimedUsdcFormatted} USDC
            </p>
            <p className="mt-1 font-mono text-[11px] break-all">
              Hash Tx: {result.txHash}
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <a
                href={result.explorerTxUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-full bg-[#23533D] px-3.5 py-1.5 text-[11px] font-medium text-white"
              >
                Ver evento claim en Stellar Expert ↗
              </a>
              <Link
                href="/"
                className="inline-flex items-center rounded-full border border-[#2B5B44]/40 px-3.5 py-1.5 text-[11px] font-medium text-[#1E4432]"
              >
                Volver a la exposición
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
