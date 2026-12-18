"""notices.csv로 주간 공지 리포트(HTML)를 만든다.

사용법
  python report.py                     이번 주 리포트
  python report.py --week 2026-12-14   그 날짜가 속한 주(월~일) 리포트

결과
  report_<그 주 월요일>.html  주마다 따로 저장 (덮어쓰지 않음)
  report.html                 가장 최근에 만든 리포트 (같은 내용 복사본)

외부 라이브러리 없이 표준 라이브러리만 쓰며, 차트는 SVG로 직접 그린다.
"""

import argparse
import csv
import datetime as dt
import html
import math
import os
import sys
from collections import Counter

BASE_DIR = os.path.dirname(os.path.abspath(__file__))  # 어디서 실행해도 같은 폴더 기준
CSV_PATH = os.path.join(BASE_DIR, "notices.csv")
SOURCE_URL = "https://www.cu.ac.kr/plaza/notice/lesson"
SOURCE_NAME = "대구가톨릭대학교 학사공지(수업/학적)"
KEYWORDS = ["장학", "취업", "마감"]
WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"]
KST = dt.timezone(dt.timedelta(hours=9))


# ---------------------------------------------------------------- 데이터

def load_notices() -> list[dict]:
    if not os.path.exists(CSV_PATH):
        sys.exit(f"{CSV_PATH} 가 없습니다. 먼저 python collect.py 를 실행하세요.")
    rows = []
    with open(CSV_PATH, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            # 날짜는 '2026/12/14', '2026.12.14', '2026-12-14' 모두 받아서 date로 통일
            raw = r["날짜"].strip().replace("/", "-").replace(".", "-")
            r["date"] = dt.date.fromisoformat(raw)
            r["keywords"] = [k for k in r.get("키워드", "").split(",") if k]
            rows.append(r)
    return rows


def week_range(day: dt.date) -> tuple[dt.date, dt.date]:
    monday = day - dt.timedelta(days=day.weekday())
    return monday, monday + dt.timedelta(days=6)


def in_range(rows, start, end):
    return [r for r in rows if start <= r["date"] <= end]


# ---------------------------------------------------------------- 차트 (SVG)

def nice_max(value: int) -> tuple[int, int]:
    """y축 최댓값과 눈금 간격 (정수 건수용)."""
    top = max(value, 1)
    step = max(1, math.ceil(top / 4))
    return step * math.ceil(top / step), step


def line_chart(day_counts: list[int | None]) -> str:
    """요일별 공지 수 선 그래프. None인 날(아직 오지 않은 날)은 그리지 않는다."""
    w, h = 560, 240
    left, right, top, bottom = 40, 16, 16, 32
    pw, ph = w - left - right, h - top - bottom
    known = [c for c in day_counts if c is not None]
    ymax, step = nice_max(max(known) if known else 0)
    x = lambda i: left + pw * i / 6
    y = lambda v: top + ph - ph * v / ymax

    parts = []
    for t in range(0, ymax + 1, step):  # 가로 눈금선과 y축 숫자
        cls = "axis" if t == 0 else "grid"
        parts.append(f'<line class="{cls}" x1="{left}" x2="{w - right}" y1="{y(t):.1f}" y2="{y(t):.1f}"/>')
        parts.append(f'<text class="tick" x="{left - 8}" y="{y(t) + 4:.1f}" text-anchor="end">{t}</text>')
    for i, name in enumerate(WEEKDAYS):
        parts.append(f'<text class="tick" x="{x(i):.1f}" y="{h - 10}" text-anchor="middle">{name}</text>')

    pts = [(x(i), y(c)) for i, c in enumerate(day_counts) if c is not None]
    if len(pts) > 1:
        d = " ".join(f"{'M' if j == 0 else 'L'}{px:.1f},{py:.1f}" for j, (px, py) in enumerate(pts))
        parts.append(f'<path class="line" d="{d}"/>')
    for i, c in enumerate(day_counts):
        if c is None:
            continue
        parts.append(f'<circle class="dot" cx="{x(i):.1f}" cy="{y(c):.1f}" r="4.5"/>')

    # 마우스를 올릴 영역: 점보다 넓게, 요일 칸 전체
    band = pw / 6
    for i, c in enumerate(day_counts):
        tip = f"{WEEKDAYS[i]}요일: {c}건" if c is not None else f"{WEEKDAYS[i]}요일: 아직 지나지 않음"
        parts.append(
            f'<rect class="hit" x="{x(i) - band / 2:.1f}" y="{top}" width="{band:.1f}" height="{ph}" '
            f'data-tip="{tip}" data-x="{x(i):.1f}"/>'
        )
    parts.append(f'<line class="crosshair" x1="0" x2="0" y1="{top}" y2="{top + ph}"/>')
    return (f'<svg class="chart" viewBox="0 0 {w} {h}" role="img" '
            f'aria-label="요일별 공지 수 선 그래프">{"".join(parts)}</svg>')


def bar_chart(items: list[tuple[str, int]]) -> str:
    """키워드별 건수 가로 막대 그래프 (큰 순서대로)."""
    w = 560
    left, right, row, gap, top = 56, 48, 28, 12, 8
    h = top + len(items) * (row + gap)
    pw = w - left - right
    vmax = max(max(v for _, v in items), 1)
    parts = [f'<line class="axis" x1="{left}" x2="{left}" y1="{top - 4}" y2="{h - gap + 4}"/>']
    for i, (name, v) in enumerate(items):
        yy = top + i * (row + gap)
        bw = pw * v / vmax
        parts.append(f'<text class="label" x="{left - 10}" y="{yy + row / 2 + 5}" text-anchor="end">{name}</text>')
        if bw > 0:
            r = min(4, bw)  # 끝(값 쪽)만 둥글게, 기준선 쪽은 각지게
            parts.append(
                f'<path class="bar" d="M{left},{yy} h{bw - r:.1f} a{r},{r} 0 0 1 {r},{r} '
                f'v{row - 2 * r} a{r},{r} 0 0 1 -{r},{r} h-{bw - r:.1f} z"/>'
            )
        parts.append(f'<text class="value" x="{left + bw + 8:.1f}" y="{yy + row / 2 + 5}">{v}건</text>')
        parts.append(f'<rect class="hit" x="0" y="{yy - gap / 2}" width="{w}" height="{row + gap}" '
                     f'data-tip="{name}: {v}건"/>')
    return (f'<svg class="chart" viewBox="0 0 {w} {h}" role="img" '
            f'aria-label="키워드별 공지 수 막대 그래프">{"".join(parts)}</svg>')


# ---------------------------------------------------------------- 리포트

def build_report(rows: list[dict], start: dt.date, end: dt.date, now: dt.datetime) -> str:
    today = now.date()
    week = sorted(in_range(rows, start, end), key=lambda r: r["date"], reverse=True)
    prev = in_range(rows, start - dt.timedelta(days=7), start - dt.timedelta(days=1))
    kw_counts = {k: sum(1 for r in week if k in r["keywords"]) for k in KEYWORDS}
    kw_any = sum(1 for r in week if r["keywords"])

    # 요일별 건수. 이번 주라면 오늘 이후의 날은 None(아직 모름)으로 둔다.
    by_day = Counter(r["date"].weekday() for r in week)
    day_counts = [
        None if start + dt.timedelta(days=i) > today else by_day.get(i, 0)
        for i in range(7)
    ]

    period = f"{start:%Y-%m-%d} (월) ~ {end:%Y-%m-%d} (일)"
    is_partial = start <= today <= end  # 일요일도 하루가 끝나기 전이므로 진행 중

    # ---- 해석 문장: 데이터로 확인되는 사실만
    facts = []
    if week:
        diff = len(week) - len(prev)
        if diff > 0:
            cmp = f"지난주({len(prev)}건)보다 {diff}건 많습니다"
        elif diff < 0:
            cmp = f"지난주({len(prev)}건)보다 {-diff}건 적습니다"
        else:
            cmp = f"지난주({len(prev)}건)와 같습니다"
        facts.append(f"이 기간에 올라온 공지는 {len(week)}건으로, {cmp}.")
        top_n = max(by_day.values())
        top_days = [WEEKDAYS[i] for i in range(7) if by_day.get(i, 0) == top_n]
        facts.append(f"가장 많이 올라온 요일은 {', '.join(top_days)}요일({top_n}건)입니다.")
        if kw_any:
            detail = ", ".join(f"{k} {v}건" for k, v in kw_counts.items() if v)
            facts.append(f"제목에 키워드가 들어간 공지는 {kw_any}건입니다 ({detail}).")
        else:
            facts.append("제목에 장학, 취업, 마감이 들어간 공지는 없습니다.")
    if is_partial:
        facts.append(f"이번 주가 끝나지 않았으므로 {today:%m월 %d일}까지의 집계입니다.")

    # ---- 핵심 숫자
    tiles = [
        ("이 주의 공지", f"{len(week)}건", period),
        ("지난주 공지", f"{len(prev)}건", f"{start - dt.timedelta(days=7):%m/%d} ~ {start - dt.timedelta(days=1):%m/%d}"),
        ("키워드 포함", f"{kw_any}건", "제목에 장학·취업·마감"),
    ]
    tiles_html = "".join(
        f'<div class="tile"><div class="tile-label">{a}</div><div class="tile-value">{b}</div>'
        f'<div class="tile-sub">{c}</div></div>' for a, b, c in tiles
    )

    if not week:
        body = (f'<section class="card empty"><p>이 주({period})에는 수집된 공지가 없습니다.</p>'
                f'<p class="muted">collect.py로 수집한 첫 페이지에 이 기간 글이 없거나, 아직 수집하지 않은 기간일 수 있습니다.</p></section>')
    else:
        # 요일별 표 (차트를 표로 보기)
        day_rows = "".join(
            f"<tr><td>{WEEKDAYS[i]}</td><td>{(start + dt.timedelta(days=i)):%m/%d}</td>"
            f"<td class='num'>{'-' if c is None else c}</td></tr>"
            for i, c in enumerate(day_counts)
        )
        kw_sorted = sorted(kw_counts.items(), key=lambda kv: (-kv[1], KEYWORDS.index(kv[0])))
        if kw_any:
            kw_chart = bar_chart(kw_sorted)
        else:
            kw_chart = '<p class="chart-empty">이 주에는 키워드가 들어간 공지가 없습니다.</p>'
        kw_rows = "".join(f"<tr><td>{k}</td><td class='num'>{v}</td></tr>" for k, v in kw_sorted)

        detail_rows = "".join(
            f"<tr data-title=\"{html.escape(r['제목'])}\" data-keywords=\"{html.escape(','.join(r['keywords']))}\">"
            f"<td class='nowrap'>{r['date']:%Y-%m-%d}</td>"
            f"<td><a href=\"{html.escape(r['링크'])}\" target=\"_blank\" rel=\"noopener\">{html.escape(r['제목'])}</a></td>"
            f"<td>{''.join(f'<span class=\"tag\">{html.escape(k)}</span>' for k in r['keywords'])}</td></tr>"
            for r in week
        )
        body = f"""
<section class="card">
  <h2>요약</h2>
  <ul class="facts">{''.join(f'<li>{html.escape(s)}</li>' for s in facts)}</ul>
</section>
<div class="grid2">
  <section class="card">
    <h2>요일별 공지 수</h2>
    {line_chart(day_counts)}
    <details><summary>표로 보기</summary>
      <table><thead><tr><th>요일</th><th>날짜</th><th class="num">건수</th></tr></thead><tbody>{day_rows}</tbody></table>
    </details>
  </section>
  <section class="card">
    <h2>키워드별 공지 수</h2>
    {kw_chart}
    <details><summary>표로 보기</summary>
      <table><thead><tr><th>키워드</th><th class="num">건수</th></tr></thead><tbody>{kw_rows}</tbody></table>
    </details>
  </section>
</div>
<section class="card detail-card">
  <h2>상세 목록 <span class="muted">({len(week)}건)</span></h2>
  <div class="filter-bar" hidden>
    <label class="search"><span class="muted">제목 검색</span>
      <input type="search" id="q" placeholder="예: 장학금" autocomplete="off"></label>
    <div class="kw-buttons" role="group" aria-label="키워드로 거르기">
      <button type="button" data-kw="" class="active" aria-pressed="true">전체</button>
      {''.join(f'<button type="button" data-kw="{k}" aria-pressed="false">{k}</button>' for k in KEYWORDS)}
    </div>
    <span class="muted" id="shown" aria-live="polite"></span>
  </div>
  <table class="detail"><thead><tr><th>날짜</th><th>제목</th><th>키워드</th></tr></thead>
  <tbody>{detail_rows}</tbody></table>
  <p class="no-match muted" hidden>조건에 맞는 공지가 없습니다.</p>
</section>"""

    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>주간 공지 리포트 {start:%Y-%m-%d}</title>
<style>
.viz-root {{
  color-scheme: light;
  --page: #f9f9f9; --surface: #ffffff;
  --text-primary: #191919; --text-secondary: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --border: rgba(11,11,11,0.10);
  --series-1: #257de0; --accent: #e2603f;
}}
@media screen and (prefers-color-scheme: dark) {{  /* 인쇄는 항상 라이트 색: 종이에 어두운 배경이 찍히지 않게 */
  .viz-root {{
    color-scheme: dark;
    --page: #0b0b0b; --surface: #191919;
    --text-primary: #efefef; --text-secondary: #9c9c9c;
    --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
    --series-1: #338ced;
  }}
}}
* {{ box-sizing: border-box; }}
body {{ margin: 0; }}
.viz-root {{ background: var(--page); color: var(--text-primary); min-height: 100vh;
  font-family: system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; line-height: 1.5; }}
.wrap {{ max-width: 1040px; margin: 0 auto; padding: 32px 20px 48px; }}
header .eyebrow {{ color: var(--accent); font-weight: 700; font-size: 14px; }}
h1 {{ margin: 4px 0 4px; font-size: 28px; }}
.period {{ color: var(--text-secondary); margin: 0 0 24px; }}
h2 {{ font-size: 17px; margin: 0 0 12px; }}
.tiles {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 12px; }}
.tile, .card {{ background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; }}
.tile-label {{ color: var(--text-secondary); font-size: 14px; }}
.tile-value {{ font-size: 32px; font-weight: 700; margin: 2px 0; }}
.tile-sub {{ color: var(--text-secondary); font-size: 12px; }}
.card {{ margin-bottom: 12px; }}
.grid2 {{ display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }}
.grid2 .card {{ margin-bottom: 12px; }}
.facts {{ margin: 0; padding-left: 20px; }}
.muted {{ color: var(--text-secondary); font-weight: 400; font-size: 14px; }}
.chart {{ width: 100%; height: auto; display: block; overflow: visible; }}
.chart .grid {{ stroke: var(--grid); stroke-width: 1; }}
.chart .axis {{ stroke: var(--axis); stroke-width: 1; }}
.chart .tick {{ fill: var(--text-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }}
.chart .label {{ fill: var(--text-primary); font-size: 13px; }}
.chart .value {{ fill: var(--text-secondary); font-size: 12px; }}
.chart .line {{ fill: none; stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; }}
.chart .dot {{ fill: var(--series-1); stroke: var(--surface); stroke-width: 2; }}
.chart .bar {{ fill: var(--series-1); }}
.chart .hit {{ fill: transparent; cursor: default; }}
.chart .crosshair {{ stroke: var(--axis); stroke-width: 1; stroke-dasharray: 3 3; visibility: hidden; }}
.chart-empty {{ color: var(--text-secondary); padding: 40px 0; text-align: center; margin: 0; }}
details {{ margin-top: 8px; font-size: 14px; }}
summary {{ cursor: pointer; color: var(--text-secondary); }}
table {{ width: 100%; border-collapse: collapse; font-size: 14px; }}
th, td {{ text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--grid); vertical-align: top; }}
th {{ color: var(--text-secondary); font-weight: 600; }}
.num {{ text-align: right; font-variant-numeric: tabular-nums; }}
.nowrap {{ white-space: nowrap; font-variant-numeric: tabular-nums; }}
a {{ color: var(--text-primary); }}
.tag {{ display: inline-block; padding: 1px 8px; margin-right: 4px; border-radius: 999px;
  font-size: 12px; border: 1px solid var(--accent); color: var(--text-primary); }}
