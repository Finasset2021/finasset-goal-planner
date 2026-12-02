import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import * as ReactPdf from "@react-pdf/renderer";
import { db, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { compute } from "@/lib/engine/engine";
import { DEFAULT_CONFIG, EngineConfig, PlannerInputs, QBY, QUESTIONS } from "@/lib/engine/config";
import { inr } from "@/lib/engine/format";
import { DISCLAIMER, MF_RISK } from "@/lib/consent";

export const runtime = "nodejs";

// react-pdf needs pdfkit's 14 built-in fonts (the report itself is set in Noto Sans). On serverless
// hosts pdfkit can't read that font data from its package folder, so we register it ourselves before
// rendering; react-pdf retries any font that failed earlier. Native import() reaches the same
// ES-module copy of pdfkit that react-pdf uses; the bundler would otherwise give us a separate
// CommonJS copy with its own font registry. The static import above lets the build ship react-pdf.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const nativeImport = new Function("s", "return import(s)") as (s: string) => Promise<any>;
// react-pdf loads all 14 built-in PDF fonts up front, so every one must be registered.
const STD_FONTS = ["Courier", "CourierBold", "CourierOblique", "CourierBoldOblique", "Helvetica", "HelveticaBold", "HelveticaOblique", "HelveticaBoldOblique", "TimesRoman", "TimesBold", "TimesItalic", "TimesBoldItalic", "Symbol", "ZapfDingbats"];
let stdFonts: Promise<void> | null = null;
function ensureStdFonts() {
  stdFonts ??= Promise.all([nativeImport("pdfkit"), ...STD_FONTS.map((n) => nativeImport(`pdfkit/standard-fonts/${n}`))])
    .then(([pdfkit, ...fonts]) => pdfkit.registerStdFonts?.(...fonts.map((f) => f.default)))
    .catch((e) => { stdFonts = null; console.error("Could not register pdfkit standard fonts", e); });
  return stdFonts;
}

async function loadReactPdf(): Promise<typeof ReactPdf> {
  await ensureStdFonts();
  // react-pdf preloads its default font when it is first imported; if that happened before the
  // fonts were registered, load it again now. Already-loaded fonts return straight away.
  const store = ReactPdf.Font as unknown as { load?: (d: { fontFamily: string; fontStyle: string; fontWeight: number }) => Promise<void> };
  await Promise.all([["normal", 400], ["normal", 700], ["italic", 400], ["italic", 700]].map(([fontStyle, fontWeight]) =>
    store.load?.({ fontFamily: "Helvetica", fontStyle: String(fontStyle), fontWeight: Number(fontWeight) })));
  return ReactPdf;
}

// Font and logo are loaded over HTTP from the app's own public folder, which works on any host
// (serverless functions often can't read files from disk).
let fontsFor = "";
function registerFonts(Font: typeof ReactPdf.Font, origin: string) {
  if (fontsFor === origin) return;
  Font.register({ family: "Noto", fonts: [{ src: `${origin}/fonts/NotoSans-Regular.ttf` }, { src: `${origin}/fonts/NotoSans-Bold.ttf`, fontWeight: 700 }] });
  Font.registerHyphenationCallback((w) => [w]);
  fontsFor = origin;
}

// The PDF font has no arrow or approx glyphs; swap them for plain text.
const clean = (s: string) => s.replace(/→/g, "->").replace(/≈/g, "about");

const BLUE = "#2477b8", ORANGE = "#f67c20", INK = "#0f1c2e", MUTE = "#55606e", LINE = "#d6e0ec";
const s = {
  page: { fontFamily: "Noto", fontSize: 9.5, color: INK, padding: 36, paddingBottom: 54, lineHeight: 1.4 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 2, borderBottomColor: BLUE, paddingBottom: 10, marginBottom: 14 },
  logo: { width: 86 },
  h1: { fontSize: 17, fontWeight: 700, lineHeight: 1.3, marginBottom: 2 },
  h2: { fontSize: 12, fontWeight: 700, color: BLUE, marginTop: 14, marginBottom: 6 },
  mute: { color: MUTE },
  hero: { flexDirection: "row", gap: 10, marginBottom: 4 },
  tile: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 8 },
  big: { fontSize: 15, fontWeight: 700, lineHeight: 1.3, marginVertical: 2 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 4 },
  th: { fontWeight: 700, color: MUTE },
  r: { textAlign: "right" },
  bar: { flexDirection: "row", height: 12, borderRadius: 3, overflow: "hidden", marginVertical: 6 },
  flag: { backgroundColor: "#fff3e2", padding: 6, borderRadius: 4, marginBottom: 3 },
  sign: { flexDirection: "row", gap: 30, marginTop: 30 },
  signBox: { flex: 1, borderTopWidth: 1, borderTopColor: INK, paddingTop: 4 },
  foot: { position: "absolute", bottom: 20, left: 36, right: 36, fontSize: 7.5, color: MUTE, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 5 },
} satisfies Record<string, ReactPdf.Styles[string]>;
const CLASS_COL: Record<string, string> = { Equity: BLUE, Hybrid: "#6f5bd0", Debt: "#6f9d2f", Gold: ORANGE, Liquid: "#29a3a3" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return new Response("Not signed in", { status: 401 });
  const { id } = await params;
  const [row] = await db.select({ l: schema.leads, cfg: schema.engineConfigs }).from(schema.leads)
    .innerJoin(schema.engineConfigs, eq(schema.leads.engineId, schema.engineConfigs.id)).where(eq(schema.leads.id, id));
  if (!row) return new Response("Not found", { status: 404 });
  const { l, cfg } = row;
  const origin = req.nextUrl.origin;
  try {
  const { Document, Font, Image, Page, Text, View, renderToBuffer } = await loadReactPdf();
  registerFonts(Font, origin);
  const config = { ...DEFAULT_CONFIG, ...(cfg.config as Partial<EngineConfig>) } as EngineConfig;
  const inp = l.inputs as PlannerInputs;
  const r = compute(inp, config);
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const ans = (id: string) => (id === "exp" ? inp.expSel.map((i) => QBY.exp.o[i]?.[0]).join(", ") : QBY[id].o.find((o) => o[1] === inp.ans[id])?.[0]) || "Not answered";
  const years = r.path.filter((p) => p[0] === 0 || p[0] === r.path.length - 1 || p[0] % Math.max(1, Math.ceil((r.path.length - 1) / 8)) === 0);

  const doc = (
    <Document title={`Finasset goal plan - ${l.name}`} author="Finasset" subject="Risk profile and goal plan">
      <Page size="A4" style={s.page}>
        <View style={s.head}>
          <View><Text style={s.h1}>Goal plan and risk profile</Text><Text style={s.mute}>Prepared for {l.name} · {date}</Text></View>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={`${origin}/finasset-logo.png`} style={s.logo} />
        </View>

        <View style={s.hero}>
          <View style={s.tile}><Text style={s.mute}>Investor type</Text><Text style={s.big}>{r.investorType}</Text><Text>{r.profile}</Text></View>
          <View style={s.tile}><Text style={s.mute}>Goal: {l.goalName}</Text><Text style={s.big}>{inr(r.goalFuture)}</Text><Text>needed in {inp.years} years</Text></View>
          <View style={s.tile}><Text style={s.mute}>Projected corpus</Text><Text style={[s.big, { color: r.pctFunded >= 100 ? "#2e7d32" : ORANGE }]}>{inr(r.corpus)}</Text><Text>{Math.round(r.pctFunded)}% of goal{r.sipNeeded ? `; SIP needed ${inr(r.sipNeeded)}/mo` : ""}</Text></View>
        </View>
        <Text style={s.mute}>{r.investorTypeText} Risk capacity {r.capacity.toFixed(2)} of 5, risk tolerance {r.tolerance.toFixed(2)} of 5.</Text>

        <Text style={s.h2}>Suggested allocation</Text>
        <View style={s.bar}>{r.rows.map((x) => <View key={x.category} style={{ width: `${x.weight}%`, backgroundColor: CLASS_COL[x.assetClass], borderRightWidth: 1, borderRightColor: "#fff" }} />)}</View>
        <View style={[s.row, s.th]}><Text style={{ flex: 3 }}>Scheme (regular plan)</Text><Text style={{ flex: 2 }}>Category</Text><Text style={[{ flex: 1 }, s.r]}>Weight</Text><Text style={[{ flex: 1.3 }, s.r]}>SIP / month</Text><Text style={[{ flex: 1.3 }, s.r]}>Lump sum</Text></View>
        {r.rows.map((x) => (
          <View key={x.category} style={s.row} wrap={false}>
            <Text style={{ flex: 3 }}>{x.scheme}{x.alternate ? `\nor ${x.alternate}` : ""}</Text>
            <Text style={{ flex: 2 }}>{x.category} ({x.assetClass})</Text>
            <Text style={[{ flex: 1 }, s.r]}>{x.weight}%</Text>
            <Text style={[{ flex: 1.3 }, s.r]}>{inr(Math.round((inp.sip * x.weight) / 100))}</Text>
            <Text style={[{ flex: 1.3 }, s.r]}>{inr(Math.round((inp.lump * x.weight) / 100))}</Text>
          </View>
        ))}

        <Text style={s.h2}>Projection</Text>
        <Text style={s.mute}>{inr(inp.lump)} now + {inr(inp.sip)} a month, rising {inp.step}% a year{inp.exist ? `, plus ${inr(inp.exist)} already saved at ${inp.eret}%` : ""}. Assumed return {r.mixReturn.toFixed(1)}% a year; range shows 2% lower and higher.</Text>
        <View style={[s.row, s.th]}><Text style={{ flex: 1 }}>Year</Text><Text style={[{ flex: 2 }, s.r]}>Put in</Text><Text style={[{ flex: 2 }, s.r]}>Projected value</Text><Text style={[{ flex: 3 }, s.r]}>Range</Text></View>
        {years.map(([y, v, i]) => (
          <View key={y} style={s.row}><Text style={{ flex: 1 }}>{y === 0 ? "Today" : `Year ${y}`}</Text><Text style={[{ flex: 2 }, s.r]}>{inr(i)}</Text><Text style={[{ flex: 2 }, s.r]}>{inr(v)}</Text><Text style={[{ flex: 3 }, s.r]}>{inr(r.low[y][1])} to {inr(r.high[y][1])}</Text></View>
        ))}

        {r.flags.length > 0 && (<><Text style={s.h2}>Points discussed</Text>{r.flags.map((f) => <Text key={f} style={s.flag}>{f}</Text>)}</>)}

        <Text style={s.h2} break>Risk profile answers</Text>
        {QUESTIONS.map((q) => (
          <View key={q.id} style={s.row} wrap={false}><Text style={{ flex: 3, color: MUTE }}>{q.type === "loss" ? "If ₹1,00,000 fell to ₹80,000 in six months, I would" : q.t}</Text><Text style={{ flex: 2, fontWeight: 700 }}>{ans(q.id)}</Text></View>
        ))}
        <Text style={s.h2}>How the profile was worked out</Text>
        {r.trace.map((t, i) => <Text key={i}>{i + 1}. {clean(t)}</Text>)}
        <Text style={[s.mute, { marginTop: 6 }]}>Engine settings version {cfg.version}. Consent recorded {l.consentAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}: {l.consentText}</Text>

        <Text style={s.h2}>Important information</Text>
        <Text>{DISCLAIMER}</Text>
        <Text style={{ fontWeight: 700, marginTop: 4 }}>{MF_RISK}</Text>

        <View style={s.sign} wrap={false}>
          <View style={s.signBox}><Text>Client: {l.name}</Text><Text style={s.mute}>I confirm these answers describe my situation.</Text></View>
          <View style={s.signBox}><Text>For Finasset</Text><Text style={s.mute}>Name, signature and date</Text></View>
        </View>

        <Text style={s.foot} fixed render={({ pageNumber, totalPages }) => `NLF Adhira Asset Services LLP (Finasset) · AMFI-registered Mutual Fund Distributor · ARN-195172 · Bhubaneswar · 0674-2542670 · Page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>
  );

  const buf = await renderToBuffer(doc);
  const file = `Finasset-plan-${l.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}.pdf`;
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("PDF report failed", e);
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(`The PDF report could not be created.\n\nReason: ${msg}\n\nPlease send this message to whoever maintains the planner.`, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
