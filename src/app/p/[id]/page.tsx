"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  toCreatorSlug,
  type PaymentKind,
  type PieceRecord,
  type SupportReceiptRecord,
} from "@/lib/types/trama";
import { LANGUAGE_OPTIONS, UI_COPY, type Language } from "./ui-copy";

const DONATION_OPTIONS = [2, 5, 10];

type PieceLookup =
  | { status: "loading" | "unlinked" | "error" }
  | { status: "ready"; piece: PieceRecord };

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const whole = Math.floor(sec);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

function PieceStatus({ children }: { children: string }) {
  return (
    <p role="status" className="px-4 py-16 text-center text-sm text-[#5B4C40]">
      {children}
    </p>
  );
}

function PiecePublicRoute({ lang }: { lang: Language }) {
  const { id } = useParams<{ id: string }>();
  const pieceId = id.toLowerCase();
  return <PiecePublicInner key={pieceId} pieceId={pieceId} lang={lang} />;
}

function PiecePublicInner({
  pieceId,
  lang,
}: {
  pieceId: string;
  lang: Language;
}) {
  const router = useRouter();
  const copy = UI_COPY[lang];
  const [lookup, setLookup] = useState<PieceLookup>({ status: "loading" });

  // Estado del reproductor con barra deslizable, -5s/+5s y modo doblaje IA
  const [voiceModeOverride, setVoiceModeOverride] = useState<{
    forLang: Language;
    mode: "original" | "translated";
  } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [usingSpeechFallback, setUsingSpeechFallback] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [giftFallbackUrl, setGiftFallbackUrl] = useState<string | null>(null);
  const [giftCopied, setGiftCopied] = useState(false);

  // Pestañas claras: Compra de pieza vs. Donación / Reconocimiento
  const [paymentKind, setPaymentKind] = useState<PaymentKind>("compra");
  const [buyPriceInput, setBuyPriceInput] = useState<string>("");
  const [selectedDonation, setSelectedDonation] = useState<number>(5);
  const [customDonationInput, setCustomDonationInput] = useState<string>("");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState(false);
  const [payErrorDetail, setPayErrorDetail] = useState<string | null>(null);
  const [paymentRail, setPaymentRail] = useState<
    "sep24_fiat" | "freighter_wallet" | "testnet_demo"
  >("sep24_fiat");
  const [fiatCurrency, setFiatCurrency] = useState<"BRL" | "EUR" | "USD">("BRL");

  // En ES reproduce la voz original; en EN o PT reproduce por defecto la voz traducida IA (salvo que el usuario elija oír la original)
  const effectiveVoiceMode: "original" | "translated" =
    lang === "es"
      ? "original"
      : voiceModeOverride?.forLang === lang
      ? voiceModeOverride.mode
      : "translated";

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/pieces/${encodeURIComponent(pieceId)}`, {
      signal: controller.signal,
    })
      .then<PieceLookup>(async (res) => {
        if (res.status === 404) return { status: "unlinked" };
        if (!res.ok) return { status: "error" };
        const { piece } = (await res.json()) as { piece?: PieceRecord };
        if (piece) {
          setBuyPriceInput(String(piece.suggestedPriceUsdc || 18));
        }
        return piece ? { status: "ready", piece } : { status: "error" };
      })
      .then((result) => {
        if (!controller.signal.aborted) setLookup(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookup({ status: "error" });
      });
    return () => {
      controller.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [pieceId]);

  const activeAudioSrc =
    lookup.status === "ready"
      ? effectiveVoiceMode === "translated" && lang !== "es"
        ? `/api/pieces/${lookup.piece.id}/tts?lang=${lang}`
        : `/api/pieces/${lookup.piece.id}/media?kind=audio`
      : "";

  function stopBrowserSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setUsingSpeechFallback(false);
  }

  function playBrowserSpeechFallback(text: string, targetLang: Language) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = targetLang === "pt" ? "pt-BR" : targetLang === "en" ? "en-US" : "es-AR";
    utter.rate = 0.96;
    utter.onstart = () => {
      setUsingSpeechFallback(true);
      setIsPlaying(true);
    };
    utter.onend = () => {
      setUsingSpeechFallback(false);
      setIsPlaying(false);
    };
    utter.onerror = () => {
      setUsingSpeechFallback(false);
      setIsPlaying(false);
    };
    window.speechSynthesis.speak(utter);
  }

  function togglePlay() {
    if (usingSpeechFallback) {
      stopBrowserSpeech();
      setIsPlaying(false);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {
        if (
          lookup.status === "ready" &&
          effectiveVoiceMode === "translated" &&
          lang !== "es"
        ) {
          playBrowserSpeechFallback(
            lookup.piece.passport.translations[lang],
            lang
          );
        }
      });
    } else {
      el.pause();
    }
  }

  function skipSeconds(delta: number) {
    const el = audioRef.current;
    if (!el) return;
    const maxTime =
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 300;
    const next = Math.max(0, Math.min(maxTime, (el.currentTime || 0) + delta));
    el.currentTime = next;
    setCurrentTime(next);
  }

  function handleSeekChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = Number(e.target.value);
    const el = audioRef.current;
    if (!el || !Number.isFinite(next)) return;
    el.currentTime = next;
    setCurrentTime(next);
  }

  function switchVoiceMode(mode: "original" | "translated") {
    stopBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setVoiceModeOverride({ forLang: lang, mode });
  }

  // Cálculo del monto según pestaña elegida (Compra vs. Donación)
  const parsedBuy = Number(buyPriceInput.replace(",", "."));
  const effectiveBuyAmount =
    Number.isFinite(parsedBuy) && parsedBuy >= 0.5 && parsedBuy <= 500
      ? Math.round(parsedBuy * 100) / 100
      : 18;

  const parsedCustomDonation = Number(customDonationInput.replace(",", "."));
  const effectiveDonationAmount =
    customDonationInput.trim().length > 0 &&
    Number.isFinite(parsedCustomDonation) &&
    parsedCustomDonation >= 0.5 &&
    parsedCustomDonation <= 500
      ? Math.round(parsedCustomDonation * 100) / 100
      : selectedDonation;

  const effectiveAmount =
    paymentKind === "compra" ? effectiveBuyAmount : effectiveDonationAmount;

  async function handleSupport() {
    if (lookup.status !== "ready") return;
    setPaying(true);
    setPayError(false);
    setPayErrorDetail(null);

    try {
      // Opción No-Custodial Real: Firma directa con extensión Freighter en el navegador del comprador
      if (paymentRail === "freighter_wallet") {
        const win = window as unknown as {
          freighterApi?: {
            getAddress?: () => Promise<{ address?: string } | string>;
            getPublicKey?: () => Promise<string>;
            signTransaction?: (
              xdr: string,
              opts?: { networkPassphrase?: string }
            ) => Promise<{ signedTxXdr?: string } | string>;
          };
        };
        if (!win.freighterApi) {
          throw new Error(
            "No detectamos la extensión Freighter en tu navegador. Elegí 'Turista sin cripto (Pix / Apple Pay)' o 'Demo 1 clic' arriba."
          );
        }
        const addrRes = win.freighterApi.getAddress
          ? await win.freighterApi.getAddress()
          : await win.freighterApi.getPublicKey?.();
        const supporterAddress =
          typeof addrRes === "string" ? addrRes : addrRes?.address || "";
        if (!supporterAddress) {
          throw new Error("Autorizá tu dirección pública en Freighter.");
        }

        const prepRes = await fetch("/api/support/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pieceId: lookup.piece.id,
            amountUsdc: effectiveAmount,
            supporterAddress,
            paymentKind,
          }),
        });
        const prepJson = (await prepRes.json()) as {
          unsignedTxXdr?: string;
          networkPassphrase?: string;
          error?: string;
        };
        if (!prepRes.ok || !prepJson.unsignedTxXdr) {
          throw new Error(
            prepJson.error || "No se pudo preparar la transacción Soroban"
          );
        }

        const signedRes = await win.freighterApi.signTransaction!(
          prepJson.unsignedTxXdr,
          { networkPassphrase: prepJson.networkPassphrase }
        );
        const signedTxXdr =
          typeof signedRes === "string"
            ? signedRes
            : signedRes?.signedTxXdr || "";
        if (!signedTxXdr) {
          throw new Error("Firma cancelada en Freighter.");
        }

        const subRes = await fetch("/api/support/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pieceId: lookup.piece.id,
            amountUsdc: effectiveAmount,
            supporterAddress,
            signedTxXdr,
            paymentKind,
          }),
        });
        const subJson = (await subRes.json()) as {
          receipt?: SupportReceiptRecord;
          error?: string;
        };
        if (!subRes.ok || !subJson.receipt) {
          throw new Error(subJson.error || "Error enviando XDR firmado");
        }
        router.push(`/r/${subJson.receipt.txHash}`);
        return;
      }

      // Rampa SEP-24 (Pix / Apple Pay -> USDC) o Demo Testnet instantáneo
      const supporterNote =
        paymentRail === "sep24_fiat"
          ? `Liquidado vía Rampa SEP-24 (${fiatCurrency} → USDC)`
          : undefined;

      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pieceId: lookup.piece.id,
          amountUsdc: effectiveAmount,
          paymentKind,
          supporterNote,
        }),
      });
      const data = (await res.json()) as {
        receipt?: SupportReceiptRecord;
        error?: string;
      };
      if (!res.ok || !data.receipt) {
        throw new Error(data.error || copy.supportError);
      }
      router.push(`/r/${data.receipt.txHash}`);
    } catch (err) {
      setPayError(true);
      setPayErrorDetail(err instanceof Error ? err.message : copy.supportError);
      setPaying(false);
    }
  }

  async function copyOrOpenWhatsApp(url: string) {
    const message = `${copy.giftMessage} ${url}`;
    try {
      await navigator.clipboard.writeText(message);
      setGiftCopied(true);
    } catch {
      window.location.assign(
        `https://wa.me/?text=${encodeURIComponent(message)}`
      );
    }
  }

  async function shareGift() {
    if (lookup.status !== "ready") return;
    setGiftCopied(false);
    const url = new URL(
      `/p/${encodeURIComponent(lookup.piece.id)}`,
      window.location.origin
    ).href;
    if (!navigator.share) {
      await copyOrOpenWhatsApp(url);
      return;
    }

    try {
      await navigator.share({
        title: lookup.piece.passport.craftMetadata.title,
        text: copy.giftMessage,
        url,
      });
      setGiftFallbackUrl(null);
    } catch {
      setGiftFallbackUrl(url);
    }
  }

  if (lookup.status === "loading") return <PieceStatus>{copy.loading}</PieceStatus>;

  if (lookup.status === "unlinked") {
    return (
      <div className="mx-auto max-w-lg">
        <div className="rounded-3xl border border-[#D8C8B4] bg-[#FBF8F3] p-7 text-center shadow-sm">
          <span className="rounded-full bg-[#EFE6D8] px-3 py-1 font-mono text-xs text-[#5B4C40]">
            {copy.tag(pieceId)}
          </span>
          <h1 className="mt-4 font-serif text-3xl font-semibold text-[#1F1916]">
            {copy.unlinkedTitle}
          </h1>
          <p className="mt-2 text-sm text-[#645549]">
            {copy.unlinkedDescription}
          </p>
          <Link
            href={`/crear?id=${encodeURIComponent(pieceId)}`}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#A64429] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#8C361E]"
          >
            {copy.recordVoice(pieceId)}
          </Link>
        </div>
      </div>
    );
  }

  if (lookup.status !== "ready") return <PieceStatus>{copy.loadError}</PieceStatus>;

  const { piece } = lookup;
  const { craftMetadata } = piece.passport;
  const splitRoles =
    copy.splitRoles[piece.splitPresetId] || copy.splitRoles.sala_colectiva;
  const artisanPct = Math.round(piece.artisanBps / 100);
  const salaPct = Math.round(piece.salaBps / 100);
  const artisanSharePreview = (
    (effectiveAmount * piece.artisanBps) /
    10000
  ).toFixed(2);
  const salaSharePreview = (
    effectiveAmount - Number(artisanSharePreview)
  ).toFixed(2);
  const creatorSlug = toCreatorSlug(craftMetadata.artisanMentionedName);

  const imgSrc = piece.photoFileName
    ? `/api/pieces/${piece.id}/media?kind=photo`
    : piece.photoFallbackSvg;

  const displayedCaption =
    lang === "es"
      ? piece.passport.transcriptEs
      : piece.passport.translations[lang];

  const sliderMax = duration > 0 ? duration : Math.max(currentTime + 1, 18);

  return (
    <article className="overflow-hidden rounded-3xl border border-[#D8C8B4] bg-[#FBF8F3] shadow-sm">
      {/* Imagen principal */}
      <div className="relative aspect-[4/3] w-full bg-[#241B16]">
        {imgSrc && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgSrc}
            alt={craftMetadata.title}
            className="h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#19120E]/90 via-[#19120E]/45 to-transparent p-5 pt-14 text-[#FDF9F3]">
          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider text-[#E6D3BF]">
            <span>{craftMetadata.localityOrRegion || "Salta, Argentina"}</span>
            {piece.isDemoSeed && (
              <span className="rounded-full bg-[#A64429] px-2 py-0.5 text-[10px] font-semibold text-white">
                {copy.demoBadge}
              </span>
            )}
          </div>
          <h1
            lang="es"
            className="mt-1 font-serif text-3xl font-semibold leading-tight"
          >
            {craftMetadata.title}
          </h1>
          {craftMetadata.artisanMentionedName && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#E8DACB]">
              <span>{copy.createdBy(craftMetadata.artisanMentionedName)}</span>
              {piece.artisanRegistryId && (
                <span className="rounded-full border border-[#E6D3BF]/40 bg-[#1F1916]/60 px-2 py-0.5 font-mono text-[10px] text-[#FDF9F3]">
                  Reg. Ley 7.237 #{piece.artisanRegistryId}
                </span>
              )}
              <Link
                href={`/creador/${creatorSlug}`}
                className="rounded-full bg-[#FDF9F3]/20 px-2.5 py-0.5 text-[11px] font-semibold text-white underline-offset-2 backdrop-blur-xs hover:bg-[#FDF9F3]/30 hover:underline"
              >
                {copy.viewCreatorStorefront}
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="p-5 sm:p-7">
        {/* Reproductor de Voz Viva + Doblaje IA + Barra de avance y -5s/+5s */}
        <div className="rounded-2xl border border-[#DECFC0] bg-white p-4 shadow-xs">
          {lang !== "es" && (
            <div className="mb-3 flex flex-wrap gap-1.5 border-b border-[#EFE6D8] pb-2.5">
              <button
                type="button"
                onClick={() => switchVoiceMode("translated")}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  effectiveVoiceMode === "translated"
                    ? "bg-[#A64429] text-white"
                    : "border border-[#D8C8B4] bg-[#FBF8F3] text-[#4B3E35]"
                }`}
              >
                {copy.voiceModeTranslated(lang.toUpperCase())}
              </button>
              <button
                type="button"
                onClick={() => switchVoiceMode("original")}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  effectiveVoiceMode === "original"
                    ? "bg-[#1F1916] text-white"
                    : "border border-[#D8C8B4] bg-[#FBF8F3] text-[#4B3E35]"
                }`}
              >
                {copy.voiceModeOriginal}
              </button>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => skipSeconds(-5)}
              aria-label={copy.rewind5s}
              title={copy.rewind5s}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#D8C8B4] bg-[#FBF8F3] font-mono text-[11px] font-semibold text-[#4B3E35] transition hover:border-[#A64429] hover:text-[#A64429]"
            >
              -5s
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#A64429] text-lg text-white shadow-sm transition hover:bg-[#8C361E]"
              aria-label={isPlaying ? copy.pauseVoice : copy.playVoice}
            >
              {isPlaying ? "❚❚" : "▶"}
            </button>

            <button
              type="button"
              onClick={() => skipSeconds(5)}
              aria-label={copy.forward5s}
              title={copy.forward5s}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#D8C8B4] bg-[#FBF8F3] font-mono text-[11px] font-semibold text-[#4B3E35] transition hover:border-[#A64429] hover:text-[#A64429]"
            >
              +5s
            </button>

            <div className="min-w-0 flex-1 pl-1">
              <p className="truncate text-sm font-semibold text-[#1F1916]">
                {effectiveVoiceMode === "translated" && lang !== "es"
                  ? copy.voiceTitleTranslated
                  : copy.voiceTitle}
              </p>
              <p className="truncate text-xs text-[#5B4C40]">
                {copy.voiceDescription}
              </p>
            </div>
          </div>

          {/* Barra deslizable para avanzar o retroceder en el audio */}
          <div className="mt-3 flex items-center gap-2.5">
            <span className="w-9 font-mono text-[11px] text-[#6B5B4E]">
              {formatAudioSeconds(currentTime)}
            </span>
            <input
              type="range"
              aria-label={copy.seekLabel}
              min={0}
              max={sliderMax}
              step={0.1}
              value={Math.min(currentTime, sliderMax)}
              onChange={handleSeekChange}
              className="h-2 flex-1 cursor-pointer accent-[#A64429]"
            />
            <span className="w-9 text-right font-mono text-[11px] text-[#6B5B4E]">
              {duration > 0 ? formatAudioSeconds(duration) : "--:--"}
            </span>
          </div>

          <audio
            key={activeAudioSrc}
            ref={audioRef}
            src={activeAudioSrc}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false);
              if (currentTime > 0 && duration === 0) setDuration(currentTime);
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onDurationChange={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onError={() => {
              if (effectiveVoiceMode === "translated" && lang !== "es" && isPlaying) {
                playBrowserSpeechFallback(
                  piece.passport.translations[lang],
                  lang
                );
              }
            }}
            preload="metadata"
            className="hidden"
          />

          <div className="mt-3.5 border-t border-[#EFE6D8] pt-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B4C40]">
              {copy.captions}
            </p>

            <p className="mt-2 text-sm leading-relaxed text-[#2E241E] italic">
              “{displayedCaption}”
            </p>
            {lang !== "es" && (
              <p className="mt-1 text-xs text-[#5B4C40]">
                {copy.translationNote}
              </p>
            )}
          </div>
        </div>

        {/* Acción limpia de Regalo */}
        <button
          type="button"
          onClick={shareGift}
          className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#A64429] bg-[#F6EFE4] px-4 py-2.5 text-xs font-semibold text-[#78311F] transition hover:bg-[#EFE6D8]"
        >
          <span>🎁 {copy.shareGift}</span>
        </button>

        {giftFallbackUrl && (
          <button
            type="button"
            onClick={() => copyOrOpenWhatsApp(giftFallbackUrl)}
            className="mx-auto mt-1 block min-h-10 px-3 text-xs font-semibold text-[#78311F] underline"
          >
            {copy.giftFallback}
          </button>
        )}
        <div role="status" className="text-center text-xs text-[#5B4C40]">
          {giftCopied && <p className="mt-2">{copy.giftCopied}</p>}
        </div>

        {/* Ficha cultural extraída */}
        {(craftMetadata.technique ||
          craftMetadata.materials.length > 0 ||
          craftMetadata.estimatedMakingTime) && (
          <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
            {craftMetadata.technique && (
              <div
                className={`rounded-2xl border border-[#E5D9C8] bg-[#F6EFE4] p-3 ${
                  !craftMetadata.estimatedMakingTime ? "col-span-2" : ""
                }`}
              >
                <dt className="font-semibold uppercase tracking-wider text-[#5B4C40]">
                  {copy.technique}
                </dt>
                <dd lang="es" className="mt-0.5 font-medium text-[#2E241E]">
                  {craftMetadata.technique}
                </dd>
              </div>
            )}
            {craftMetadata.estimatedMakingTime && (
              <div className="rounded-2xl border border-[#E5D9C8] bg-[#F6EFE4] p-3">
                <dt className="font-semibold uppercase tracking-wider text-[#5B4C40]">
                  {copy.makingTime}
                </dt>
                <dd lang="es" className="mt-0.5 font-medium text-[#2E241E]">
                  {craftMetadata.estimatedMakingTime}
                </dd>
              </div>
            )}
            {craftMetadata.materials.length > 0 && (
              <div className="col-span-2 rounded-2xl border border-[#E5D9C8] bg-[#F6EFE4] p-3">
                <dt className="font-semibold uppercase tracking-wider text-[#5B4C40]">
                  {copy.materials}
                </dt>
                <dd lang="es" className="mt-1.5">
                  <ul className="flex flex-wrap gap-1.5">
                    {craftMetadata.materials.map((material, index) => (
                      <li
                        key={`${material}-${index}`}
                        className="rounded-full bg-[#E9DAC5] px-3 py-1 font-medium text-[#2E241E]"
                      >
                        {material}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
        )}

        {/* Bloque de Pago con 2 pestañas claras: Pagar pieza (Cobro) vs. Donación */}
        <div className="mt-6 rounded-3xl border border-[#D5C3AD] bg-[#F4ECE0] p-5">
          <div
            role="tablist"
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#D8C8B4] bg-[#E8DDD0] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={paymentKind === "compra"}
              onClick={() => setPaymentKind("compra")}
              className={`cursor-pointer rounded-xl py-2.5 text-xs font-semibold transition ${
                paymentKind === "compra"
                  ? "bg-[#1F1916] text-white shadow-xs"
                  : "text-[#4B3E35] hover:text-[#1F1916]"
              }`}
            >
              {copy.tabBuyPiece}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={paymentKind === "donacion"}
              onClick={() => setPaymentKind("donacion")}
              className={`cursor-pointer rounded-xl py-2.5 text-xs font-semibold transition ${
                paymentKind === "donacion"
                  ? "bg-[#A64429] text-white shadow-xs"
                  : "text-[#4B3E35] hover:text-[#1F1916]"
              }`}
            >
              {copy.tabDonate}
            </button>
          </div>

          <h2 className="mt-4 font-serif text-2xl font-semibold text-[#1F1916]">
            {paymentKind === "compra" ? copy.buyTitle : copy.donateTitle}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#5B4C40] sm:text-sm">
            {paymentKind === "compra"
              ? copy.buyDescription
              : copy.donateDescription}
          </p>

          {paymentKind === "compra" ? (
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#CBB8A1] bg-white px-4 py-3">
                <label
                  htmlFor="buy-price-input"
                  className="text-xs font-semibold text-[#2E241E]"
                >
                  {copy.buyPriceLabel}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="buy-price-input"
                    type="number"
                    min={1}
                    max={500}
                    step="0.5"
                    inputMode="decimal"
                    value={buyPriceInput}
                    onChange={(e) => setBuyPriceInput(e.target.value)}
                    className="w-24 rounded-xl border border-[#A64429] bg-[#FDF9F3] px-3 py-1.5 text-right font-mono text-sm font-bold text-[#1F1916] focus:outline-none"
                  />
                  <span className="font-mono text-xs font-bold text-[#1F1916]">
                    USDC
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[15, 25, 40, 60].map((presetAmt) => (
                  <button
                    key={presetAmt}
                    type="button"
                    onClick={() => setBuyPriceInput(String(presetAmt))}
                    className="cursor-pointer rounded-full border border-[#D5C3AD] bg-white px-3 py-1 font-mono text-[11px] font-medium text-[#4B3E35] hover:border-[#1F1916]"
                  >
                    {presetAmt} USDC
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {DONATION_OPTIONS.map((amt) => {
                  const isSelected =
                    customDonationInput.trim() === "" &&
                    selectedDonation === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedDonation(amt);
                        setCustomDonationInput("");
                      }}
                      className={`min-h-12 cursor-pointer rounded-2xl border py-3 text-center text-sm font-semibold transition ${
                        isSelected
                          ? "border-[#A64429] bg-[#A64429] text-white shadow-xs"
                          : "border-[#D5C3AD] bg-white text-[#2E241E] hover:border-[#A64429]"
                      }`}
                    >
                      {amt} USDC
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-3 rounded-2xl border border-[#DFD2C0] bg-white/80 px-3.5 py-2">
                <label
                  htmlFor="custom-donation-input"
                  className="text-xs font-medium text-[#4B3E35]"
                >
                  {copy.customAmountLabel}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="custom-donation-input"
                    type="number"
                    min={0.5}
                    max={500}
                    step="0.5"
                    inputMode="decimal"
                    value={customDonationInput}
                    onChange={(e) => setCustomDonationInput(e.target.value)}
                    placeholder={copy.customAmountPlaceholder}
                    className="w-24 rounded-xl border border-[#CBB8A1] bg-white px-2.5 py-1.5 text-right font-mono text-xs font-semibold text-[#1F1916] focus:border-[#A64429] focus:outline-none"
                  />
                  <span className="font-mono text-xs font-semibold text-[#5B4C40]">
                    USDC
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Selector de Riel de Entrada: Turista sin cripto (SEP-24) vs. Wallet propia (Freighter) vs. Demo */}
          <div className="mt-4 rounded-2xl border border-[#DFD2C0] bg-white p-3 text-xs">
            <p className="font-semibold text-[#2E241E]">
              ¿Cómo querés abonar?
            </p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setPaymentRail("sep24_fiat")}
                className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left transition ${
                  paymentRail === "sep24_fiat"
                    ? "border-[#191411] bg-[#FBF5EC] font-semibold text-[#191411]"
                    : "border-[#E5D9C8] bg-white text-[#57493E]"
                }`}
              >
                <span className="block text-[11px]">🌐 Sin cripto (Pix / Apple Pay)</span>
                <span className="block text-[10px] text-[#786758]">
                  Rampa SEP-24 → USDC
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentRail("freighter_wallet")}
                className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left transition ${
                  paymentRail === "freighter_wallet"
                    ? "border-[#23533D] bg-[#EBF4EE] font-semibold text-[#1E4432]"
                    : "border-[#E5D9C8] bg-white text-[#57493E]"
                }`}
              >
                <span className="block text-[11px]">🔐 Mi Wallet Stellar</span>
                <span className="block text-[10px] text-[#786758]">
                  Freighter · Auto-custodia
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentRail("testnet_demo")}
                className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left transition ${
                  paymentRail === "testnet_demo"
                    ? "border-[#9E3520] bg-[#FDF5EC] font-semibold text-[#9E3520]"
                    : "border-[#E5D9C8] bg-white text-[#57493E]"
                }`}
              >
                <span className="block text-[11px]">⚡ Demo Jurado 1 clic</span>
                <span className="block text-[10px] text-[#786758]">
                  Tesorería Testnet
                </span>
              </button>
            </div>

            {paymentRail === "sep24_fiat" && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6EFE4] px-3 py-2 text-[11px] text-[#4B3E35]">
                <div className="flex items-center gap-1.5">
                  <span>Moneda turista:</span>
                  {(["BRL", "EUR", "USD"] as const).map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setFiatCurrency(cur)}
                      className={`cursor-pointer rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        fiatCurrency === cur
                          ? "bg-[#191411] text-white"
                          : "bg-white text-[#4B3E35]"
                      }`}
                    >
                      {cur === "BRL" ? "Pix BRL" : cur === "EUR" ? "EUR €" : "Apple Pay USD"}
                    </button>
                  ))}
                </div>
                <span className="font-mono font-semibold text-[#1E4432]">
                  Referencia de demo:{" "}
                  {fiatCurrency === "BRL"
                    ? `~R$ ${(effectiveAmount * 5.82).toFixed(2)} → ${effectiveAmount} USDC`
                    : fiatCurrency === "EUR"
                    ? `~€ ${(effectiveAmount * 0.93).toFixed(2)} → ${effectiveAmount} USDC`
                    : `${effectiveAmount.toFixed(2)} USD → ${effectiveAmount} USDC`}
                </span>
                <p className="basis-full">
                  No se cobra en moneda local en esta demo.{" "}
                  <a href="https://api.anclap.com/transfer24/info" className="font-semibold underline">Anclap publica</a>
                  {" "}una comisión de carga de 10 ARS + 1 % para su token ARS. El spread de conversión con USDC no está publicado.
                </p>
              </div>
            )}
          </div>

          {/* Barra transparente de reparto */}
          <div className="mt-4 rounded-2xl bg-white p-3.5 text-xs">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#E6DACB]">
              <div
                style={{ width: `${artisanPct}%` }}
                className="bg-[#2B5B44]"
              />
              {salaPct > 0 && (
                <div
                  style={{ width: `${salaPct}%` }}
                  className="bg-[#C87A3E]"
                />
              )}
            </div>

            <div className="mt-2.5 space-y-1 text-xs text-[#4B3E35]">
              <div className="flex justify-between gap-2">
                <span>
                  <strong className="text-[#1E4432]">{artisanPct} %</strong> ·{" "}
                  {splitRoles.artisan}
                </span>
                <span className="shrink-0 font-mono font-semibold text-[#1E4432]">
                  {artisanSharePreview} USDC
                </span>
              </div>
              {salaPct > 0 && (
                <div className="flex justify-between gap-2">
                  <span>
                    <strong className="text-[#8A5229]">{salaPct} %</strong> ·{" "}
                    {splitRoles.sala}
                  </span>
                  <span className="shrink-0 font-mono font-semibold text-[#8A5229]">
                    {salaSharePreview} USDC
                  </span>
                </div>
              )}
            </div>
          </div>

          {payError && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-[#C94A38]/40 bg-[#FDF0ED] p-3 text-xs text-[#8E2B1D]"
            >
              {payErrorDetail || copy.supportError}
            </div>
          )}

          <button
            type="button"
            onClick={handleSupport}
            disabled={paying}
            className={`mt-4 min-h-12 w-full cursor-pointer rounded-full px-6 py-4 text-sm font-semibold text-[#FDF9F3] shadow-sm transition disabled:opacity-60 ${
              paymentKind === "compra"
                ? "bg-[#1F1916] hover:bg-[#382E28]"
                : "bg-[#A64429] hover:bg-[#8C361E]"
            }`}
          >
            {paying
              ? copy.sending
              : paymentKind === "compra"
              ? copy.payPieceBtn(effectiveAmount)
              : copy.donateBtn(effectiveAmount)}
          </button>

          <p className="mt-2 text-center text-xs text-[#5B4C40]">
            {copy.testnetNotice}
          </p>
        </div>

        {/* Pie de autenticidad pública */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-2 border-t border-[#E6DACB] pt-3 text-xs text-[#5B4C40]">
          <span className="font-mono">
            {copy.seal} {piece.passportHashHex.slice(0, 10)}…
            {piece.passportHashHex.slice(-8)}
          </span>
          {piece.explorerContractUrl && (
            <a
              href={piece.explorerContractUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center font-semibold text-[#78311F] underline"
            >
              {copy.audit}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export default function PiecePublicPage() {
  const [lang, setLang] = useState<Language>("es");
  const copy = UI_COPY[lang];

  return (
    <div lang={lang} className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <div
        role="group"
        aria-label={copy.language}
        className="mb-3 flex flex-wrap gap-1.5"
      >
        {LANGUAGE_OPTIONS.map((option) => (
          <button
            key={option.id}
            lang={option.id}
            type="button"
            aria-pressed={lang === option.id}
            onClick={() => setLang(option.id)}
            className={`min-h-11 cursor-pointer rounded-full border border-[#A79687] px-3.5 text-xs font-semibold transition ${
              lang === option.id
                ? "border-[#1F1916] bg-[#1F1916] text-white"
                : "bg-[#FBF8F3] text-[#3D2E24] hover:bg-[#EFE6D8]"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <Suspense fallback={<PieceStatus>{copy.loading}</PieceStatus>}>
        <PiecePublicRoute lang={lang} />
      </Suspense>
    </div>
  );
}
