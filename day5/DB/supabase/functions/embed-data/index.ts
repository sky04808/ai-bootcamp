// data 테이블에서 임베딩이 비어 있는 규정을 찾아 Gemini로 임베딩해 저장한다.
// 필요한 비밀값: GEMINI_API_KEY (Supabase 대시보드 > Edge Functions > Secrets)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "gemini-embedding-2";
const DIMENSIONS = 768; // data.embedding 컬럼 크기와 같아야 함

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) return json({ error: "GEMINI_API_KEY 비밀값이 없습니다." }, 500);

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: rows, error } = await sb
    .from("data")
    .select("id, title, content")
    .is("embedding", null)
    .order("id");
  if (error) return json({ error: error.message }, 500);
  if (!rows || rows.length === 0) return json({ embedded: 0, message: "새로 임베딩할 규정이 없습니다." });

  // 문서용 형식: "title: {제목} | text: {내용}"
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:batchEmbedContents`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        requests: rows.map((r) => ({
          model: `models/${MODEL}`,
          content: { parts: [{ text: `title: ${r.title} | text: ${r.content ?? ""}` }] },
          output_dimensionality: DIMENSIONS,
        })),
      }),
    },
  );
  if (!res.ok) return json({ error: "Gemini 호출 실패", status: res.status, detail: await res.text() }, 502);

  const { embeddings } = await res.json() as { embeddings: { values: number[] }[] };
  if (!embeddings || embeddings.length !== rows.length) {
    return json({ error: "Gemini 응답 개수가 요청과 다릅니다." }, 502);
  }

  const done: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const values = embeddings[i].values;
    if (values.length !== DIMENSIONS) {
      return json({ error: `차원이 ${values.length}입니다 (기대값 ${DIMENSIONS}).`, done }, 502);
    }
    const { error: upErr } = await sb
      .from("data")
      .update({ embedding: JSON.stringify(values) })
      .eq("id", rows[i].id);
    if (upErr) return json({ error: upErr.message, done }, 500);
    done.push(rows[i].id);
  }

  return json({ embedded: done.length, ids: done, model: MODEL, dimensions: DIMENSIONS });
});
