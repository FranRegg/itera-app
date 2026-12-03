import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { createClient } from "@/lib/supabase/server";
import { parseStoryPage } from "@/lib/price-list/story";
import { SHOP } from "@/lib/shop-info";

export const runtime = "nodejs";

const ASSETS = join(process.cwd(), "src", "assets");

const FONT_FILES = [
  { file: "OpenSans-400-normal.woff", weight: 400, style: "normal" },
  { file: "OpenSans-600-normal.woff", weight: 600, style: "normal" },
  { file: "OpenSans-700-normal.woff", weight: 700, style: "normal" },
  { file: "OpenSans-700-italic.woff", weight: 700, style: "italic" },
  { file: "OpenSans-800-italic.woff", weight: 800, style: "italic" },
] as const;

type Assets = {
  bg: string;
  logo: string;
  fonts: { name: string; data: Buffer; weight: 400 | 600 | 700 | 800; style: "normal" | "italic" }[];
};

let assets: Promise<Assets> | null = null;
function loadAssets(): Promise<Assets> {
  assets ??= Promise.all([
    readFile(join(ASSETS, "story-bg.jpg")),
    readFile(join(ASSETS, "story-logo.png")),
    ...FONT_FILES.map((f) => readFile(join(ASSETS, "fonts", f.file))),
  ]).then(([bg, logo, ...fonts]) => ({
    bg: `data:image/jpeg;base64,${bg.toString("base64")}`,
    logo: `data:image/png;base64,${logo.toString("base64")}`,
    fonts: fonts.map((data, i) => ({
      name: "Open Sans",
      data,
      weight: FONT_FILES[i].weight,
      style: FONT_FILES[i].style,
    })),
  }));
  return assets;
}

const INK = "#0f172a";
const MUTED = "#1e293b";
/** Halo blanco detrás del texto para que se lea sobre la foto. */
const HALO = "0 0 14px rgba(255,255,255,0.95), 0 0 4px rgba(255,255,255,0.9)";

/** Con pocos equipos las filas se agrandan. */
function rowScale(count: number): number {
  if (count <= 3) return 1.6;
  if (count <= 5) return 1.4;
  if (count <= 7) return 1.2;
  if (count <= 8) return 1.1;
  return 1;
}
/** Azul del logo (tono medio de su degradé). */
const BLUE = "#0b7fc1";

/** La palabra "Garantía" va en azul, como en la plantilla. */
function Warranty({ text }: { text: string }) {
  const parts = text.split(/(garant[ií]a)/i);
  return (
    <div style={{ display: "flex", fontSize: 40, fontWeight: 800, fontStyle: "italic" }}>
      {parts.map((p, i) =>
        p ? (
          <span key={i} style={{ color: /^garant[ií]a$/i.test(p) ? BLUE : INK, whiteSpace: "pre" }}>
            {p}
          </span>
        ) : null,
      )}
    </div>
  );
}

/** Historia de Instagram (1080×1920) con una página de la lista de precios. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return new Response("No autorizado", { status: 401 });

  const page = parseStoryPage(await request.json().catch(() => null));
  if (!page) return new Response("Datos inválidos", { status: 400 });
  const { bg, logo, fonts } = await loadAssets();
  const k = rowScale(page.items.length);

  return new ImageResponse(
    (
      <div style={{ width: 1080, height: 1920, display: "flex", position: "relative", fontFamily: "Open Sans" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={bg} width={1080} height={1920} style={{ position: "absolute", top: 0, left: 0 }} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            padding: "96px 80px 90px",
            color: INK,
            textShadow: HALO,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={270} height={170} alt={SHOP.name} />
            <div style={{ fontSize: 60, fontWeight: 800, fontStyle: "italic", marginTop: 14, lineHeight: 1.1 }}>
              {page.title}
            </div>
            {page.subtitle && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{ width: 380, height: 3, background: INK, marginTop: 8 }} />
                <div
                  style={{
                    fontSize: 44,
                    fontWeight: 800,
                    fontStyle: "italic",
                    color: BLUE,
                    letterSpacing: 2,
                    marginTop: 4,
                    textTransform: "uppercase",
                  }}
                >
                  {page.subtitle}
                </div>
              </div>
            )}
            <div style={{ display: "flex", fontSize: 24, color: MUTED, marginTop: 6 }}>
              {page.date}
              {page.pages > 1 ? `  ·  ${page.page} de ${page.pages}` : ""}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", marginTop: 20, flexGrow: 1, justifyContent: "center" }}>
            {page.items.map((it, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: `${Math.round(12 * k)}px 0`,
                  borderTop: i === 0 ? "none" : "2px solid rgba(15,23,42,0.25)",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", maxWidth: 680 }}>
                  <div style={{ fontSize: Math.round(38 * k), fontWeight: 800, fontStyle: "italic", lineHeight: 1.2 }}>{it.model}</div>
                  {it.detail && (
                    <div style={{ fontSize: Math.round(27 * Math.min(k, 1.2)), fontWeight: 700, color: BLUE }}>{it.detail}</div>
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                  <div style={{ fontSize: Math.round(44 * k), fontWeight: 800, fontStyle: "italic", lineHeight: 1.2 }}>{it.usd}</div>
                  {it.ars && (
                    <div style={{ fontSize: Math.round(27 * k), fontWeight: 600, color: MUTED }}>{it.ars}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 20 }}>
            {page.warranty && <Warranty text={page.warranty} />}
            <div style={{ fontSize: 30, fontWeight: 700, fontStyle: "italic", marginTop: 10 }}>
              Con la compra te incluimos:
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, fontStyle: "italic" }}>Funda y Templado</div>
            <div style={{ display: "flex", gap: 20, fontSize: 24, fontWeight: 600, color: MUTED, marginTop: 14 }}>
              <span>WhatsApp {SHOP.whatsapp}</span>
              <span>·</span>
              <span>{SHOP.instagram}</span>
              <span>·</span>
              <span>{SHOP.web}</span>
            </div>
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920, fonts },
  );
}
