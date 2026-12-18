"""KRX에서 내려받은 코스피 일별 시세 CSV로 주간 지수 리포트(HTML)를 만든다.

사용법
  python stock_report.py                     데이터의 마지막 날짜가 속한 주
  python stock_report.py --week 2026-12-14   그 날짜가 속한 주(월~금)
  python stock_report.py --file data_0020_20261218.csv   입력 파일 직접 지정

입력
  data_*.csv       KRX 정보데이터시스템 [개별지수 시세 추이]에서 받은 CSV
                   (머리글: 일자,종가,대비,등락률,...). 여러 개면 가장 최근에 받은 파일을 쓴다.
  stock_base.csv   지난주 마지막 종가를 CSV에서 못 찾을 때 쓰는 보조 값 (출처를 함께 적어 둔다)

잠정치 판정
  파일을 받은 시각이 마지막 날짜의 15:30(장 마감) 이전이면 그날 값은 '장중 잠정'으로 표시한다.

결과
  stock_report_<그 주 월요일>.html, stock_report.html (가장 최근 리포트)
"""

import argparse
import csv
import datetime as dt
import glob
import html
import math
import os
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BASE_CSV = os.path.join(BASE_DIR, "stock_base.csv")
KST = dt.timezone(dt.timedelta(hours=9))
MARKET_CLOSE = dt.time(15, 30)
WEEKDAYS = ["월", "화", "수", "목", "금"]
DAILY_HEADER = ["일자", "종가", "대비", "등락률"]


# ---------------------------------------------------------------- 읽기

def read_csv(path: str) -> list[list[str]]:
    for enc in ("utf-8-sig", "cp949"):  # KRX CSV는 cp949로 내려온다
        try:
            with open(path, newline="", encoding=enc) as f:
                return list(csv.reader(f))
        except UnicodeDecodeError:
            continue
    sys.exit(f"{path} 의 인코딩을 읽을 수 없습니다.")


def num(text: str) -> float | None:
    text = text.replace(",", "").strip()
    return float(text) if text else None


def parse_date(text: str) -> dt.date:
    return dt.date.fromisoformat(text.strip().replace("/", "-").replace(".", "-"))


def find_daily_csv() -> str:
    candidates = []
    for path in glob.glob(os.path.join(BASE_DIR, "data_*.csv")):
        rows = read_csv(path)
        if rows and rows[0][:4] == DAILY_HEADER:
            candidates.append(path)
    if not candidates:
        sys.exit("일별 시세 CSV(머리글: 일자,종가,대비,등락률)를 찾지 못했습니다. KRX [개별지수 시세 추이]에서 받아 주세요.")
    return max(candidates, key=os.path.getmtime)


def load_daily(path: str) -> list[dict]:
    rows = read_csv(path)
    head = rows[0]
    col = {name: head.index(name) for name in head}
    days = []
    for r in rows[1:]:
        if not r or not r[0].strip():
            continue
        days.append({
            "date": parse_date(r[col["일자"]]),
            "close": num(r[col["종가"]]),
            "change": num(r[col["대비"]]),
            "rate": num(r[col["등락률"]]),
            "volume": num(r[col["거래량"]]) if "거래량" in col else None,        # 천 주
            "value": num(r[col["거래대금"]]) if "거래대금" in col else None,      # 백만 원
            "provisional": False,
        })
    return sorted(days, key=lambda d: d["date"])


def load_base(before: dt.date, daily: list[dict]) -> tuple[dt.date, float, str] | None:
    """주 시작일 이전의 마지막 종가. CSV에 있으면 그것을, 없으면 stock_base.csv를 쓴다."""
    prev = [d for d in daily if d["date"] < before]
    if prev:
        d = prev[-1]
        return d["date"], d["close"], "일별 시세 CSV"
    if os.path.exists(BASE_CSV):
        rows = read_csv(BASE_CSV)
        cands = [(parse_date(r[0]), num(r[1]), r[2] if len(r) > 2 else "stock_base.csv")
                 for r in rows[1:] if r and r[0].strip()]
        cands = [c for c in cands if c[0] < before]
        if cands:
            return max(cands)
    return None


# ---------------------------------------------------------------- 차트

def nice_step(span: float, target: int = 5) -> float:
    raw = span / target
    mag = 10 ** math.floor(math.log10(raw))
    for m in (1, 2, 2.5, 5, 10):
        if raw <= m * mag:
            return m * mag
    return 10 * mag


