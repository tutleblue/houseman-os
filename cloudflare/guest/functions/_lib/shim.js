/* kb.js·search.js가 window.GuestKB로 자신을 노출하므로 서버에 window를 만들어 둔다 */
if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
