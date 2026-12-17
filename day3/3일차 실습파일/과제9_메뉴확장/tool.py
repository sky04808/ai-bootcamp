"""업무 자동화 도구 - 3일차에 만든 스크립트를 번호 메뉴 하나로 실행

    python tool.py

- 각 기능은 그 스크립트가 있는 폴더에서 실행함 (스크립트 속 상대 경로가 그대로 맞음)
- 실행 전에 필요한 파일이 있는지 먼저 확인
- 미리보기가 있는 기능: 미리보기 -> "실행할까요?" 확인 -> 실행
- 0번: 종료
"""

import os
import subprocess
import sys
from pathlib import Path

DAY3 = Path(__file__).resolve().parent.parent          # 3일차 실습파일
ROOT = DAY3.parent                                     # day3 (organize.py 가 있는 곳)


def feature(name, script, info, needs, preview=None, run=(), confirm=True):
    """name: 메뉴 이름, script: 실행할 파일, info: 한 줄 안내,
    needs: 필요한 파일·폴더, preview: 미리보기 인자 (None이면 미리보기 없음), run: 실제 실행 인자."""
    return {"name": name, "script": script, "info": info, "needs": needs,
            "preview": preview, "run": list(run), "confirm": confirm}


MENU = {
    "1": feature("신청서 취합", DAY3 / "연습2_신청서취합" / "merge.py",
                 "신청서 엑셀 20개를 합쳐 참가자명단.xlsx 를 만듭니다 (필요: 연습2_신청서취합/신청서/*.xlsx)",
                 [DAY3 / "연습2_신청서취합" / "신청서"], preview=["--dry-run"]),
    "2": feature("수료증 일괄 생성", DAY3 / "연습3_문서생성" / "make_docs.py",
                 "명단으로 사람마다 수료증 .docx 를 만듭니다 (필요: templates/수료증_템플릿.docx, 연습2 참가자명단.xlsx)",
                 [DAY3 / "연습3_문서생성" / "templates" / "수료증_템플릿.docx",
                  DAY3 / "연습2_신청서취합" / "참가자명단.xlsx"], preview=["--dry-run"]),
    "3": feature("참가 확인서 일괄 생성", DAY3 / "연습3_문서생성" / "make_docs.py",
                 "같은 명단으로 참가 확인서 .docx 를 만듭니다 (필요: templates/참가확인서_템플릿.docx, 연습2 참가자명단.xlsx)",
                 [DAY3 / "연습3_문서생성" / "templates" / "참가확인서_템플릿.docx",
                  DAY3 / "연습2_신청서취합" / "참가자명단.xlsx"],
                 preview=["--template", "참가확인서_템플릿.docx", "--dry-run"],
                 run=["--template", "참가확인서_템플릿.docx"]),
    "4": feature("수료번호 수료증과 발급대장", DAY3 / "과제5_수료증번호" / "make_certs.py",
                 "DCU-AI-2026-001 번호를 붙여 수료증과 발급대장.xlsx 를 만듭니다 (필요: 공통/참가자명단.xlsx, 수료증_번호_템플릿.docx)",
                 [DAY3 / "공통" / "참가자명단.xlsx", DAY3 / "과제5_수료증번호" / "수료증_번호_템플릿.docx"],
                 preview=["--dry-run"]),
    "5": feature("수료증 PDF 합치기", DAY3 / "연습4_PDF처리" / "pdf_tools.py",
                 "수료증 PDF를 이름순으로 합쳐 수료증_전체.pdf 를 만듭니다 (필요: 연습3_문서생성/output/수료증_pdf/*.pdf)",
                 [DAY3 / "연습3_문서생성" / "output" / "수료증_pdf"],
                 preview=["merge", "--dry-run"], run=["merge"]),
    "6": feature("학과안내 장별 나누기", DAY3 / "연습4_PDF처리" / "pdf_tools.py",
                 "학과안내.pdf 를 목차 기준으로 장마다 따로 저장합니다 (필요: 연습4_PDF처리/학과안내.pdf)",
                 [DAY3 / "연습4_PDF처리" / "학과안내.pdf"],
                 preview=["split", "--dry-run"], run=["split"]),
    "7": feature("장학금 표를 엑셀로", DAY3 / "연습4_PDF처리" / "pdf_table.py",
                 "장학금_공고.pdf 의 신청 자격 표를 장학금_신청자격.xlsx 로 옮깁니다 (필요: 연습4_PDF처리/장학금_공고.pdf)",
                 [DAY3 / "연습4_PDF처리" / "장학금_공고.pdf"], preview=["--dry-run"]),
    "8": feature("보고서 요약", DAY3 / "연습4_PDF처리" / "summarize.py",
                 "보고서 PDF마다 3줄 요약·핵심 숫자(쪽)·공통점과 차이를 output/요약.md 로 만듭니다 (필요: 연습4_PDF처리/보고서/*.pdf)",
                 [DAY3 / "연습4_PDF처리" / "보고서"], preview=["--dry-run"]),
    "9": feature("다운로드 폴더 정리", ROOT / "organize.py",
                 "sample_downloads 파일을 확장자별 폴더로 옮깁니다. 설치 파일은 제외 (필요: day3/sample_downloads)",
                 [ROOT / "sample_downloads"], preview=[], run=["--apply"]),
    "10": feature("출석부 대조", DAY3 / "과제6_출석대조" / "attendance.py",
                  "신청명단과 현장 출석부를 연락처(숫자만)로 대조해 출석대조결과.xlsx 를 만듭니다 (필요: 과제6_출석대조/신청명단.xlsx, 출석부_현장.xlsx)",
                  [DAY3 / "과제6_출석대조" / "신청명단.xlsx", DAY3 / "과제6_출석대조" / "출석부_현장.xlsx"],
                  preview=["--dry-run"]),
    "11": feature("학과별 명단 나누기", ROOT / "split_by_dept.py",
                  "참가자명단.xlsx 를 학과마다 명단_학과.xlsx 로 나눕니다 (필요: 공통/참가자명단.xlsx, 결과: day3/output/학과별)",
                  [DAY3 / "공통" / "참가자명단.xlsx"], preview=[], run=["--run"]),
}