def fmt(v: float, digits: int = 2) -> str:
    return f"{v:,.{digits}f}"


def signed(v: float, digits: int = 2) -> str:
    return f"{v:+,.{digits}f}"


def line_chart(slots: list[dict | None], base: tuple | None) -> str:
    w, h = 560, 260
    left, right, top, bottom = 56, 92, 16, 32
    pw, ph = w - left - right, h - top - bottom
    values = [s["close"] for s in slots if s]
    if base:
        values.append(base[1])
    lo, hi = min(values), max(values)
    step = nice_step(max(hi - lo, 1), 4)
    y0, y1 = math.floor(lo / step) * step, math.ceil(hi / step) * step
    if y0 == y1:
        y1 += step
    x = lambda i: left + pw * i / 4
    y = lambda v: top + ph - ph * (v - y0) / (y1 - y0)

    p = []
    t = y0
    while t <= y1 + 1e-9:
        p.append(f'<line class="grid" x1="{left}" x2="{left + pw}" y1="{y(t):.1f}" y2="{y(t):.1f}"/>')
        p.append(f'<text class="tick" x="{left - 8}" y="{y(t) + 4:.1f}" text-anchor="end">{t:,.0f}</text>')
        t += step
    for i, name in enumerate(WEEKDAYS):
        p.append(f'<text class="tick" x="{x(i):.1f}" y="{h - 10}" text-anchor="middle">{name}</text>')

    if base:  # 지난주 종가 기준선
        p.append(f'<line class="ref" x1="{left}" x2="{left + pw}" y1="{y(base[1]):.1f}" y2="{y(base[1]):.1f}"/>')
        p.append(f'<text class="ref-label" x="{left + pw + 8}" y="{y(base[1]) - 2:.1f}">지난주 종가</text>')
        p.append(f'<text class="ref-label" x="{left + pw + 8}" y="{y(base[1]) + 12:.1f}">{fmt(base[1])}</text>')

    pts = [(i, s) for i, s in enumerate(slots) if s]
    for (i1, a), (i2, b) in zip(pts, pts[1:]):  # 잠정치로 가는 구간은 점선
        cls = "line provisional" if b["provisional"] else "line"
        p.append(f'<line class="{cls}" x1="{x(i1):.1f}" y1="{y(a["close"]):.1f}" x2="{x(i2):.1f}" y2="{y(b["close"]):.1f}"/>')
    for i, s in pts:
        cls = "dot provisional" if s["provisional"] else "dot"
        p.append(f'<circle class="{cls}" cx="{x(i):.1f}" cy="{y(s["close"]):.1f}" r="4.5"/>')
    if pts:  # 마지막 값만 직접 표시
        i, s = pts[-1]
        label = fmt(s["close"]) + (" (잠정)" if s["provisional"] else "")
        p.append(f'<text class="value" x="{x(i):.1f}" y="{y(s["close"]) - 12:.1f}" text-anchor="middle">{label}</text>')

    band = pw / 4
    for i, s in enumerate(slots):
        if s:
            tip = f'{s["date"]:%m/%d}({WEEKDAYS[i]}) 종가 {fmt(s["close"])} ({signed(s["rate"])}%)' + (" · 장중 잠정" if s["provisional"] else "")
        else:
            tip = f"{WEEKDAYS[i]}요일: 데이터 없음"
        p.append(f'<rect class="hit" x="{x(i) - band / 2:.1f}" y="{top}" width="{band:.1f}" height="{ph}" '
                 f'data-tip="{html.escape(tip)}" data-x="{x(i):.1f}"/>')
    p.append(f'<line class="crosshair" x1="0" x2="0" y1="{top}" y2="{top + ph}"/>')
    return f'<svg class="chart" viewBox="0 0 {w} {h}" role="img" aria-label="요일별 코스피 종가 선 그래프">{"".join(p)}</svg>'


