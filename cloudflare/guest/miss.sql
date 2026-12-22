-- 못 답한 질문 집계 표. 질문 글·IP·객실 칸은 만들지 않는다(functions/_lib/miss.js 머리말).
-- npx wrangler d1 execute vivaldis-guest-miss --remote --file miss.sql
CREATE TABLE IF NOT EXISTS miss (
  day   TEXT NOT NULL,
  topic TEXT NOT NULL,
  lang  TEXT NOT NULL,
  n     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, topic, lang)
) WITHOUT ROWID;
