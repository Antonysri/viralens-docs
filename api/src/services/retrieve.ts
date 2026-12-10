import { query } from "../db.js";

export interface RetrievedChunk {
  id: string;
  document_id: string;
  document_name: string;
  version_id: string;
  version_number: number;
  page: number;
  content: string;
}

export async function retrieveHybridChunks(
  userId: string,
  queryEmbedding: number[],
  queryText: string
): Promise<RetrievedChunk[]> {
  const vecLiteral = `[${queryEmbedding.join(",")}]`;
  const result = await query<RetrievedChunk>(
    `WITH scope AS (
       SELECT c.id, c.page, c.content, c.version_id, c.embedding, c.tsv,
              d.id AS document_id, d.name AS document_name, v.number AS version_number
       FROM chunks c
       JOIN documents d ON d.active_version_id = c.version_id
       JOIN versions v ON v.id = c.version_id
       WHERE c.user_id = $1 AND d.user_id = $1 AND v.status = 'ready'
     ),
     v AS (
       SELECT id, row_number() OVER (ORDER BY embedding <=> $2::vector) AS r
       FROM scope
       ORDER BY embedding <=> $2::vector
       LIMIT 20
     ),
     q AS (
       SELECT CASE
         WHEN plainto_tsquery('english', $3)::text <> ''
           THEN replace(plainto_tsquery('english', $3)::text, '&', '|')::tsquery
         ELSE NULL::tsquery
       END AS t
     ),
     k AS (
       SELECT id, row_number() OVER (ORDER BY ts_rank(tsv, q.t) DESC) AS r
       FROM scope, q
       WHERE q.t IS NOT NULL AND tsv @@ q.t
       ORDER BY r
       LIMIT 20
     )
     SELECT s.id, s.document_id, s.document_name, s.version_id, s.version_number, s.page, s.content
     FROM (
       SELECT id, r FROM v
       UNION ALL
       SELECT id, r FROM k
     ) x
     JOIN scope s USING (id)
     GROUP BY s.id, s.document_id, s.document_name, s.version_id, s.version_number, s.page, s.content
     ORDER BY sum(1.0 / (60 + x.r)) DESC
     LIMIT 8`,
    [userId, vecLiteral, queryText]
  );

  return result.rows;
}