def bar_chart(slots: list[dict | None]) -> str:
    """일별 등락률. 0을 기준으로 위(상승, 빨강)와 아래(하락, 파랑)."""
    w, h = 560, 260
    left, right, top, bottom = 48, 16, 24, 32
    pw, ph = w - left - right, h - top - bottom
    rates = [s["rate"] for s in slots if s]
    step = nice_step(max(max(abs(r) for r in rates), 0.5) * 2, 4)
    hi = math.ceil(max(max(rates), 0) / step) * step or step
    lo = math.floor(min(min(rates), 0) / step) * step or -step
    x = lambda i: left + pw * (i + 0.5) / 5
    y = lambda v: top + ph - ph * (v - lo) / (hi - lo)

    p = []
    t = lo
    while t <= hi + 1e-9:
        cls = "axis" if abs(t) < 1e-9 else "grid"
        p.append(f'<line class="{cls}" x1="{left}" x2="{left + pw}" y1="{y(t):.1f}" y2="{y(t):.1f}"/>')
        p.append(f'<text class="tick" x="{left - 8}" y="{y(t) + 4:.1f}" text-anchor="end">{t:+g}%</text>'.replace("+0%", "0%"))
        t += step
    bw = pw / 5 * 0.5
    for i, s in enumerate(slots):
        p.append(f'<text class="tick" x="{x(i):.1f}" y="{h - 10}" text-anchor="middle">{WEEKDAYS[i]}</text>')
        if not s:
            continue
        r = s["rate"]
        y_zero, y_val = y(0), y(r)
        hgt = abs(y_val - y_zero)
        rad = min(4, hgt)
        bx = x(i) - bw / 2
        cls = ("bar up" if r >= 0 else "bar down") + (" provisional" if s["provisional"] else "")
        if r >= 0:  # 값 쪽 끝(위)만 둥글게
            d = (f"M{bx:.1f},{y_zero:.1f} V{y_val + rad:.1f} a{rad},{rad} 0 0 1 {rad},-{rad} "
                 f"H{bx + bw - rad:.1f} a{rad},{rad} 0 0 1 {rad},{rad} V{y_zero:.1f} Z")
            ly = y_val - 8
        else:      # 값 쪽 끝(아래)만 둥글게
            d = (f"M{bx:.1f},{y_zero:.1f} V{y_val - rad:.1f} a{rad},{rad} 0 0 0 {rad},{rad} "
                 f"H{bx + bw - rad:.1f} a{rad},{rad} 0 0 0 {rad},-{rad} V{y_zero:.1f} Z")
            ly = y_val + 16
        p.append(f'<path class="{cls}" d="{d}"/>')
        label = f"{signed(r)}%" + (" 잠정" if s["provisional"] else "")
        p.append(f'<text class="value" x="{x(i):.1f}" y="{ly:.1f}" text-anchor="middle">{label}</text>')
        tip = f'{s["date"]:%m/%d}({WEEKDAYS[i]}) 등락률 {signed(r)}% · 대비 {signed(s["change"])}' + (" · 장중 잠정" if s["provisional"] else "")
        p.append(f'<rect class="hit" x="{x(i) - pw / 10:.1f}" y="{top}" width="{pw / 5:.1f}" height="{ph}" data-tip="{html.escape(tip)}"/>')
    return f'<svg class="chart" viewBox="0 0 {w} {h}" role="img" aria-label="요일별 코스피 등락률 막대 그래프">{"".join(p)}</svg>'


# ---------------------------------------------------------------- 리포트

