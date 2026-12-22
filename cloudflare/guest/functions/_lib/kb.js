/* docs/guest의 kb.js·search.js를 서버에서 그대로 쓴다 (브라우저용 스크립트라 window가 필요하다).
   ESM import는 순서대로 평가되므로 shim이 먼저 window를 만든다. */
import './shim.js';
import '../../../../docs/guest/kb.js';
import '../../../../docs/guest/search.js';
import '../../../../docs/guest/stay.js';

export const KB = globalThis.GuestKB;
export const Search = globalThis.GuestSearch;
export const Stay = globalThis.GuestStay;
