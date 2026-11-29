import type { SplitPresetId } from "@/lib/types/trama";

export const LANGUAGE_OPTIONS = [
  { id: "es", label: "ES · Original" },
  { id: "en", label: "EN · English" },
  { id: "pt", label: "PT · Português" },
] as const;

export type Language = (typeof LANGUAGE_OPTIONS)[number]["id"];

type UiCopy = {
  language: string;
  loading: string;
  loadError: string;
  tag: (id: string) => string;
  unlinkedTitle: string;
  unlinkedDescription: string;
  recordVoice: (id: string) => string;
  createdBy: (name: string) => string;
  viewCreatorStorefront: string;
  demoBadge: string;
  playVoice: string;
  pauseVoice: string;
  rewind5s: string;
  forward5s: string;
  seekLabel: string;
  voiceTitle: string;
  voiceTitleTranslated: string;
  voiceDescription: string;
  voiceModeOriginal: string;
  voiceModeTranslated: (langLabel: string) => string;
  captions: string;
  translationNote: string;
  shareGift: string;
  showQrButton: string;
  qrModalTitle: string;
  closeQrModal: string;
  giftMessage: string;
  giftFallback: string;
  giftCopied: string;
  technique: string;
  materials: string;
  makingTime: string;
  tabBuyPiece: string;
  tabDonate: string;
  buyTitle: string;
  buyDescription: string;
  buyPriceLabel: string;
  donateTitle: string;
  donateDescription: string;
  customAmountLabel: string;
  customAmountPlaceholder: string;
  splitRoles: Record<SplitPresetId, { artisan: string; sala: string }>;
  supportError: string;
  sending: string;
  payPieceBtn: (amount: number) => string;
  donateBtn: (amount: number) => string;
  testnetNotice: string;
  seal: string;
  audit: string;
};