def build(daily, path, monday, now) -> tuple[str, int]:
    friday = monday + dt.timedelta(days=4)
    week = [d for d in daily if monday <= d["date"] <= friday]
    base = load_base(monday, daily)
    fetched = dt.datetime.fromtimestamp(os.path.getmtime(path), KST)
    src_name = os.path.basename(path)

    slots: list[dict | None] = [None] * 5
    for d in week:
        slots[d["date"].weekday()] = d

    period = f"{monday:%Y-%m-%d} (월) ~ {friday:%Y-%m-%d} (금)"
    facts, tiles = [], []
    any_prov = any(d["provisional"] for d in week)

    if week:
        last = week[-1]
        confirmed = [d for d in week if not d["provisional"]]
        prov_note = " (장중 잠정)" if last["provisional"] else ""
        if base:
            wk = (last["close"] / base[1] - 1) * 100
            tiles.append(("주간 등락률", f"{signed(wk)}%", f"지난주 종가 {fmt(base[1])} → {last['date']:%m/%d} {fmt(last['close'])}" + prov_note))
            facts.append(f"코스피는 지난주 종가({base[0]:%m/%d}) {fmt(base[1])}에서 {last['date']:%m/%d} {fmt(last['close'])}로 "
                         f"{signed(wk)}% 변했습니다{prov_note}.")
            if last["provisional"] and confirmed:
                c = confirmed[-1]
                facts.append(f"확정된 {c['date']:%m/%d}({WEEKDAYS[c['date'].weekday()]}) 종가 기준으로는 {signed((c['close'] / base[1] - 1) * 100)}%입니다.")
        else:
            tiles.append(("주간 등락률", "-", "지난주 종가 데이터가 없어 계산하지 못했습니다"))
        tiles.append(("마지막 값" if last["provisional"] else "주간 마지막 종가",
                      fmt(last["close"]),
                      f"{last['date']:%m/%d}({WEEKDAYS[last['date'].weekday()]})" + (f" {fetched:%H:%M} 기준 장중 잠정" if last["provisional"] else " 종가")))
        ups = sum(1 for d in week if d["rate"] > 0)
        downs = sum(1 for d in week if d["rate"] < 0)
        tiles.append(("상승한 날 / 하락한 날", f"{ups}일 / {downs}일",
                      f"거래일 {len(week)}일" + (" · 마지막 날 잠정 포함" if any_prov else "")))
        hi_d = max(week, key=lambda d: d["rate"])
        lo_d = min(week, key=lambda d: d["rate"])
        if hi_d["rate"] > 0:
            facts.append(f"가장 크게 오른 날은 {hi_d['date']:%m/%d}({WEEKDAYS[hi_d['date'].weekday()]}) {signed(hi_d['rate'])}%"
                         + (" (잠정)" if hi_d["provisional"] else "") + "입니다.")
        if lo_d["rate"] < 0:
            facts.append(f"가장 크게 내린 날은 {lo_d['date']:%m/%d}({WEEKDAYS[lo_d['date'].weekday()]}) {signed(lo_d['rate'])}%"
                         + (" (잠정)" if lo_d["provisional"] else "") + "입니다.")
        missing = [WEEKDAYS[i] for i in range(5) if slots[i] is None and monday + dt.timedelta(days=i) <= last["date"]]
        if missing:
            facts.append(f"{', '.join(missing)}요일은 데이터가 없습니다 (휴장일일 수 있습니다).")
    tiles_html = "".join(
        f'<div class="tile"><div class="tile-label">{a}</div><div class="tile-value">{b}</div><div class="tile-sub">{html.escape(c)}</div></div>'
        for a, b, c in tiles)

    banner = ""
    if any_prov:
        banner = (f'<div class="banner"><strong>잠정판</strong> · 입력 파일을 {fetched:%m/%d %H:%M}에 받아 '
                  f'{week[-1]["date"]:%m/%d} 값은 장 마감 전 값입니다. 15:30 이후 다시 받아 실행하면 확정판이 됩니다.</div>')

    if not week:
        body = f'<section class="card empty"><p>이 주({period})의 데이터가 입력 파일에 없습니다.</p></section>'
    else:
        rows = "".join(
            f"<tr{' class=\"prov\"' if d['provisional'] else ''}><td class='nowrap'>{d['date']:%Y-%m-%d} ({WEEKDAYS[d['date'].weekday()]})"
            f"{' <span class=\"badge\">잠정</span>' if d['provisional'] else ''}</td>"
            f"<td class='num'>{fmt(d['close'])}</td><td class='num'>{signed(d['change'])}</td>"
            f"<td class='num'>{signed(d['rate'])}%</td>"
            f"<td class='num'>{'-' if d['volume'] is None else fmt(d['volume'], 0)}</td>"
            f"<td class='num'>{'-' if d['value'] is None else fmt(d['value'] / 100, 0)}</td></tr>"
            for d in week)
        base_row = ""
        if base:
            base_row = (f"<tr class='base'><td class='nowrap'>{base[0]:%Y-%m-%d} (지난주 종가)</td><td class='num'>{fmt(base[1])}</td>"
                        f"<td colspan='4' class='muted'>기준값 · 출처: {html.escape(base[2])}</td></tr>")
        body = f"""
<section class="card"><h2>요약</h2><ul class="facts">{''.join(f'<li>{html.escape(s)}</li>' for s in facts)}</ul></section>
<div class="grid2">
  <section class="card"><h2>요일별 종가</h2>{line_chart(slots, base)}
    <p class="note">점선 가로줄: 지난주 종가 · 빈 점과 점선 구간: 장중 잠정치</p></section>
  <section class="card"><h2>요일별 등락률</h2>
    <div class="legend"><span><i class="sw up"></i>상승</span><span><i class="sw down"></i>하락</span>{'<span><i class="sw prov"></i>잠정</span>' if any_prov else ''}</div>
    {bar_chart(slots)}</section>
</div>
<section class="card"><h2>일별 시세</h2>
  <table><thead><tr><th>일자</th><th class="num">종가</th><th class="num">대비</th><th class="num">등락률</th>
  <th class="num">거래량(천 주)</th><th class="num">거래대금(억 원)</th></tr></thead>
  <tbody>{rows}{base_row}</tbody></table></section>"""

    page = f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>주간 코스피 리포트 {monday:%Y-%m-%d}{' (잠정)' if any_prov else ''}</title>
