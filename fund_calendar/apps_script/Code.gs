/**
 * 차봇 자금현황 캘린더 대시보드 (Google Apps Script 웹앱)
 * ---------------------------------------------------------------
 * 데이터 원본: ★2026_자금 현황 보고 (Google Sheets)
 *   - 자금현황_YYMM : 일자별 자금 종합(입금/지급/잔액) → 법인별 일별 가용자금
 *   - 매출_YYMM     : 매출(입금) 상세 - H열 입금일, M열 당월입금, P열 품의No.
 *   - 지출_YYMM     : 지출(지급) 상세 - A열 지급일, F열 실지급액, J열 품의No
 *
 * 품의번호가 있으면 '확정', 없으면 '추정'으로 표시한다(판정은 Index.html 파서가 한다).
 * 시트를 열 때마다 원본을 직접 읽으므로 시트를 수정하면 대시보드에 바로 반영된다.
 * (빠른 응답을 위해 CACHE_SECONDS 동안 캐시 → 화면의 '파일 → 시트에서 새로고침'은 캐시를 무시하고 다시 읽음)
 * 새 달 시트(예: 자금현황_2611)를 같은 양식으로 추가하면 월 선택 목록에 자동으로 나타난다.
 *
 * 배포: 배포 → 새 배포 → 유형 '웹 앱' → 실행 사용자 '나', 액세스 '도메인 내 사용자' 권장.
 * URL 뒤에 ?m=2609 를 붙이면 해당 월로 바로 연다.
 */

const SPREADSHEET_ID = '여기에_스프레드시트_ID'; // docs.google.com/spreadsheets/d/<이 부분>/edit
const TZ = 'Asia/Seoul';
const CACHE_SECONDS = 60;

const KINDS = ['매출', '지출', '자금현황'];
const DROP_HEADERS = ['은행', '계좌번호', '예금주']; // 대시보드에 필요 없는 민감 컬럼
const BALANCE_ROWS = 60; // 자금현황 시트는 상단 '1. 자금 종합' 표만 읽는다.
const CACHE_CHUNK = 90000; // CacheService 값 하나는 100KB 제한

function doGet(e) {
  const t = HtmlService.createTemplateFromFile('Index');
  const m = String((e && e.parameter && e.parameter.m) || '').replace(/[^0-9-]/g, '').slice(0, 7);
  t.initialMonth = m;
  return t.evaluate()
    .setTitle('차봇 자금현황 캘린더')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** 월 목록: '자금현황_YYMM' 시트(사본 제외) 기준, 'YYYY-MM' 오름차순 */
function getMonths() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const keys = ss.getSheets()
    .map(s => s.getName().trim())
    .map(n => (n.match(/^자금현황_(\d{4})$/) || [])[1])
    .filter(Boolean)
    .map(yymm => '20' + yymm.slice(0, 2) + '-' + yymm.slice(2));
  return Array.from(new Set(keys)).sort();
}

/**
 * 한 달치 시트 원본을 JSON 문자열로 돌려준다.
 * @param {string} key 'YYYY-MM'
 * @param {boolean} force true 면 캐시를 무시한다.
 */
function getMonthData(key, force) {
  if (!/^\d{4}-\d{2}$/.test(key)) throw new Error('잘못된 월: ' + key);
  const yymm = key.slice(2, 4) + key.slice(5);
  const cacheKey = 'fund:v1:' + yymm;
  if (!force) {
    const hit = cacheGet_(cacheKey);
    if (hit) return hit;
  }

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const tz = ss.getSpreadsheetTimeZone() || TZ;
  const sheets = {};
  KINDS.forEach(kind => {
    const sh = ss.getSheetByName(kind + '_' + yymm) || ss.getSheetByName(kind + '_20' + yymm);
    if (sh) sheets[sh.getName()] = dumpSheet_(sh, kind, tz);
  });
  const json = JSON.stringify({
    sheets: sheets,
    source: ss.getName(),
    sheetUrl: ss.getUrl(),
    generatedAt: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') + ' 시트 조회',
  });
  cachePut_(cacheKey, json);
  return json;
}

function dumpSheet_(sh, kind, tz) {
  const lastRow = kind === '자금현황' ? Math.min(sh.getLastRow(), BALANCE_ROWS) : sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return [];
  const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const conv = v => {
    if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    if (typeof v === 'string') { v = v.trim(); return v === '' ? null : v; }
    return v === '' ? null : v;
  };
  let rows = values.map(r => r.map(conv));
  if (kind !== '자금현황') {
    const keep = rows[0].map((h, i) => (DROP_HEADERS.indexOf(h) >= 0 ? -1 : i)).filter(i => i >= 0);
    rows = rows.map(r => keep.map(i => r[i]));
  }
  rows = rows.map(r => {
    let n = r.length;
    while (n > 0 && r[n - 1] == null) n--;
    return r.slice(0, n);
  });
  return [rows[0]].concat(rows.slice(1).filter(r => r.length));
}

function cacheGet_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const n = Number(cache.get(key + ':n'));
    if (!n) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + ':' + i);
    const parts = cache.getAll(keys);
    const out = [];
    for (let i = 0; i < n; i++) {
      if (parts[key + ':' + i] == null) return null;
      out.push(parts[key + ':' + i]);
    }
    return out.join('');
  } catch (err) {
    return null;
  }
}

function cachePut_(key, str) {
  try {
    const chunks = {};
    let n = 0;
    for (let i = 0; i < str.length; i += CACHE_CHUNK) chunks[key + ':' + n++] = str.slice(i, i + CACHE_CHUNK);
    chunks[key + ':n'] = String(n);
    CacheService.getScriptCache().putAll(chunks, CACHE_SECONDS);
  } catch (err) {
    // 캐시 실패는 무시한다(다음 요청에서 시트를 다시 읽음).
  }
}
