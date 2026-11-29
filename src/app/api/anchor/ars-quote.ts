import { z } from "zod";

const circleUsdc = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const anclapArs = "GCYE7C77EB5AWAA25R5XMWNI2EDOKTTFTTPZKM2SR5DI4B4WFD52DARS";
const referenceArsPerUsdc = 1215;
const paths = z.object({
  _embedded: z.object({
    records: z.array(z.object({ destination_amount: z.coerce.number().positive() })),
  }),
});

export async function getArsReference(amountUsdc: string) {
  const url = new URL("https://horizon.stellar.org/paths/strict-send");
  url.search = new URLSearchParams({
    source_asset_type: "credit_alphanum4",
    source_asset_code: "USDC",
    source_asset_issuer: circleUsdc,
    source_amount: amountUsdc,
    destination_assets: `ARS:${anclapArs}`,
  }).toString();
  try {
    const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000) });
    if (response.ok) {
      const { _embedded } = paths.parse(await response.json());
      const grossArs = Math.max(0, ..._embedded.records.map((path) => path.destination_amount));
      if (grossArs > 0) return { grossArs, source: "stellar_market" };
    }
  } catch {}
  return { grossArs: Number(amountUsdc) * referenceArsPerUsdc, source: "static_reference" };
}