.empty p {{ margin: 4px 0; }}
.filter-bar {{ display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0 0 12px; }}
.filter-bar[hidden], .no-match[hidden], tr[hidden] {{ display: none; }}
.search {{ display: flex; align-items: center; gap: 8px; }}
.search input {{ font: inherit; font-size: 14px; padding: 6px 10px; min-width: 200px;
  color: var(--text-primary); background: var(--surface); border: 1px solid var(--axis); border-radius: 8px; }}
.kw-buttons {{ display: flex; gap: 6px; }}
.kw-buttons button {{ font: inherit; font-size: 13px; padding: 4px 12px; border-radius: 999px; cursor: pointer;
  color: var(--text-primary); background: var(--surface); border: 1px solid var(--border); }}
.kw-buttons button.active {{ border-color: var(--accent); font-weight: 700; }}
.no-match {{ margin: 12px 0 0; }}
footer {{ color: var(--text-secondary); font-size: 13px; margin-top: 20px; }}
footer a {{ color: var(--text-secondary); }}
#tip {{ position: fixed; pointer-events: none; background: var(--surface); color: var(--text-primary);
  border: 1px solid var(--border); border-radius: 6px; padding: 4px 8px; font-size: 13px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.15); display: none; }}
@media screen and (max-width: 720px) {{ .tiles, .grid2 {{ grid-template-columns: 1fr; }} }}
/* 인쇄용 (추가 실습 8): A4 세로, 검색창·버튼 숨김, 차트와 표가 페이지 중간에 잘리지 않게 */
@page {{ size: A4 portrait; margin: 12mm; }}
@media print {{
  .viz-root {{ background: var(--surface); min-height: 0; }}
  .wrap {{ max-width: none; padding: 0; }}
  .filter-bar, .no-match, #tip, details {{ display: none !important; }}
  .chart .crosshair {{ visibility: hidden !important; }}  /* 마우스를 차트에 올린 채 인쇄해도 점선이 찍히지 않게 */
  tr[hidden] {{ display: table-row; }}  /* 화면에서 걸러 둔 행도 모두 인쇄: 건수와 표가 일치하게 */
  .tile, .card, tr, svg {{ break-inside: avoid; }}
  .detail-card {{ break-inside: auto; }}  /* 긴 상세 표는 행 단위로 넘어가고 머리글은 다음 쪽에 다시 */
  thead {{ display: table-header-group; }}
  h2 {{ break-after: avoid; }}
  a {{ text-decoration: none; }}
}}
</style>
</head>
<body>
<div class="viz-root">
<div class="wrap">
<header>
  <div class="eyebrow">주간 공지 리포트</div>
  <h1>{SOURCE_NAME}</h1>
  <p class="period">{period}</p>