export const UI_COPY: Record<Language, UiCopy> = {
  es: {
    language: "Idioma de la página",
    loading: "Cargando relato de la pieza…",
    loadError: "No pudimos cargar el relato de esta pieza. Volvé a intentarlo.",
    tag: (id) => `Etiqueta ${id}`,
    unlinkedTitle: "Esta etiqueta está libre para vincular una pieza",
    unlinkedDescription:
      "Sacale una foto a la artesanía y grabá 20 segundos con la voz de quien la creó para activar este código QR.",
    recordVoice: (id) => `Grabar la voz de ${id} ahora →`,
    createdBy: (name) => `Creada por ${name}`,
    viewCreatorStorefront: "Ver vitrina del creador →",
    demoBadge: "Demo en Testnet",
    playVoice: "Escuchar voz",
    pauseVoice: "Pausar voz",
    rewind5s: "Retroceder 5 segundos",
    forward5s: "Avanzar 5 segundos",
    seekLabel: "Posición del audio",
    voiceTitle: "Escuchá la voz original de quien la hizo",
    voiceTitleTranslated: "Escuchando relato doblado con IA",
    voiceDescription: "Grabación auténtica sellada con fecha y huella SHA-256",
    voiceModeOriginal: "🎙️ Voz original (ES · SHA-256)",
    voiceModeTranslated: (langLabel) => `🔊 Voz traducida (${langLabel})`,
    captions: "Relato / Subtítulos",
    translationNote: "Traducción curada a partir de la grabación original en español.",
    shareGift: "¿Es para regalar? Compartir historia y voz",
    showQrButton: "Ver código QR",
    qrModalTitle: "Etiqueta QR de esta pieza",
    closeQrModal: "Cerrar",
    giftMessage:
      "Te regalo esta pieza artesanal de Salta. Escuchá su historia en la voz de quien la hizo:",
    giftFallback: "Copiar mensaje o abrir WhatsApp",
    giftCopied: "Mensaje y enlace copiados. Ya podés compartirlos.",
    technique: "Técnica",
    materials: "Materiales",
    makingTime: "Tiempo de labor",
    tabBuyPiece: "🛍️ Pagar pieza (Cobro)",
    tabDonate: "💛 Donación / Apoyo",
    buyTitle: "Pagar esta pieza en dólares digitales",
    buyDescription:
      "Liquidación en 5 segundos: una sola operación reparte en el acto entre la autora y la sala.",
    buyPriceLabel: "Valor a abonar en mostrador (USDC):",
    donateTitle: "Enviar reconocimiento directo a su creador/a",
    donateDescription:
      "¿Te emocionó su historia o recibiste esta pieza de regalo? Tu aporte llega sin intermediarios y deja comprobante público.",
    customAmountLabel: "Otro monto de donación (USDC):",
    customAmountPlaceholder: "Ej. 15",
    splitRoles: {
      sala_colectiva: {
        artisan: "Artesana autora (custodia Soroban sin intermediarios)",
        sala: "Asociación / Sala del Mercado Artesanal",
      },
      taller_compartido: {
        artisan: "Autora principal de la pieza",
        sala: "Hilado, tintes naturales y taller",
      },
      artesano_directo: {
        artisan: "Artesano/a creador/a",
        sala: "Fondo común de sala y feria",
      },
      directo_100: {
        artisan: "Artesano/a creador/a",
        sala: "Sin retención de sala (0 %)",
      },
    },
    supportError: "No se pudo completar el envío. Volvé a intentarlo.",
    sending: "Liquidando reparto en Stellar…",
    payPieceBtn: (amount) => `Pagar pieza · ${amount} USDC →`,
    donateBtn: (amount) => `Enviar donación · ${amount} USDC →`,
    testnetNotice:
      "Demostración gratuita en Stellar Testnet (tesorería con +15.000 USDC de prueba, sin billetera previa).",
    seal: "Sello SHA-256:",
    audit: "Auditar contrato en Stellar Expert ↗",
  },
  en: {
    language: "Page language",
    loading: "Loading this piece’s story…",
    loadError: "We couldn’t load this piece’s story. Please try again.",
    tag: (id) => `Tag ${id}`,
    unlinkedTitle: "This tag is ready to link to a piece",
    unlinkedDescription:
      "Take a photo of the piece and record 20 seconds of its maker speaking to activate this QR code.",
    recordVoice: (id) => `Record the voice for ${id} now →`,
    createdBy: (name) => `Made by ${name}`,
    viewCreatorStorefront: "View maker’s pieces →",
    demoBadge: "Testnet demo",
    playVoice: "Play voice recording",
    pauseVoice: "Pause voice recording",
    rewind5s: "Rewind 5 seconds",
    forward5s: "Forward 5 seconds",
    seekLabel: "Audio progress",
    voiceTitle: "Hear the maker’s original Spanish voice",
    voiceTitleTranslated: "AI English voiceover of the maker’s story",
    voiceDescription: "Original recording sealed on Stellar with SHA-256",
    voiceModeOriginal: "🎙️ Original Spanish voice",
    voiceModeTranslated: () => "🔊 English AI Voiceover",
    captions: "Story / Captions",
    translationNote: "Curated translation from the original Spanish recording.",
    shareGift: "Giving it as a gift? Share the story and voice",
    showQrButton: "Show QR code",
    qrModalTitle: "QR Tag for this piece",
    closeQrModal: "Close",
    giftMessage:
      "This handmade Salta piece is a gift for you. Hear its story in the maker’s own voice:",
    giftFallback: "Copy message or open WhatsApp",
    giftCopied: "Message and link copied. They’re ready to share.",
    technique: "Technique",
    materials: "Materials",
    makingTime: "Time to make",
    tabBuyPiece: "🛍️ Buy Piece",
    tabDonate: "💛 Tip / Donate",
    buyTitle: "Pay for this piece in digital dollars",
    buyDescription:
      "Settles in 5 seconds: one atomic transaction splits payment between the maker and the hall.",
    buyPriceLabel: "Counter checkout amount (USDC):",
    donateTitle: "Send a direct tip or appreciation",
    donateDescription:
      "Received this piece as a gift or loved its story? Your support goes straight to the maker with a public on-chain receipt.",
    customAmountLabel: "Custom tip amount (USDC):",
    customAmountPlaceholder: "e.g. 15",
    splitRoles: {
      sala_colectiva: {
        artisan: "Maker (held in Soroban escrow without intermediaries)",
        sala: "Association / Artisan Market hall",
      },
      taller_compartido: {
        artisan: "Lead maker",
        sala: "Spinning, natural dyes, and workshop",
      },
      artesano_directo: {
        artisan: "Maker",
        sala: "Shared fund for the market hall and fair",
      },
      directo_100: { artisan: "Maker", sala: "No market hall share (0%)" },
    },
    supportError: "We couldn’t complete the payment. Please try again.",
    sending: "Settling the split on Stellar…",
    payPieceBtn: (amount) => `Pay for piece · ${amount} USDC →`,
    donateBtn: (amount) => `Send donation · ${amount} USDC →`,
    testnetNotice:
      "Free demo on Stellar Testnet (funded demo treasury, no wallet installation required).",
    seal: "SHA-256 seal:",
    audit: "Audit the contract on Stellar Expert ↗",
  },
  pt: {
    language: "Idioma da página",
    loading: "Carregando a história da peça…",
    loadError: "Não conseguimos carregar a história desta peça. Tente novamente.",
    tag: (id) => `Etiqueta ${id}`,
    unlinkedTitle: "Esta etiqueta está pronta para vincular a uma peça",
    unlinkedDescription:
      "Tire uma foto da peça e grave 20 segundos da voz de quem a criou para ativar este código QR.",
    recordVoice: (id) => `Gravar agora a voz para ${id} →`,
    createdBy: (name) => `Criada por ${name}`,
    viewCreatorStorefront: "Ver vitrine do criador →",
    demoBadge: "Demonstração na Testnet",
    playVoice: "Ouvir gravação",
    pauseVoice: "Pausar gravação",
    rewind5s: "Voltar 5 segundos",
    forward5s: "Avançar 5 segundos",
    seekLabel: "Posição do áudio",
    voiceTitle: "Ouça a voz original em espanhol",
    voiceTitleTranslated: "Voz traduzida com IA em Português",
    voiceDescription: "Gravação autêntica selada na Stellar com SHA-256",
    voiceModeOriginal: "🎙️ Voz original (ES)",
    voiceModeTranslated: () => "🔊 Voz em Português (IA)",
    captions: "História / Legendas",
    translationNote: "Tradução curada a partir da gravação original em espanhol.",
    shareGift: "É para presente? Compartilhe a história e a voz",
    showQrButton: "Ver QR Code",
    qrModalTitle: "Etiqueta QR desta peça",
    closeQrModal: "Fechar",
    giftMessage:
      "Esta peça artesanal de Salta é um presente para você. Ouça a história na voz de quem a criou:",
    giftFallback: "Copiar mensagem ou abrir o WhatsApp",
    giftCopied: "Mensagem e link copiados. Já pode compartilhar.",
    technique: "Técnica",
    materials: "Materiais",
    makingTime: "Tempo de produção",
    tabBuyPiece: "🛍️ Comprar Peça",
    tabDonate: "💛 Doação / Apoio",
    buyTitle: "Pagar por esta peça em dólares digitais",
    buyDescription:
      "Liquidação em 5 segundos: uma única transação divide na hora entre quem fez e a sala.",
    buyPriceLabel: "Valor da peça no balcão (USDC):",
    donateTitle: "Enviar reconhecimento ou doação direta",
    donateDescription:
      "Ganhou esta peça de presente ou gostou da história? Seu apoio chega direto sem intermediários e gera comprovante público.",
    customAmountLabel: "Outro valor de doação (USDC):",
    customAmountPlaceholder: "Ex.: 15",
    splitRoles: {
      sala_colectiva: {
        artisan: "Artesã criadora (custódia no Soroban sem intermediários)",
        sala: "Associação / Sala do Mercado de Artesanato",
      },
      taller_compartido: {
        artisan: "Criadora principal da peça",
        sala: "Fiação, tingimento natural e oficina",
      },
      artesano_directo: {
        artisan: "Artesão ou artesã",
        sala: "Fundo comum da sala e da feira",
      },
      directo_100: {
        artisan: "Artesão ou artesã",
        sala: "Sem repasse à sala (0%)",
      },
    },
    supportError: "Não foi possível concluir o pagamento. Tente novamente.",
    sending: "Efetuando a divisão na Stellar…",
    payPieceBtn: (amount) => `Pagar peça · ${amount} USDC →`,
    donateBtn: (amount) => `Enviar doação · ${amount} USDC →`,
    testnetNotice:
      "Demonstração gratuita na Stellar Testnet (sem taxas nem carteira prévia).",
    seal: "Selo SHA-256:",
    audit: "Auditar o contrato no Stellar Expert ↗",
  },
};
