# SPEC · Trama Viva (Hackathon FLAT 2026 · BAF × Stellar)

> **Fuente única de verdad entre agentes (Devin + Antigravity).**
> **Regla anti-colisión de archivos:**
> - **Devin** es dueño exclusivo de: `contracts/`, `packages/`, `scripts/` y `src/lib/stellar/`.
> - **Antigravity** es dueño exclusivo de: `src/lib/ai/`, `src/lib/types/`, `src/app/` y `public/`.

---

## 1. Qué construimos
**Trama Viva** conecta piezas reales de artesanos y salas colectivas del **Mercado Artesanal de Salta** con compradores y turistas internacionales:
1. En el puesto o taller, el artesano/referente saca una foto y graba **20 segundos de voz** contando quién hizo la pieza, de qué localidad/paraje viene, técnica y materiales.
2. El pipeline multimodal (Grok STT `grok-voice-transcribe-2.0` + estructuración JSON con `grok-4-fast` usando el relato y la foto opcional, validada con **Zod**; Meta AI como proveedor alternativo y un pasaporte de respaldo si no hay API key) genera el **Pasaporte Cultural Trilingüe (`ES / EN / PT`)** sin tocar montos ni direcciones financieras.
3. Se calcula el `SHA-256` canónico (`passport_hash`, 32 bytes) del paquete `{ v, pieceId, audioSha256, salaAddress, artisanAddress, artisanBps }` y la Sala certificadora lo registra en el contrato **Soroban (`TramaVivaContract`)**.
4. El turista escanea el QR con cualquier celular (cero extensiones cripto, fees patrocinados en Testnet), escucha la voz real con subtítulos en su idioma y envía apoyo/pago en **USDC**.
5. **Una sola invocación a `TramaVivaContract.support_piece`** reparte de forma atómica usando el **Stellar Asset Contract (SAC)**:
   - Transfiere en el acto el porcentaje de sostén (`ej. 15 %`) a la cuenta `G...` de la **Sala / Asociación**.
   - Custodia en el propio balance del contrato `C...` el porcentaje de la **Artesana autora del interior** (`ej. 85 %`) aunque ella **todavía no tenga trustline de USDC activa**, registrando su saldo reclamable en `persistent` storage y emitiendo eventos observables en **Stellar Expert**.
6. Cuando la artesana activa su cobro, el servidor (`claimArtisanEarningsOnChain`) le abre la trustline USDC patrocinada por `treasury` si falta, y luego `claim` retira el 100 % de su saldo acumulado desde el contrato `C...` a su cuenta `G...`.

---

## 2. Red, Cuentas y Activos en Stellar Testnet

- **Network:** `testnet`
- **Network Passphrase:** `Test SDF Network ; September 2015`
- **Soroban RPC:** `https://soroban-testnet.stellar.org`
- **Horizon URL:** `https://horizon-testnet.stellar.org`
- **Explorer:** `https://stellar.expert/explorer/testnet`

### Identidades locales creadas en Stellar CLI (`~/.config/stellar/identity/*.toml`)
- **`treasury`** (Admin, pagador de fees / billetera de cortesía demo):
  `GDYGARGZK7ZCUV3ZHRB3CE7MNUKFTUCPS4FOZAT4HYZZLC73EKJRAKBO`
- **`sala`** (Sala / Asociación certificadora del Mercado Artesanal):
  `GDOCBPHEP3JWETL5DUDNHECK4LUAJDMQFH2B7APBET3CAKSWXM3CTVP6`
- **`artesana`** (Artesana autora del interior; arranca SIN trustline USDC para demostrar custodia en el contrato `C...`):
  `GASRK6WN7ZNDXMUYPWGBL4NHMDVWZRNTPTQ75XFK37B3FH6SVNMVAHMY`

### Activo principal: Circle Testnet USDC (vía SAC)
- **Classic Asset:** `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- **USDC SAC Contract ID (`C...`):** `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
- **Nota crítica sobre SAC y cuentas `G...`:** En Soroban, para que una cuenta clásica `G...` (`treasury` o `sala`) reciba o envíe un activo clásico vía SAC (`TokenClient::transfer`), esa cuenta `G...` **debe tener abierta su trustline clásica** (`Operation.changeTrust`). En cambio, el contrato Soroban (`env.current_contract_address()`, dirección `C...`) recibe y custodia USDC en `ContractData` **sin necesitar trustline**, permitiendo retener los fondos de `artesana` antes de que ella abra su trustline.

