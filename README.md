# 모두의 전학공

수업나눔 신청부터 출석, 참관록, 성과 정리까지 한곳에서 하는 전문적학습공동체 웹앱입니다.

- 바로 보기: https://semyo0513.github.io/modu-jeonhakgong/
- 교사 화면: https://semyo0513.github.io/modu-jeonhakgong/?demo=teacher
- 관리자 화면: https://semyo0513.github.io/modu-jeonhakgong/?demo=admin
- 성과 리포트: https://semyo0513.github.io/modu-jeonhakgong/?demo=admin#report

시연 화면은 로그인 없이 열리고, 바꾼 내용은 보는 사람의 브라우저에만 남습니다.

## 시연 데이터

| 구분 | 내용 |
|---|---|
| 구버전 웹앱의 기록 | 3~7월 일정, 신청과 출석, 분과, 참관록, 아이디어, 댓글, 배점, 등급 |
| 운영 성과 자료·계획서의 값 | 날짜별 전체 인원과 외부 참관, 9월 이후 활동, 설문, 성과 지표, 2027년 수업 |
| 바꾼 값 | 교사 이름은 가명, 한 명뿐인 교과는 ‘기타 교과’. 링크와 첨부는 뺐다 |

기록에 없는 값(출석 표시, 9월 수업자 등)은 비워 두었습니다.

## 구성

| 위치 | 하는 일 |
|---|---|
| `index.html` `css/` `js/` | 화면 (깃허브 Pages) |
| `js/logic.js` | 화면과 서버가 함께 쓰는 규칙의 원본 |
| `gas/Code.gs` | 서버 (Apps Script). 구글 시트에 읽고 쓴다 |
| `gas/Migrate.gs` | 구버전 계정과 실명 기록을 학교 계정으로 한 번 옮기는 시트 메뉴 |
| `tools/make-seed.mjs` | 구버전 기록을 새 구조로 옮기기와 합계 검산 (원본은 저장소에 없음) |
| `tools/build.mjs` | `gas/Logic.gs` `gas/Seed.gs` `js/seed.js` 생성 |
| `tests/` | 서버 시험. `gas.test.cjs`는 모의 환경, `live.test.mjs`는 배포 주소 |

설치와 수정 방법은 [배포방법.md](배포방법.md)에 있습니다.

ⓒ 2026. 창순기획 Co. All rights reserved.
