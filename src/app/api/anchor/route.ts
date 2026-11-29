import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAnchorInfo, getTransfer, operationSchema, sendWithdrawal, sessionMaxAge, startTransfer } from "./stellar-anchor";

const input = z.object({
  operation: operationSchema,
  amount: z.string().regex(/^\d{1,7}(?:\.\d{1,7})?$/),
});
const sessionCookie = "sep24-demo";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  try {
    if (id === null) return NextResponse.json(await getAnchorInfo(), { headers });
    if (!z.uuid().safeParse(id).success) {
      return NextResponse.json({ error: "Identificador inválido." }, { status: 400, headers });
    }
    const [sessionId, token] = request.cookies.get(sessionCookie)?.value.split(":") ?? [];
    if (id !== sessionId || !token) {
      return NextResponse.json(
        { error: "La sesión de prueba ya no está activa. Iniciá otra operación." },
        { status: 403, headers },
      );
    }
    return NextResponse.json(await getTransfer(id, token), { headers });
  } catch {
    return NextResponse.json(
      { error: "No pudimos consultar el ancla de prueba de Stellar." }, { status: 502, headers },
    );
  }
}

export async function POST(request: NextRequest) {
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success || Number(data.data.amount) <= 0) {
    return NextResponse.json({ error: "Ingresá una operación y un monto válido." }, { status: 400, headers });
  }
  try {
    const transfer = await startTransfer(data.data.operation, data.data.amount);
    if (!transfer) {
      return NextResponse.json(
        { error: "La operación no está disponible o el monto está fuera del rango del ancla." },
        { status: 400, headers },
      );
    }
    const response = NextResponse.json(
      { id: transfer.id, url: transfer.url, account: transfer.account, canSend: Boolean(transfer.paymentProof) },
      { headers },
    );
    response.cookies.set(sessionCookie, `${transfer.id}:${transfer.token}:${transfer.paymentProof}`, {
      httpOnly: true,
      sameSite: "strict",
      secure: request.nextUrl.protocol === "https:",
      path: "/api/anchor",
      maxAge: sessionMaxAge,
    });
    return response;
  } catch {
    return NextResponse.json(
      { error: "No pudimos iniciar la operación en Stellar Testnet. Intentá de nuevo." },
      { status: 502, headers },
    );
  }
}

export async function PUT(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  const [sessionId, token, proof] = request.cookies.get(sessionCookie)?.value.split(":") ?? [];
  if (!id || id !== sessionId || !token || !proof) {
    return NextResponse.json(
      { error: "No hay una cuenta Testnet configurada para este retiro." }, { status: 403, headers },
    );
  }
  try {
    const result = await sendWithdrawal(id, token, proof);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status, headers });
    }
    return NextResponse.json({ hash: result.hash }, { headers });
  } catch {
    return NextResponse.json(
      { error: "No pudimos confirmar el envío. Revisá el estado o reintentá." }, { status: 502, headers },
    );
  }
}