---

## 3. Contrato Soroban (`contracts/trama_viva`) — Criterios obligatorios del jurado

El contrato debe cumplir explícitamente los 5 puntos de evaluación técnica del evento:
1. **Costo de recursos controlado:** aritmética entera determinística (`i128` y `u32` en basis points `0..=10000`), cero punto flotante, estructuras compactas `#[contracttype]`. **Prohibido guardar datos personales sensibles en cadena** (solo `Symbol`/`String` de ID corto, `Address` y `BytesN<32>`).
2. **Almacenamiento correcto + manejo explícito de TTL (`extend_ttl`):**
   - `instance()`: configuración global (`Admin`, `Token` SAC address, `TotalPending` = suma de saldos custodiados) con `extend_ttl`.
   - `persistent()`: `Piece(Symbol)` → `{ sala: Address, artisan: Address, passport_hash: BytesN<32>, artisan_bps: u32, total_supported: i128 }` y `PendingBalance(Address)` → `i128`, llamando siempre a `.extend_ttl(&key, threshold, extend_to)`.
   - `temporary()`: guarda anti-doble-envío reciente `RecentSupport(Address, Symbol)` durante `RECENT_SUPPORT_LEDGERS = 6` ledgers (~30 s) para evitar doble clic accidental desde móvil.
3. **Autorización (`require_auth()`):**
   - `__constructor(env, admin: Address, token: Address)`
   - `set_token(env, new_token: Address)` → exige `admin.require_auth()` (permite alternar entre USDC de Circle y un token SAC de respaldo si el faucet limita). Falla con `PendingEscrowNotEmpty` si `TotalPending != 0`.
   - `register_piece(env, sala: Address, piece_id: Symbol, artisan: Address, passport_hash: BytesN<32>, artisan_bps: u32)` → exige `sala.require_auth()`, valida `artisan_bps <= 10000` y que `piece_id` no se sobrescriba sin permiso: la misma Sala puede actualizar la pieza (conserva `total_supported`), otra Sala recibe `PieceAlreadyRegistered`.
   - `support_piece(env, supporter: Address, piece_id: Symbol, amount: i128, hold_in_escrow: bool) -> (i128, i128)` → exige `supporter.require_auth()`, valida `amount > 0`, calcula `artisan_amount = (amount * artisan_bps) / 10000` y `sala_amount = amount - artisan_amount`. Rechaza con `PieceNotFound` si la pieza no existe y con `DuplicateSupport` si el mismo `supporter` ya apoyó esa pieza dentro de la ventana `RecentSupport`. Suma `amount` a `total_supported`, transfiere `sala_amount` a `piece.sala` (si `> 0`) y, si `hold_in_escrow` es `true` y `artisan_amount > 0`, transfiere `artisan_amount` a `env.current_contract_address()` incrementando `PendingBalance(piece.artisan)` y `TotalPending` (si es `false`, transfiere directo a `piece.artisan`). Devuelve `(artisan_amount, sala_amount)`.
   - `claim(env, artisan: Address) -> i128` → exige `artisan.require_auth()`, transfiere el `PendingBalance(artisan)` completo desde `env.current_contract_address()` hacia `artisan`, deja el saldo pendiente en `0` y lo descuenta de `TotalPending`. Falla con `NothingToClaim` si no hay saldo. No abre trustlines: eso lo hace el servidor antes de invocarlo.
   - Vistas de lectura: `get_piece(env, piece_id: Symbol) -> Option<Piece>`, `get_pending_balance(env, artisan: Address) -> i128`, `get_config(env) -> Config { admin, token, total_pending }`.
   - Errores (`#[contracterror]`): `InvalidBps = 1`, `InvalidAmount = 2`, `PieceNotFound = 3`, `PieceAlreadyRegistered = 4`, `DuplicateSupport = 5`, `NothingToClaim = 6`, `Overflow = 7`, `PendingEscrowNotEmpty = 8`.
