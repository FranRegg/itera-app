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

const ORANGE = "#f97316";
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
            padding: "130px 64px 90px",
            color: INK,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
            <div
              style={{
                display: "flex",
                width: 150,
                height: 150,
                borderRadius: 36,
                background: "white",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 8px 24px rgba(15,23,42,0.12)",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={128} height={128} alt={SHOP.name} />
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.05 }}>{page.title}</div>
              <div style={{ display: "flex", fontSize: 32, color: MUTED, marginTop: 8 }}>
                {page.date}
                {page.pages > 1 ? `  ·  ${page.page} de ${page.pages}` : ""}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 40, flexGrow: 1 }}>
            {page.items.map((it, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 32px",
                  borderRadius: 28,
                  background: "rgba(255,255,255,0.88)",
                  border: it.featured ? `5px solid ${ORANGE}` : "5px solid rgba(255,255,255,0)",
                  boxShadow: "0 6px 18px rgba(15,23,42,0.10)",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", maxWidth: 600 }}>
                  <div style={{ fontSize: 38, fontWeight: 700 }}>{it.model}</div>
                  {it.detail && <div style={{ fontSize: 28, color: MUTED, marginTop: 4 }}>{it.detail}</div>}
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                  <div style={{ fontSize: 46, fontWeight: 700, color: it.featured ? ORANGE : INK }}>{it.usd}</div>
                  {it.ars && <div style={{ fontSize: 28, color: MUTED, marginTop: 2 }}>{it.ars}</div>}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 28,
              marginTop: 28,
              padding: "20px 32px",
              borderRadius: 999,
              background: INK,
              color: "white",
              fontSize: 30,
            }}
          >
            <span>WhatsApp {SHOP.whatsapp}</span>
            <span style={{ color: ORANGE }}>·</span>
            <span>{SHOP.instagram}</span>
            <span style={{ color: ORANGE }}>·</span>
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
