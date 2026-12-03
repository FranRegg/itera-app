import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { createClient } from "@/lib/supabase/server";
import { parseStoryPage } from "@/lib/price-list/story";
import { SHOP } from "@/lib/shop-info";

export const runtime = "nodejs";

const ASSETS = join(process.cwd(), "src", "assets");

let assets: Promise<{ bg: string; logo: string; regular: Buffer; bold: Buffer }> | null = null;
function loadAssets() {
  assets ??= Promise.all([
    readFile(join(ASSETS, "story-bg.jpg")),
    readFile(join(ASSETS, "story-logo.png")),
    readFile(join(ASSETS, "fonts", "Geist-Regular.ttf")),
    readFile(join(ASSETS, "fonts", "Geist-Bold.ttf")),
  ]).then(([bg, logo, regular, bold]) => ({
    bg: `data:image/jpeg;base64,${bg.toString("base64")}`,
    logo: `data:image/png;base64,${logo.toString("base64")}`,
    regular,
    bold,
  }));
  return assets;
}

const INK = "#0f172a";
const MUTED = "#475569";

/** Historia de Instagram (1080×1920) con una página de la lista de precios. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return new Response("No autorizado", { status: 401 });

  const page = parseStoryPage(await request.json().catch(() => null));
  if (!page) return new Response("Datos inválidos", { status: 400 });
  const { bg, logo, regular, bold } = await loadAssets();

  return new ImageResponse(
    (
      <div style={{ width: 1080, height: 1920, display: "flex", position: "relative", fontFamily: "Geist" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={bg} width={1080} height={1920} style={{ position: "absolute", top: 0, left: 0 }} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            padding: "140px 80px 110px",
            color: INK,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={130} height={130} alt={SHOP.name} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 66, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1 }}>{page.title}</div>
              <div style={{ display: "flex", fontSize: 32, color: MUTED, marginTop: 8 }}>
                {page.date}
                {page.pages > 1 ? `  ·  ${page.page} de ${page.pages}` : ""}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", marginTop: 56, flexGrow: 1 }}>
            {page.items.map((it, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "20px 0",
                  borderTop: i === 0 ? "none" : "2px solid rgba(15,23,42,0.12)",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", maxWidth: 600 }}>
                  <div style={{ fontSize: 40, fontWeight: 700 }}>{it.model}</div>
                  {it.detail && <div style={{ fontSize: 28, color: MUTED, marginTop: 4 }}>{it.detail}</div>}
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                  <div style={{ fontSize: 46, fontWeight: 700 }}>{it.usd}</div>
                  {it.ars && <div style={{ fontSize: 28, color: MUTED, marginTop: 2 }}>{it.ars}</div>}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 24, fontSize: 30, color: INK }}>
            <span>WhatsApp {SHOP.whatsapp}</span>
            <span style={{ color: MUTED }}>·</span>
            <span>{SHOP.instagram}</span>
            <span style={{ color: MUTED }}>·</span>
            <span>{SHOP.web}</span>
          </div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