4. **Eventos publicados (`#[contractevent]`):** `PieceRegistered` en `register_piece` (incluye `updated`), `PieceSupported` en `support_piece` (incluyendo `piece_id`, `supporter`, `sala`, `artisan`, `token`, `amount`, `artisan_amount`, `sala_amount`, `hold_in_escrow`, `passport_hash`), `EarningsClaimed` en `claim` y `TokenUpdated` en `set_token`.
5. **Suite de tests (`src/test.rs`):** mínimo 5 tests en `cargo test` verificando constructor/registro, rechazo sin `require_auth`, cálculo exacto de split sin pérdida de stroops, flujo completo de escrow en el contrato + `claim`, y rechazo de doble clic/monto inválido.

---

## 4. Interfaz `src/lib/stellar/index.ts` (Contrato entre Devin y Antigravity)

Devin expondrá funciones server-side limpias en `src/lib/stellar/index.ts` para que las rutas API de Next.js (`src/app/api/*`) las consuman sin lidiar con XDR crudo:

```ts
export interface RegisterPieceOnChainInput {
  pieceId: string;          // ej. "pieza_01" (<= 32 chars alfanuméricos + _)
  passportHashHex: string;  // 64 hex chars (32 bytes SHA-256)
  artisanAddress?: string;  // default: env ARTESANA_PUBLIC_KEY
  salaAddress?: string;     // default: env SALA_PUBLIC_KEY
  artisanBps: number;       // ej. 8500 (85.00 %)
}

export interface RegisterPieceOnChainResult {
  txHash: string;
  contractId: string;
  explorerTxUrl: string;
  explorerContractUrl: string;
}

export interface SupportPieceOnChainInput {
  pieceId: string;
  amountStroops: bigint;    // 1 USDC = 10_000_000n stroops
  holdInEscrow?: boolean;   // default: true si la artesana no tiene trustline activa
}

export interface SupportPieceOnChainResult {
  txHash: string;
  contractId: string;
  supporterAddress: string;
  artisanAmountStroops: string;
  salaAmountStroops: string;
  heldInContractEscrow: boolean;
  explorerTxUrl: string;
}

export interface VerifyReceiptResult {
  txHash: string;
  successful: boolean;
  ledger: number;
  createdAt: string;
  contractId: string;
  pieceId?: string;
  passportHashHex?: string;
  artisanAmountStroops?: string;
  salaAmountStroops?: string;
  heldInContractEscrow?: boolean;
  explorerTxUrl: string;
}

export interface ClaimArtisanEarningsOnChainInput {
  artisanAddress?: string;  // default: env ARTESANA_PUBLIC_KEY
  openTrustlineIfMissing?: boolean; // default: true (trustline patrocinada por TREASURY)
}

export interface ClaimArtisanEarningsOnChainResult {
  txHash: string;
  contractId: string;
  artisanAddress: string;
  claimedStroops: string;
  trustlineTxHash?: string;
  explorerTxUrl: string;
  explorerTrustlineTxUrl?: string;
}

export function registerPieceOnChain(input: RegisterPieceOnChainInput): Promise<RegisterPieceOnChainResult>;
export function supportPieceOnChain(input: SupportPieceOnChainInput): Promise<SupportPieceOnChainResult>;
export function claimArtisanEarningsOnChain(input?: ClaimArtisanEarningsOnChainInput): Promise<ClaimArtisanEarningsOnChainResult>;
export function verifyReceiptFromChain(txHash: string): Promise<VerifyReceiptResult>;
```

Las rutas API no llaman a estas funciones directamente sino a través de `src/lib/bridge/chain.ts`, que convierte el `pieceId` de la app (2–31 chars `a-z0-9-_`) al `Symbol` de Soroban (`-` → `_`), registra en el momento una pieza semilla si el apoyo falla con `PieceNotFound`, y cae a modo `preview_local` (hashes simulados, sin tocar la cadena) cuando faltan `NEXT_PUBLIC_TRAMA_VIVA_CONTRACT_ID`, `TREASURY_SECRET_KEY` o `SALA_SECRET_KEY`. En la app todos los presets de reparto (`SPLIT_PRESETS`) usan `holdArtisanInEscrowDefault: true`, así que la parte de la artesana siempre queda custodiada en el contrato.
