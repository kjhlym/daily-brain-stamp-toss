/**
 * 두뇌 스탬프 — 순수 게임 로직
 * ------------------------------------------------------------------
 * 화면(DOM)과 저장소를 전혀 건드리지 않는 함수만 모았습니다.
 * 그래서 `npm test`(node scripts/check-game.mjs)에서 그대로 불러 검증할 수 있습니다.
 *
 * - 날짜 문자열(YYYY-MM-DD) 하나로 그날의 3단계 문제가 결정됩니다(같은 날 = 같은 문제).
 * - 채점 기준: 숫자 기억 40점 · 빠른 암산 30점 · 색깔 함정 30점 = 100점
 */

export const POINTS = { memory: 40, math: 30, stroop: 30 };
export const DAILY_TOTAL = POINTS.memory + POINTS.math + POINTS.stroop;

/** 로컬 시간대 기준 YYYY-MM-DD (앱을 쓰는 사람의 '오늘'을 따릅니다) */
export function dateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 'YYYY-MM-DD' → 그날 문제를 만드는 정수 시드 */
export function seedFromDate(dateStr) {
  const digits = String(dateStr).replace(/[^0-9]/g, '');
  return Number(digits) >>> 0;
}

/** 작고 빠른 결정적 난수 생성기 (mulberry32) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLORS = [
  { name: '빨강', hex: '#e03e36' },
  { name: '파랑', hex: '#2368d6' },
  { name: '초록', hex: '#1f9d55' },
  { name: '노랑', hex: '#d99b00' },
  { name: '보라', hex: '#8a4bd1' },
  { name: '주황', hex: '#e2701a' },
];

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 정답 하나와 가까운 오답 3개 → 화면에 뿌릴 4개 보기 (오름차순, 중복 없음) */
export function buildChoices(answer, rand, spread = 6) {
  const picked = new Set([answer]);
  let guard = 0;
  while (picked.size < 4 && guard < 80) {
    guard += 1;
    const delta = Math.floor(rand() * (spread * 2 + 1)) - spread;
    if (delta !== 0) picked.add(answer + delta);
  }
  let extra = 1;
  while (picked.size < 4) {
    picked.add(answer + (extra % 2 === 0 ? extra : -extra));
    extra += 1;
  }
  return Array.from(picked).sort((a, b) => a - b);
}

/** 그날의 3단계 문제 */
export function buildDailyQuestions(dateStr) {
  const seed = seedFromDate(dateStr);
  const rDigits = mulberry32(seed * 7 + 11);
  const rMath = mulberry32(seed * 13 + 29);
  const rColor = mulberry32(seed * 17 + 3);

  // 1단계 — 순간 숫자 기억 (5자리, 첫 자리는 0이 아니고 같은 숫자가 3번 연속되지 않음)
  let digits = '';
  let guard = 0;
  while (digits.length < 5 && guard < 200) {
    guard += 1;
    const n = Math.floor(rDigits() * 10);
    if (digits.length === 0 && n === 0) continue;
    if (digits.length >= 2 && digits.at(-1) === String(n) && digits.at(-2) === String(n)) continue;
    digits += String(n);
  }
  digits = digits.padEnd(5, '7');

  // 2단계 — 빠른 암산 (두 자리 덧셈·뺄셈)
  const a = 18 + Math.floor(rMath() * 42); // 18~59
  const b = 12 + Math.floor(rMath() * 38); // 12~49
  const c = 5 + Math.floor(rMath() * 25); // 5~29
  const mathAnswer = a + b - c;
  const math = {
    a,
    b,
    c,
    text: `${a} + ${b} − ${c}`,
    answer: mathAnswer,
    choices: buildChoices(mathAnswer, mulberry32(seed * 31 + 7), 7),
  };

  // 3단계 — 색깔 함정 (글자 뜻과 글자 색이 다름)
  const wordIndex = Math.floor(rColor() * COLORS.length);
  let inkIndex = Math.floor(rColor() * COLORS.length);
  if (inkIndex === wordIndex) inkIndex = (inkIndex + 1 + Math.floor(rColor() * (COLORS.length - 2))) % COLORS.length;
  const ink = COLORS[inkIndex];
  const stroop = {
    word: COLORS[wordIndex].name,
    inkName: ink.name,
    inkHex: ink.hex,
    choices: COLORS.map((color) => color.name),
  };

  return { dateStr, digits, math, stroop };
}