def run_script(item, args):
    """스크립트를 그 스크립트가 있는 폴더에서 실행. 성공하면 True."""
    script = item["script"]
    sys.stdout.flush()                       # 메뉴 글자가 먼저 보이도록
    result = subprocess.run([sys.executable, script.name, *args], cwd=script.parent,
                            env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"})
    return result.returncode == 0


def ask(question):
    try:
        return input(question).strip().lower() in ("y", "yes", "예", "ㅇ")
    except EOFError:
        return False


def do(key):
    item = MENU[key]
    print(f"\n[{key}] {item['name']}\n    {item['info']}")
    missing = [p for p in [item["script"], *item["needs"]] if not p.exists()]
    if missing:
        print("필요한 파일이 없어서 실행하지 않습니다:")
        for p in missing:
            print(f"  - {p}")
        return
    print(f"    실행 위치: {item['script'].parent}\n")

    if item["preview"] is not None:
        print("----- 미리보기 (아직 아무것도 바꾸지 않음) -----")
        if not run_script(item, item["preview"]):
            print("\n미리보기에서 오류가 나서 실행하지 않습니다.")
            return
        print("-----------------------------------------------")
        if not ask("\n이대로 실행할까요? (y/n) > "):
            print("취소했습니다. 아무것도 바뀌지 않았습니다.")
            return
    elif item["confirm"] and not ask("실행할까요? (y/n) > "):
        print("취소했습니다.")
        return

    print("\n----- 실행 -----")
    print("완료했습니다." if run_script(item, item["run"]) else "실행 중 오류가 났습니다. 위 메시지를 확인하세요.")


def main():
    while True:
        print("\n========== 업무 자동화 도구 ==========")
        for key, item in MENU.items():
            print(f"{key}. {item['name']}")
            print(f"     - {item['info']}")
        print("0. 종료")
        try:
            choice = input("번호를 고르세요 > ").strip()
        except EOFError:
            break
        if choice == "":
            print("번호를 입력하세요. (0 은 종료)")
            continue
        if choice == "0":
            print("종료합니다.")
            break
        if choice in MENU:
            do(choice)
        else:
            print(f"없는 번호입니다: {choice}  (0~{max(map(int, MENU))} 중에서 고르세요)")


if __name__ == "__main__":
    main()
