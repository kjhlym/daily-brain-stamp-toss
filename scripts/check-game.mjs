/**
 * 두뇌 스탬프 — 로직 검증 (네트워크·브라우저 없이 실행)
 *   node scripts/check-game.mjs   (= npm test)
 *
 * 확인 항목
 *   1. 날짜 키 · 요일 계산
 *   2. 날짜 시드 문제 생성(결정성·범위·정답 포함)
 *   3. 최근 7일 스탬프판
 *   4. 연속 출석(스트릭) 계산 — 오늘 미완료·중간 결석 포함
 *   5. 오늘 기록은 최고 점수 유지
 *   6. 두뇌 나이 문구·공유 문구
 */
import {
  DAILY_TOTAL,
  POINTS,
  brainAgeLabel,
  buildChoices,
  buildDailyQuestions,
  computeStats,
  dateKey,
  lastSevenDays,
  mergeStamp,
  mulberry32,
  scoreRun,
  seedFromDate,
  shareMessage,
  streakLength,
} from '../src/game.js';

let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass += 1;
    return;
  }
  failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `기대 ${JSON.stringify(expected)}, 실제 ${JSON.stringify(actual)}`);
}

/* ------------------------- 1. 날짜 ------------------------- */
eq('dateKey: 2026-12-14', dateKey(new Date(2026, 11, 14)), '2026-12-14');
eq('dateKey: 월/일 두 자리 채움', dateKey(new Date(2027, 0, 5)), '2027-01-05');
eq('seedFromDate: 숫자만 추출', seedFromDate('2026-12-14'), 20261214);

const board = lastSevenDays(new Date(2026, 11, 14));
eq('7일판 길이', board.length, 7);
eq('7일판 마지막 칸이 오늘', board.at(-1).key, '2026-12-14');
eq('7일판 첫 칸은 6일 전', board[0].key, '2026-12-08');
eq('7일판 요일(2026-12-14=월)', board.at(-1).weekday, '월');
check('7일판 isToday 는 마지막 한 칸만', board.filter((c) => c.isToday).length === 1);

// 달을 넘어가는 경우(3월 2일 → 2월 24일)
const marchBoard = lastSevenDays(new Date(2027, 2, 2));
eq('월 경계 7일판 첫 칸', marchBoard[0].key, '2027-02-24');
eq('월 경계 7일판 마지막 칸', marchBoard.at(-1).key, '2027-03-02');

/* ------------------------- 2. 문제 생성 ------------------------- */
const q1 = buildDailyQuestions('2026-12-14');
const q2 = buildDailyQuestions('2026-12-14');
eq('같은 날짜는 같은 숫자 문제', q1.digits, q2.digits);
eq('같은 날짜는 같은 암산 문제', q1.math.text, q2.math.text);
eq('같은 날짜는 같은 색깔 문제', [q1.stroop.word, q1.stroop.inkName], [q2.stroop.word, q2.stroop.inkName]);

check('숫자 5자리', q1.digits.length === 5, q1.digits);
check('숫자는 0~9로만', /^[0-9]{5}$/.test(q1.digits), q1.digits);
check('첫 자리는 0이 아님', q1.digits[0] !== '0', q1.digits);

let firstDigitZero = 0;
let badLength = 0;
for (let i = 0; i < 400; i += 1) {
  const d = new Date(2026, 0, 1 + i);
  const q = buildDailyQuestions(dateKey(d));
  if (q.digits.length !== 5) badLength += 1;
  if (q.digits[0] === '0') firstDigitZero += 1;
  if (q.math.answer !== q.math.a + q.math.b - q.math.c) badLength += 1;
  if (!q.math.choices.includes(q.math.answer)) badLength += 1;
  if (q.math.choices.length !== 4) badLength += 1;
  if (new Set(q.math.choices).size !== 4) badLength += 1;
  if (q.stroop.word === q.stroop.inkName) badLength += 1;
  if (!q.stroop.choices.includes(q.stroop.inkName)) badLength += 1;
}
eq('400일 연속 문제 형식 오류', badLength, 0);
eq('400일 중 첫 자리 0인 날', firstDigitZero, 0);

// 날짜마다 문제가 실제로 바뀌는지(같은 숫자가 반복되지 않는지)
const digitSet = new Set();
for (let i = 0; i < 60; i += 1) {
  digitSet.add(buildDailyQuestions(dateKey(new Date(2026, 5, 1 + i))).digits);
}
check('60일 중 서로 다른 숫자 문제', digitSet.size >= 55, `${digitSet.size}종`);