</header>
<div class="tiles">{tiles_html}</div>
{body}
<footer>
  생성 시각: {now:%Y-%m-%d %H:%M} (한국 시간) · 출처: <a href="{SOURCE_URL}" target="_blank" rel="noopener">{SOURCE_NAME}</a><br>
  수집 범위: collect.py로 수집한 목록 첫 페이지(고정 공지 포함, 전체 {len(rows)}건) 중 해당 기간의 글만 집계했습니다.
</footer>
</div>
</div>
<div id="tip" role="tooltip"></div>
<script>
// 차트에 마우스를 올리면 값 표시 (선 그래프는 세로 안내선도 함께)
(function () {{
  var tip = document.getElementById('tip');
  document.querySelectorAll('.chart .hit').forEach(function (el) {{
    var svg = el.ownerSVGElement, cross = svg.querySelector('.crosshair');
    el.addEventListener('mousemove', function (e) {{
      tip.textContent = el.getAttribute('data-tip');
      tip.style.display = 'block';
      tip.style.left = (e.clientX + 12) + 'px';
      tip.style.top = (e.clientY + 12) + 'px';
      if (cross && el.dataset.x) {{
        cross.setAttribute('x1', el.dataset.x); cross.setAttribute('x2', el.dataset.x);
        cross.style.visibility = 'visible';
      }}
    }});
    el.addEventListener('mouseleave', function () {{
      tip.style.display = 'none';
      if (cross) cross.style.visibility = 'hidden';
    }});
  }});
}})();

