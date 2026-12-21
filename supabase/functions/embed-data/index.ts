// data(회사규정)와 profile(자기소개) 테이블에서 임베딩이 비어 있는 행을 찾아 Gemini로 임베딩해 저장한다.
// 필요한 비밀값: GEMINI_API_KEY (Supabase 대시보드 > Edge Functions > Secrets)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "gemini-embedding-2";
const DIMENSIONS = 768; // embedding 컬럼 크기와 같아야 함
const BATCH = 50;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

type Row = { id: number; title: string; content: string | null; project?: string };

// 테이블별로 임베딩할 문서의 제목 만들기
const TABLES: { name: string; columns: string; docTitle: (r: Row) => string }[] = [
  { name: "data", columns: "id, title, content", docTitle: (r) => r.title },
  { name: "profile", columns: "id, project, title, content", docTitle: (r) => `${r.project} · ${r.title}` },
];

async function embedTable(sb: any, key: string, t: (typeof TABLES)[number]) {
  const { data: rows, error } = await sb
    .from(t.name).select(t.columns).is("embedding", null).order("id").limit(BATCH);
  if (error) throw new Error(`${t.name}: ${error.message}`);
  if (!rows || rows.length === 0) return [];

  // 문서용 형식: "title: {제목} | text: {내용}"
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:batchEmbedContents`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        requests: (rows as Row[]).map((r) => ({
          model: `models/${MODEL}`,
          content: { parts: [{ text: `title: ${t.docTitle(r)} | text: ${r.content ?? ""}` }] },
          output_dimensionality: DIMENSIONS,
        })),
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const { embeddings } = await res.json() as { embeddings: { values: number[] }[] };
  if (!embeddings || embeddings.length !== rows.length) throw new Error("Gemini 응답 개수가 요청과 다릅니다.");

  const done: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const values = embeddings[i].values;
    if (values.length !== DIMENSIONS) throw new Error(`차원이 ${values.length}입니다 (기대값 ${DIMENSIONS}).`);
    const { error: upErr } = await sb.from(t.name).update({ embedding: JSON.stringify(values) }).eq("id", rows[i].id);
    if (upErr) throw new Error(`${t.name}: ${upErr.message}`);
    done.push(rows[i].id);
  }
  return done;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) return json({ error: "GEMINI_API_KEY 비밀값이 없습니다." }, 500);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const result: Record<string, number[]> = {};
  try {
    for (const t of TABLES) result[t.name] = await embedTable(sb, geminiKey, t);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e), done: result }, 502);
  }
  const embedded = Object.values(result).reduce((n, ids) => n + ids.length, 0);
  return json({ embedded, ids: result, model: MODEL, dimensions: DIMENSIONS });
});
