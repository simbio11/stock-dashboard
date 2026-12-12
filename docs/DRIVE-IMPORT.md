# 드라이브 브리핑 → 앱 데이터

PC의 브리핑 스크립트는 매일 아침 구글 드라이브 브리핑 폴더에 구글 문서를 올립니다.

| 문서 이름 | 언제 (한국시간) | 앱 파일 |
|---|---|---|
| `주식 브리핑-YYYY-MM-DD` | 월~금 09:10쯤 | `data/briefing/YYYY-MM-DD.json` |
| `미장 주간 마감-YYYY-MM-DD` | 토 09:35쯤 | `data/weekly/YYYY-MM-DD.json` |

## 올리는 순서

1. 드라이브 문서를 **마크다운(`text/markdown`)으로 내보내기**. 원본 md와 같은 글이 나옵니다(12/1~12/11 문서로 확인). 일반 텍스트 내보내기는 표가 사라지니 쓰지 않습니다.
2. 받은 파일을 리포 밖(예: `/tmp/briefing/`)에 저장.
3. `python3 tools/publish.py /tmp/briefing/<파일>.md`
   - 제목 줄로 일간·주간을 가리고, 변환 → 스키마 검사 → `data/` 저장 → `data/index.json` 갱신.
   - 변환이나 검사에서 틀리면 아무 파일도 쓰지 않고 종료 코드 1. 이때는 올리지 않습니다.
4. `python3 tools/validate.py` 와 `python3 -m unittest discover -s tests/py` 통과 확인.
5. `git add data && git commit -m "브리핑 YYYY-MM-DD" && git push` (main). Pages에 1~2분 뒤 반영.

## 알아 둘 것

- 드라이브 내보내기는 `\+`, `\~`, `~~`(원래 `~`) 같은 이스케이프를 넣습니다. 변환기가 되돌립니다.
- 게이트가 바뀐 주는 `[!important]`, 그대로인 주는 `[!info]` 상자로 나옵니다. 둘 다 `regime.transition` 으로 들어갑니다.
- 문서 모양(섹션 제목·표 칸)이 크게 바뀌면 변환이 멈춥니다. 그날 문서는 올리지 말고 변환기를 고칩니다.