// 상세 목록 거르기: 제목 검색 + 키워드 버튼 (둘 다 맞는 행만 보임)
(function () {{
  var bar = document.querySelector('.filter-bar');
  if (!bar) return;  // 공지가 없는 주에는 표가 없음
  var input = document.getElementById('q');
  var shown = document.getElementById('shown');
  var noMatch = document.querySelector('.no-match');
  var rows = document.querySelectorAll('table.detail tbody tr');
  var buttons = bar.querySelectorAll('.kw-buttons button');
  var keyword = '';

  function apply() {{
    var q = input.value.trim().toLowerCase();
    var visible = 0;
    rows.forEach(function (tr) {{
      var okText = tr.dataset.title.toLowerCase().indexOf(q) !== -1;
      var okKw = !keyword || tr.dataset.keywords.split(',').indexOf(keyword) !== -1;
      tr.hidden = !(okText && okKw);
      if (!tr.hidden) visible += 1;
    }});
    shown.textContent = (q || keyword) ? rows.length + '건 중 ' + visible + '건 표시' : '';
    noMatch.hidden = visible > 0;
  }}

  input.addEventListener('input', apply);
  buttons.forEach(function (b) {{
    b.addEventListener('click', function () {{
      keyword = b.dataset.kw;
      buttons.forEach(function (x) {{
        x.classList.toggle('active', x === b);
        x.setAttribute('aria-pressed', x === b);
      }});
      apply();
    }});
  }});
  bar.hidden = false;  // JavaScript가 동작할 때만 검색창을 보여 준다
}})();
</script>
</body>
</html>
"""


def parse_week(value: str) -> dt.date:
    try:
        return dt.date.fromisoformat(value)
    except ValueError:
        raise argparse.ArgumentTypeError("날짜는 YYYY-MM-DD 형식으로 입력하세요. 예: 2026-12-14")


def main() -> None:
    parser = argparse.ArgumentParser(description="notices.csv로 주간 공지 리포트를 만듭니다.")
    parser.add_argument("--week", type=parse_week, help="이 날짜가 속한 주(월~일)의 리포트 (YYYY-MM-DD)")
    args = parser.parse_args()

    now = dt.datetime.now(KST)
    start, end = week_range(args.week or now.date())
    rows = load_notices()
    page = build_report(rows, start, end, now)

    dated = os.path.join(BASE_DIR, f"report_{start:%Y-%m-%d}.html")
    latest = os.path.join(BASE_DIR, "report.html")
    for path in (dated, latest):
        with open(path, "w", encoding="utf-8") as f:
            f.write(page)

    count = len(in_range(rows, start, end))
    label = "이번 주" if args.week is None else "지정한 주"
    print(f"{label} 리포트 생성 ({start} ~ {end}, 공지 {count}건) -> {os.path.basename(dated)}, report.html")
    if count == 0:
        print("  이 기간에는 공지가 없어 안내 문구만 넣었습니다.")


if __name__ == "__main__":
    main()