<style>
.viz-root {{
  color-scheme: light;
  --page: #f9f9f9; --surface: #ffffff;
  --text-primary: #191919; --text-secondary: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --border: rgba(11,11,11,0.10);
  --series-1: #257de0; --accent: #e2603f;
  --up: #ec4647; --down: #257de0;
}}
@media screen and (prefers-color-scheme: dark) {{  /* 인쇄는 항상 라이트 색 */
  .viz-root {{
    color-scheme: dark;
    --page: #0b0b0b; --surface: #191919;
    --text-primary: #efefef; --text-secondary: #9c9c9c;
    --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
    --series-1: #338ced; --up: #eb6263; --down: #338ced;
  }}
}}
* {{ box-sizing: border-box; }}
body {{ margin: 0; }}
.viz-root {{ background: var(--page); color: var(--text-primary); min-height: 100vh;
  font-family: system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; line-height: 1.5; }}
.wrap {{ max-width: 1040px; margin: 0 auto; padding: 32px 20px 48px; }}
.eyebrow {{ color: var(--accent); font-weight: 700; font-size: 14px; }}
h1 {{ margin: 4px 0; font-size: 28px; }}
.period {{ color: var(--text-secondary); margin: 0 0 16px; }}
h2 {{ font-size: 17px; margin: 0 0 12px; }}
.banner {{ border: 1px solid var(--accent); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; font-size: 14px; background: var(--surface); }}
.banner strong {{ color: var(--accent); }}
.tiles {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 12px; }}
.tile, .card {{ background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; }}
.tile-label {{ color: var(--text-secondary); font-size: 14px; }}
.tile-value {{ font-size: 32px; font-weight: 700; margin: 2px 0; }}
.tile-sub {{ color: var(--text-secondary); font-size: 12px; }}
.card {{ margin-bottom: 12px; }}
.grid2 {{ display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }}
.facts {{ margin: 0; padding-left: 20px; }}
.muted, .note {{ color: var(--text-secondary); font-size: 13px; }}
.note {{ margin: 6px 0 0; }}
.legend {{ display: flex; gap: 14px; font-size: 13px; color: var(--text-secondary); margin-bottom: 4px; }}
.sw {{ display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }}
.sw.up {{ background: var(--up); }} .sw.down {{ background: var(--down); }}
.sw.prov {{ background: transparent; border: 1.5px dashed var(--text-secondary); }}
.chart {{ width: 100%; height: auto; display: block; overflow: visible; }}
.chart .grid {{ stroke: var(--grid); stroke-width: 1; }}
.chart .axis {{ stroke: var(--axis); stroke-width: 1; }}
.chart .ref {{ stroke: var(--text-secondary); stroke-width: 1; stroke-dasharray: 4 3; }}
.chart .ref-label {{ fill: var(--text-secondary); font-size: 11px; }}
.chart .tick {{ fill: var(--text-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }}
.chart .value {{ fill: var(--text-primary); font-size: 12px; font-variant-numeric: tabular-nums; }}
.chart .line {{ stroke: var(--series-1); stroke-width: 2; stroke-linecap: round; }}
.chart .line.provisional {{ stroke-dasharray: 4 4; }}
.chart .dot {{ fill: var(--series-1); stroke: var(--surface); stroke-width: 2; }}
.chart .dot.provisional {{ fill: var(--surface); stroke: var(--series-1); stroke-width: 2; }}
.chart .bar.up {{ fill: var(--up); }} .chart .bar.down {{ fill: var(--down); }}
.chart .bar.provisional {{ fill-opacity: 0.35; stroke-width: 1.5; stroke-dasharray: 3 2; }}
.chart .bar.up.provisional {{ stroke: var(--up); }} .chart .bar.down.provisional {{ stroke: var(--down); }}
.chart .hit {{ fill: transparent; }}
.chart .crosshair {{ stroke: var(--axis); stroke-width: 1; stroke-dasharray: 3 3; visibility: hidden; }}
table {{ width: 100%; border-collapse: collapse; font-size: 14px; }}
th, td {{ text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--grid); }}
th {{ color: var(--text-secondary); font-weight: 600; }}
.num {{ text-align: right; font-variant-numeric: tabular-nums; }}
.nowrap {{ white-space: nowrap; font-variant-numeric: tabular-nums; }}
tr.prov td {{ color: var(--text-secondary); }}
tr.base td {{ color: var(--text-secondary); font-size: 13px; }}
.badge {{ font-size: 11px; border: 1px solid var(--accent); border-radius: 999px; padding: 0 6px; color: var(--text-primary); }}
footer {{ color: var(--text-secondary); font-size: 13px; margin-top: 20px; }}
#tip {{ position: fixed; pointer-events: none; background: var(--surface); color: var(--text-primary);
  border: 1px solid var(--border); border-radius: 6px; padding: 4px 8px; font-size: 13px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.15); display: none; }}
