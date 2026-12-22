/* 못 답한 질문 집계 — 어떤 안내가 모자란지 알기 위해 **주제와 횟수만** 센다.

   남기는 것: 날짜(한국), 미리 정한 주제 이름, 질문 언어, 횟수. 이 네 칸뿐이다(miss.sql).
   남기지 않는 것: 질문 글, IP, 묵는 동·객실 타입, 시각, 기기 정보. 주제는 아래 목록의 이름만 쓴다 — 손님이 친 글자는 어떤 칸에도 들어가지 않는다.
   보는 법: cd cloudflare/guest → npx wrangler d1 execute vivaldis-guest-miss --remote --command "SELECT topic, lang, SUM(n) n FROM miss GROUP BY 1,2 ORDER BY 3 DESC" */

// 앞에서부터 처음 맞는 주제 하나. 새 주제는 여기에만 더한다
export const TOPICS = [
  ['응급·병원·약', /병원|약국|응급|아프|아파|다쳤|다친|의사|진료|해열|hospital|doctor|pharmacy|medicine|病院|薬|医院|药/i],
  ['행사·공연', /행사|공연|축제|이벤트|불꽃|콘서트|카운트다운|크리스마스|\bevents?\b|\bshows?\b|festival|firework|concert|イベント|花火|活动|烟花/i],
  ['객실 고장·불편', /고장|안 ?나와|안 ?켜|안 ?열|막혔|누수|소음|시끄|냄새|벌레|추워요|broken|noise|noisy|not working|壊れ|騒|坏了|吵/i],
  ['비품·요청', /수건|타월|비품|칫솔|치약|샴푸|드라이|이불|베개|충전기|어댑터|변압|우산|슬리퍼|towel|blanket|pillow|charger|adapter|umbrella|タオル|充電|傘|毛巾|充电|雨伞/i],
  ['아기·키즈', /아기|유아|젖병|분유|기저귀|유모차|아이랑|baby|stroller|diaper|赤ちゃん|ベビー|婴儿|宝宝/i],
  ['반려동물', /반려|강아지|애견|고양이|펫|\bdogs?\b|\bcats?\b|\bpets?\b|犬|ペット|狗|宠物/i],
  ['택시·대리·렌터카', /택시|대리|렌터카|렌트카|카카오 ?t|taxi|\buber\b|rent ?a ?car|car rental|タクシー|レンタカー|出租车|租车/i],
  ['셔틀·버스·기차', /셔틀|버스|기차|열차|ktx|itx|터미널|정류장|공항|shuttle|\bbus\b|train|airport|バス|電車|空港|巴士|火车|机场/i],
  ['주차·전기차', /주차|발렛|전기차|충전소|parking|駐車|停车/i],
  ['배달·음식 반입', /배달|배민|쿠팡|반입|포장|delivery|takeout|take-out|出前|デリバリー|外卖/i],
  ['식당·메뉴', /식당|맛집|메뉴|아침|조식|점심|저녁|야식|뷔페|카페|커피|치킨|피자|비건|할랄|채식|restaurant|breakfast|dinner|menu|vegan|halal|レストラン|朝食|食事|餐厅|早餐|吃/i],
  ['마트·편의점·기념품', /마트|편의점|매점|기념품|선물|쇼핑|담배|souvenir|convenience|\bshop|コンビニ|お土産|便利店|纪念品/i],
  ['스키·보드', /스키|보드|슬로프|리프트|렌탈|강습|시즌권|눈 ?상태|설질|\bski|snowboard|slope|\blift\b|スキー|スノボ|ゲレンデ|滑雪|雪道/i],
  ['눈썰매·스노위랜드', /썰매|스노위|눈놀이|sled|snowy|ソリ|そり|雪橇/i],
  ['오션월드·수영장', /오션월드|수영|파도풀|물놀이|락커|구명조끼|ocean ?world|\bpool\b|swim|プール|泳池|游泳/i],
  ['사우나·헬스', /사우나|찜질|목욕|헬스|운동|sauna|\bgym\b|サウナ|ジム|桑拿|健身/i],
  ['놀이시설·체험', /놀이|게임|볼링|노래방|체험|루지|곤돌라|골프|승마|vr|arcade|bowling|karaoke|luge|gondola|ゲーム|体験|游乐|体验/i],
  ['예약·취소·환불', /예약|취소|환불|위약|변경|book|cancel|refund|reserv|予約|キャンセル|预订|取消|退款/i],
  ['입실·퇴실·짐', /입실|퇴실|체크 ?인|체크 ?아웃|연박|짐|캐리어|check ?-?in|check ?-?out|luggage|baggage|チェックイン|チェックアウト|荷物|入住|退房|行李/i],
  ['할인·쿠폰·회원', /할인|쿠폰|회원|포인트|제휴|discount|coupon|member|割引|会員|折扣|会员/i],
  ['요금', /얼마|요금|가격|비용|price|fee|cost|how much|料金|いくら|价格|多少钱/i],
  ['와이파이·TV', /와이파이|인터넷|티비|\btv\b|넷플릭스|wi-?fi|internet|netflix|电视|网络/i],
  ['세탁', /세탁|빨래|건조기|laundry|洗濯|洗衣/i],
  ['현금·환전·택배', /atm|현금|은행|환전|택배|우체국|\bcash\b|exchange|\bbank\b|両替|宅配|换钱|取款|快递/i],
  ['날씨', /날씨|기온|눈 ?와|눈이|비 ?와|weather|天気|天气/i],
  ['주변 관광', /근처|주변|관광|가볼|홍천|춘천|남이섬|nearby|around here|sightsee|観光|周辺|附近|景点/i],
  ['분실물', /분실|잃어버|두고 ?(왔|온)|lost|忘れ物|なくし|丢/i],
];
export const topicOf = (text) => (TOPICS.find(([, re]) => re.test(String(text || ''))) || ['기타'])[0];

/* "이 안내에는 없는 내용"으로 답했는지 — 첫머리만 본다. 외국어는 prompt.js MISS_LINE이 정해 준 문장과 비슷한 말 */
export function saidNone(text) {
  const s = String(text || '').trim().slice(0, 160);
  return /안내에는? ?없는 내용|안내에(는)? 없어요/.test(s)
    || /not (covered|included|available|listed|mentioned) in (this|the|our) (guide|information)|(guide|information) (does not|doesn['’]t) (cover|include|contain|have|mention)/i.test(s)
    || /案内に(は)?(ない|ありません|含まれて(い)?ません|載っていません)/.test(s)
    || /(指南|资料|说明)(中|里)?(没有|未(包含|提及|提供)|不包含)/.test(s);
}

const LANG = { 영어: 'en', 일본어: 'ja', 중국어: 'zh' };
/* 한 번 센다. 표가 없거나 실패해도 답에는 영향이 없다(부르는 쪽이 waitUntil로 넘긴다) */
export async function countMiss(db, day, query, lang) {
  if (!db || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  try {
    await db.prepare('INSERT INTO miss (day, topic, lang, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (day, topic, lang) DO UPDATE SET n = n + 1')
      .bind(day, topicOf(query), LANG[lang] || 'ko').run();
    return true;
  } catch { return false; }
}