/**
 * 최근 7일 스탬프판 (오늘이 마지막 칸)
 * @returns {{key:string, day:number, weekday:string, isToday:boolean}[]}
 */
export function lastSevenDays(today = new Date()) {
  const out = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    out.push({
      key: dateKey(d),
      day: d.getDate(),
      weekday: WEEKDAY[d.getDay()],
      isToday: i === 0,
    });
  }
  return out;
}

/**
 * 연속 출석 일수.
 * 오늘 아직 안 찍었어도 어제까지 이어졌다면 그 연속은 살아 있는 것으로 봅니다.
 */
export function streakLength(stamps, today = new Date()) {
  const has = (date) => Object.prototype.hasOwnProperty.call(stamps, dateKey(date));
  let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!has(cursor)) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  while (streak < 3650) {
    if (!has(cursor)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** 스탬프판 + 연속 일수 + 오늘 완료 여부를 한 번에 */
export function computeStats(stamps = {}, today = new Date()) {
  const board = lastSevenDays(today).map((cell) => ({
    ...cell,
    done: Object.prototype.hasOwnProperty.call(stamps, cell.key),
    score: stamps[cell.key],
  }));
  const todayKey = dateKey(today);
  return {
    board,
    doneCount: board.filter((cell) => cell.done).length,
    doneToday: Object.prototype.hasOwnProperty.call(stamps, todayKey),
    todayScore: stamps[todayKey],
    streak: streakLength(stamps, today),
  };
}

/** 오늘 기록은 '가장 높은 점수'로 남깁니다(다시 풀어도 기록이 내려가지 않음) */
export function mergeStamp(stamps = {}, dateStr, score) {
  const prev = Number(stamps[dateStr]);
  const next = Number.isFinite(prev) ? Math.max(prev, Number(score) || 0) : Number(score) || 0;
  return { ...stamps, [dateStr]: next };
}

/** 점수 → 두뇌 나이 문구 (만점 100점 기준) */
export function brainAgeLabel(score) {
  if (score >= 100) return '두뇌 나이 20대 · 오늘 최고예요!';
  if (score >= 90) return '두뇌 나이 30대 · 아주 맑아요';
  if (score >= 70) return '두뇌 나이 40대 · 좋아요';
  if (score >= 60) return '두뇌 나이 50대 · 안정적이에요';
  if (score >= 40) return '두뇌 나이 60대 · 내일 한 번 더!';
  return '오늘은 몸풀기 · 내일 다시 도전!';
}

/** 지인에게 보낼 공유 문구 (링크는 토스에서 공유할 때 붙습니다) */
export function shareMessage({ dateStr, score, streak = 0, link = '' }) {
  const lines = [
    `🧠 매일 1분 두뇌 스탬프`,
    `${dateStr} 오늘 내 두뇌 점수는 ${score}점!`,
    streak > 0 ? `${streak}일 연속 출석 중 🔥` : `1분이면 오늘 출석 도장을 찍어요.`,
  ];
  if (link) lines.push(link);
  else lines.push(`토스에서 '두뇌 스탬프'를 찾아 1분만 해 보세요.`);
  return lines.join('\n');
}

/** 3단계 채점 → 0~100점 */
export function scoreRun({ memory = false, math = false, stroop = false }) {
  return (
    (memory ? POINTS.memory : 0) + (math ? POINTS.math : 0) + (stroop ? POINTS.stroop : 0)
  );
}