@media screen and (max-width: 720px) {{ .tiles, .grid2 {{ grid-template-columns: 1fr; }} }}
@page {{ size: A4 portrait; margin: 12mm; }}
@media print {{
  .viz-root {{ background: var(--surface); min-height: 0; }}
  .wrap {{ max-width: none; padding: 0; }}
  #tip {{ display: none !important; }}
  .chart .crosshair {{ visibility: hidden !important; }}
  .card, .tile, tr, svg {{ break-inside: avoid; }}
}}
</style>
</head>
<body>
<div class="viz-root"><div class="wrap">
<header>
  <div class="eyebrow">주간 지수 리포트{' · 잠정판' if any_prov else ''}</div>
  <h1>코스피 (KOSPI)</h1>
  <p class="period">{period}</p>
</header>
{banner}
<div class="tiles">{tiles_html}</div>
{body}
<footer>
  생성 시각: {now:%Y-%m-%d %H:%M} (한국 시간)<br>
  출처: 한국거래소 KRX 정보데이터시스템 (data.krx.co.kr) [개별지수 시세 추이] · 입력 파일 {html.escape(src_name)} ({fetched:%Y-%m-%d %H:%M} 받음, 화면 기준 20분 지연)<br>
  {('지난주 종가: ' + html.escape(base[2])) if base else ''}<br>
  이 리포트는 공개된 시세를 정리한 학습용 자료이며 투자 권유가 아닙니다.
</footer>
</div></div>
<div id="tip" role="tooltip"></div>
<script>
(function () {{
  var tip = document.getElementById('tip');
  document.querySelectorAll('.chart .hit').forEach(function (el) {{
    var cross = el.ownerSVGElement.querySelector('.crosshair');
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
</script>
</body>
</html>
"""
    return page, len(week)


def main() -> None:
    ap = argparse.ArgumentParser(description="KRX 코스피 일별 시세 CSV로 주간 리포트를 만듭니다.")
    ap.add_argument("--week", type=dt.date.fromisoformat, help="이 날짜가 속한 주 (YYYY-MM-DD)")
    ap.add_argument("--file", help="입력 CSV 경로 (생략하면 data_*.csv 중 가장 최근 파일)")
    args = ap.parse_args()

    path = os.path.abspath(args.file) if args.file else find_daily_csv()
    daily = load_daily(path)
    if not daily:
        sys.exit(f"{path} 에 데이터가 없습니다.")

    # 받은 시각이 마지막 날짜의 장 마감 전이면 그날 값은 잠정
    fetched = dt.datetime.fromtimestamp(os.path.getmtime(path), KST)
    last = daily[-1]
    if fetched < dt.datetime.combine(last["date"], MARKET_CLOSE, KST):
        last["provisional"] = True

    target = args.week or last["date"]
    monday = target - dt.timedelta(days=target.weekday())
    now = dt.datetime.now(KST)
    page, n = build(daily, path, monday, now)

    out = os.path.join(BASE_DIR, f"stock_report_{monday:%Y-%m-%d}.html")
    for p in (out, os.path.join(BASE_DIR, "stock_report.html")):
        with open(p, "w", encoding="utf-8") as f:
            f.write(page)
    state = "잠정판" if any(d["provisional"] for d in daily if monday <= d["date"]) else "확정판"
    print(f"입력: {os.path.basename(path)} ({fetched:%m/%d %H:%M} 받음)")
    print(f"{monday} 주 리포트 생성 ({state}, 거래일 {n}일) -> {os.path.basename(out)}, stock_report.html")


if __name__ == "__main__":
    main()