check('암산 보기 4개·정답 포함', q1.math.choices.length === 4 && q1.math.choices.includes(q1.math.answer));
check('암산 보기는 오름차순', q1.math.choices.every((v, i, arr) => i === 0 || arr[i - 1] < v), String(q1.math.choices));
check('색깔 보기 4개 이상', q1.stroop.choices.length >= 4);

// 오답 생성기: 정답을 포함하고 중복이 없다
const rand = mulberry32(42);
const choices = buildChoices(57, rand, 7);
check('buildChoices: 정답 포함', choices.includes(57), String(choices));
check('buildChoices: 중복 없음', new Set(choices).size === choices.length, String(choices));
check('buildChoices: 4개', choices.length === 4, String(choices));

/* ------------------------- 3. 채점 ------------------------- */
eq('만점', scoreRun({ memory: true, math: true, stroop: true }), DAILY_TOTAL);
eq('0점', scoreRun({}), 0);
eq('첫 문제만', scoreRun({ memory: true }), POINTS.memory);
eq('점수 합 100', POINTS.memory + POINTS.math + POINTS.stroop, 100);

/* ------------------------- 4. 스트릭 ------------------------- */
const day = (n) => new Date(2026, 11, n);
const stampsOf = (keys) => Object.fromEntries(keys.map((k) => [k, 80]));

eq('기록 없음 → 0', streakLength({}, day(14)), 0);
eq('오늘만 출석 → 1', streakLength(stampsOf(['2026-12-14']), day(14)), 1);
eq(
  '3일 연속',
  streakLength(stampsOf(['2026-12-12', '2026-12-13', '2026-12-14']), day(14)),
  3,
);
eq(
  '오늘 미완료 + 어제까지 3일 → 3',
  streakLength(stampsOf(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']), day(14)),
  4,
);
eq(
  '중간 결석이면 끊김',
  streakLength(stampsOf(['2026-12-11', '2026-12-13', '2026-12-14']), day(14)),
  2,
);
eq(
  '오늘·어제 모두 없음 → 0',
  streakLength(stampsOf(['2026-12-12']), day(14)),
  0,
);

const stats = computeStats(stampsOf(['2026-12-08', '2026-12-10', '2026-12-14']), day(14));
eq('7일 완료 개수', stats.doneCount, 3);
eq('오늘 완료 여부', stats.doneToday, true);
eq('오늘 점수', stats.todayScore, 80);
eq('보드 칸 수', stats.board.length, 7);
check('보드 완료 표시', stats.board.filter((c) => c.done).length === 3);

const emptyStats = computeStats({}, day(14));
eq('빈 기록 doneToday', emptyStats.doneToday, false);
eq('빈 기록 streak', emptyStats.streak, 0);

/* ------------------------- 5. 기록 병합 ------------------------- */
const merged = mergeStamp({ '2026-12-14': 70 }, '2026-12-14', 40);
eq('낮은 점수로 다시 풀어도 기록 유지', merged['2026-12-14'], 70);
const merged2 = mergeStamp({ '2026-12-14': 40 }, '2026-12-14', 100);
eq('높은 점수는 갱신', merged2['2026-12-14'], 100);
const merged3 = mergeStamp({}, '2026-12-13', 60);
eq('새 날짜 추가', merged3, { '2026-12-13': 60 });
check('원본 객체를 바꾸지 않음', !('2026-12-13' in merged));

/* ------------------------- 6. 문구 ------------------------- */
check('만점 두뇌 나이 문구', brainAgeLabel(100).includes('20대'), brainAgeLabel(100));
check('중간 점수 문구', brainAgeLabel(70).includes('40대'), brainAgeLabel(70));
check('낮은 점수 문구', brainAgeLabel(30).length > 0, brainAgeLabel(30));

const share = shareMessage({ dateStr: '2026-12-14', score: 70, streak: 3, link: 'intoss://daily-brain-stamp' });
check('공유 문구에 점수', share.includes('70점'), share);
check('공유 문구에 날짜', share.includes('2026-12-14'), share);
check('공유 문구에 연속 일수', share.includes('3일'), share);
check('공유 문구에 링크', share.includes('intoss://daily-brain-stamp'), share);
check('링크 없는 공유 문구', shareMessage({ dateStr: '2026-12-14', score: 70 }).includes('토스에서'), '');

/* ------------------------- 결과 ------------------------- */
const total = pass + failures.length;
if (failures.length === 0) {
  console.log(`✅ 두뇌 스탬프 로직 검증 통과 — ${pass}/${total}건`);
  process.exit(0);
}

console.error(`❌ 실패 ${failures.length}건 / 전체 ${total}건`);
for (const failure of failures) console.error(` - ${failure}`);
process.exit(1);
