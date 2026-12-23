// 마감 정렬과 날짜 계산 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import { daysLeft, dDayLabel, isValidDate, sortDeadlines, todayInKorea } from '../public/deadlines.js';

const item = (subject, due) => ({ subject, due });
const subjects = (list) => list.map((d) => d.subject);

test('마감이 가까운 순서로 정렬된다', () => {
  const list = [item('영어', '2026-12-30'), item('수학', '2026-12-24'), item('국어', '2027-01-02')];
  assert.deepEqual(subjects(sortDeadlines(list)), ['수학', '영어', '국어']);
});

test('빈 목록이면 빈 배열을 돌려준다', () => {
  assert.deepEqual(sortDeadlines([]), []);
});

test('같은 날짜면 과목 이름순으로 정렬된다', () => {
  const list = [item('영어', '2026-12-24'), item('국어', '2026-12-24'), item('수학', '2026-12-24')];
  assert.deepEqual(subjects(sortDeadlines(list)), ['국어', '수학', '영어']);
});

test('지난 마감은 오늘과 앞으로의 마감보다 앞에 온다', () => {
  const list = [item('오늘', '2026-12-23'), item('내일', '2026-12-24'), item('지남', '2026-12-20')];
  assert.deepEqual(subjects(sortDeadlines(list)), ['지남', '오늘', '내일']);
});

test('정렬해도 원본 배열은 바뀌지 않는다', () => {
  const list = [item('영어', '2026-12-30'), item('수학', '2026-12-24')];
  sortDeadlines(list);
  assert.deepEqual(subjects(list), ['영어', '수학']);
});

test('남은 날 수: 오늘 0, 지난 날 음수, 해가 바뀌어도 맞다', () => {
  assert.equal(daysLeft('2026-12-23', '2026-12-23'), 0);
  assert.equal(daysLeft('2026-12-20', '2026-12-23'), -3);
  assert.equal(daysLeft('2027-01-01', '2026-12-31'), 1);
  assert.equal(dDayLabel('2026-12-23', '2026-12-23'), '오늘 마감');
  assert.equal(dDayLabel('2026-12-20', '2026-12-23'), '3일 지남');
});

test('오늘 날짜는 한국 시간 기준이다', () => {
  // 한국 시간으로 12월 24일 오전 0시 30분 (UTC로는 아직 23일)
  assert.equal(todayInKorea(new Date('2026-12-23T15:30:00Z')), '2026-12-24');
});

test('달력에 없는 날짜는 거절한다', () => {
  assert.equal(isValidDate('2026-12-23'), true);
  for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '', null, 20261223]) assert.equal(isValidDate(bad), false);
});
