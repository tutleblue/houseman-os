# 손님 앱 번역 규칙 (en · ja · zh)

비발디파크 투숙객 안내 앱(docs/guest)의 한국어 원문을 번역한다. 읽는 사람은 **리조트에 묵는 외국인 손님**이다.

## 파일
- 입력: `tools/guest-i18n/chunks/` — `entries-01.json` … `entries-06.json`(안내 항목), `ui.json`(화면 문구), `names.json`(시설·구역 이름)
- 출력: `tools/guest-i18n/out/{lang}/` 에 **같은 파일 이름, 같은 모양**으로 쓴다 (lang = `en` | `ja` | `zh`)
  - `entries-XX.json`: 키(id)와 필드 구조를 그대로 두고 문자열 값만 번역. `rows`는 `[이름, 값]` 쌍 배열, `season`은 `{label, rows}` 배열 — 개수와 순서를 절대 바꾸지 않는다.
  - `ui.json`, `names.json`: `{ "한국어 원문": "번역" }` — 키는 그대로, 값만 채운다.
- 자가 점검: `node tools/guest-i18n/check.cjs {lang} --chunks` → **오류 0**이 될 때까지 고친다.

## 반드시 지킬 것
1. **숫자는 한 글자도 바꾸지 않는다.** 요금(25,000원), 시간(09:00~18:00), 날짜(10.12, 9/29), 전화번호(033-439-7300), 층(16~18층), 인원, 나이, cm, km — 원문 숫자를 그대로 옮긴다. 숫자를 단어로 풀어 쓰지 않는다(“two” 금지). 통화는 `25,000 KRW`(en) / `25,000ウォン`(ja) / `25,000韩元`(zh)처럼 숫자를 유지한다.
2. `{n}`, `{q}`, `{d}` 같은 **자리표시는 그대로** 둔다(위치는 문장에 맞게 옮겨도 된다).
3. 원문에 없는 사실을 더하지 않는다. 모르는 고유명사를 지어내지 않는다.
4. URL·영문 약어(K1 SPEED, PC, BBQ, VAT, Tower A 등)는 그대로.
5. 제목의 ` — ` 구분자(예: "소노캄 — 요청할 수 있는 물품")는 그대로 둔다.
6. `names.json`의 `\n`(줄바꿈) 은 그대로 유지한다.

## 고유명사 — 세 언어 모두 아래 로마자 표기를 쓴다
| 한국어 | 표기 |
|---|---|
| 비발디파크 | Vivaldi Park |
| 소노벨 / 소노벨 Tower A~D | Sono Belle / Sono Belle Tower A~D |
| 소노캄 | Sono Calm |
| 소노펠리체 / 소노펠리체 빌리지 | Sono Felice / Sono Felice Village |
| 소노펫 (클럽&리조트) | Sono Pet (Club & Resort) |
| 오션월드 | Ocean World |
| 스키월드 · 스노위랜드 · 루지월드 | Ski World · Snowy Land · Luge World |
| 메인센터 | Main Center |
| 비바 플렉스 몰 | Viva Flex Mall |
| 소노예약센터 | SONO Reservation Center |
| 프런트 | front desk (ja: フロント, zh: 前台) |
| 노블리안 | Noblian |

- 가게·식당 이름(예: 미채원, 셰프스키친, 굿앤굿스)은 **로마자로 옮기고** 영어·일본어·중국어 뜻을 짓지 않는다. 널리 알려진 브랜드는 원래 표기(Domino's Pizza, Baskin-Robbins, Cinnabon, Dunkin' 등).
- 손님이 현장 안내판과 맞춰 볼 수 있게, **가게·건물 이름 뒤에만** 한국어를 괄호로 붙여도 된다: `Michaewon (미채원)`. 그 밖에는 한글을 남기지 않는다.
- 시설 종류(볼링장, 사우나, 약국, 편의점, 노래연습장 …)는 번역한다.

## 말투
- en: 짧고 친절한 안내문(“You can …”, “Please ask the front desk.”). 미국식 철자.
- ja: です・ます調. 짧게.
- zh: 简体中文, 礼貌简洁(“请…”, “可以…”).
- 화면 문구(ui)는 버튼·라벨이 많다 — 원문 길이와 비슷하게 짧게.
