# 모아온 — 작은 오늘을 모아, 더 나은 나로

Life와 Work 기록을 관리하는 모바일 중심 PWA. React 19 + Next.js 15 App Router + TypeScript.

## 개발 브랜치 운영

- `develop`: 개발과 테스트를 진행하는 브랜치입니다. 변경 사항은 이 브랜치에서 검증합니다.
- `main`: 운영 반영용 브랜치입니다. `develop`에서 검증한 변경 사항을 PR로 병합해 반영합니다.
- 기능 작업은 필요에 따라 `develop`에서 별도 브랜치를 만들고, 검증 후 `develop`으로 병합합니다.

## 실행 및 최신 소스 반영

```bash
git switch main
git pull --ff-only origin main
npm ci
npm run dev
```

Node.js 22 이상을 권장합니다. 브라우저에서 http://localhost:3000 에 접속합니다. `predev`와 `prebuild`는 설치된 FFmpeg 패키지에서 브라우저 도구 파일을 준비합니다. 영상은 이 브라우저에서 처리하며 서버에 업로드하지 않습니다.

정적 배포: `npm run build:sites` 후 `out/`를 제공합니다. Node 서버: `npm run build` 후 `npm start`. Docker: `docker compose up -d --build` (기본 127.0.0.1:3000). 모두 UI의 영상 처리는 브라우저가 기본입니다. 기존 `/api/export`는 Node 빌드에만 보존합니다.

현재 Sites 데모는 [같은 공개 주소](https://moaon-routine-demo.wkdaudfo4.chatgpt.site)를 유지합니다. GitHub main 업데이트와 Sites 배포는 별도 단계이며 자동 동기화가 아닙니다. [소스 동기화·검증·배포 절차](docs/sites-maintenance.md)를 따릅니다.

## 기능

- **통합 홈**에서 이번 주 나를 위해 쓴 시간(Life)과 일에 쓴 시간(Work)을 나란히 봅니다. 유리는 실제 기록을 바탕으로 한 주를 짚어 주고, 요일을 누르면 그날의 두 시간을 비교할 수 있습니다. 각 카드를 누르면 해당 상세 화면이 열리고, 상세 화면 왼쪽 위의 **뒤로** 또는 유리 메뉴 하단의 **이전 메뉴로**를 누르면 직전 화면으로 돌아옵니다. 직접 연 상세 링크는 상위 목록으로 이어집니다. **더보기 → 홈**으로 홈을 바로 열 수도 있습니다.
- **유리와 대화**하려면 홈에서 하단 유리를 누릅니다. Life와 Work에서는 유리 메뉴에서 **유리와 대화**를 고릅니다. 이번 주 나를 위해 쓴 시간이나 일한 시간을 물어보고 ‘그럼 오늘은?’처럼 이어서 질문할 수 있습니다. 유리의 말풍선에도 주간 기록과 균형에 맞는 제안이 뜹니다. 질문 해석과 집계는 브라우저에서 처리하고 답변은 A2UI 카드로 표시합니다.
- Life의 하단 유리 메뉴에서 **더보기 → 루틴 브리핑**을 열면 루틴을 시작하거나 선택한 날짜의 기록을 추가할 수 있습니다. 모먼트의 **예상 컷 구성 보기**는 첨부한 소스 또는 현재 편집 구간으로 컷 순서와 길이를 보여줍니다.
- 홈을 처음 열면 유리가 Life와 Work 사용법을 소개합니다. 마지막 단계에서 **시작하기**를 누르면 홈이 열립니다. 가이드를 마치거나 건너뛴 상태는 이 브라우저에 저장되며, 홈의 **사용 가이드**에서 다시 볼 수 있습니다. 집중 타이머가 진행 중이거나 일시정지된 경우 자동 안내는 다음으로 미룹니다.
- 홈의 **요일별 기록**에서 하루 시간의 60%를 넘긴 쪽이 Life면 천사, Work면 악마가 됩니다. 양쪽이 각각 40~60%이면 초록 유리가 됩니다. 물높이는 Life의 주간 누적 목표 달성률 또는 Work의 하루 8시간 환산율을 따릅니다. 초록 유리의 물높이는 두 달성률을 각각 100%까지 반영해 평균을 냅니다.
- **오늘** 화면에서 루틴을 관리하고 주간 목표와 집중 시간을 확인합니다. 루틴이 네 개 이상이면 카드 세 장씩 넘겨볼 수 있습니다. 기록 저장 후 배너의 **이 루틴에 영상 담기**를 누르면 해당 기록에 영상을 첨부합니다. 첨부한 뒤 같은 표지를 누르면 그 기록의 컷을 미리 보고 모먼트 편집기로 이동할 수 있습니다. 편집 중인 영상은 현재 탭을 열어 둔 동안 유지됩니다.
- Life의 **하단 유리**에서 루틴을 고르고 오늘 화면과 나의 기록을 오갈 수 있습니다. 모먼트는 **더보기**에서 엽니다. 어느 화면에서든 하단 유리의 모습은 이번 주 전체 Life·Work 기록을 따르고, 물결은 이번 주 루틴 달성률에 따라 차오릅니다. 홈·Life·Work에서 주기적으로 나타나는 작은 안내 말풍선을 눌러도 메뉴가 열립니다.
- **타이머**: 시작·일시정지·재개·저장. 실제 경과 시간을 사용해 새로고침과 백그라운드 전환 후에도 이어집니다. 한 번에 한 루틴 측정. 날짜를 넘긴 타이머는 전체 시간을 기록할 날짜를 선택합니다. 이전 버전에서 이미 일시정지된 타이머에는 시작 날짜가 없어 저장일에 기록될 수 있습니다.
- **직접 기록**: 루틴, 날짜, 분 단위 시간을 선택해 기록.
- **데이터 관리**: 루틴·기록·타이머를 JSON 파일로 백업하고, 유효한 모아온 백업을 확인 후 복원. 복원은 현재 기기의 데이터를 교체하며 영상은 포함하지 않습니다. 진행 중인 타이머는 백업 시점에서 일시정지된 상태로 복원합니다.
- **나의 기록** 화면은 하나의 고정 배너 아래에서 달력과 선택한 주의 기록을 세로로 넘겨 봅니다. 주간 보기에서는 각 주의 달성률을, 월간 보기에서는 기록한 날까지의 주간 누적 달성률을 유령의 물결로 표시합니다.
- **모먼트**는 루틴별로 여러 영상을 첨부할 수 있습니다(전체 최대 12개, 합계 250MB). 자동 편집은 영상이 있는 루틴을 목록 순서대로 배치하고, 각 영상 중앙에서 최대 6초를 골라 완성 영상 60초 안에서 시간을 나눕니다. 편집 화면에서 파트별 시간과 전체 구성을 확인하고 컷 순서와 구간을 바꿀 수 있습니다. 각 파트에 루틴 이름을 잠깐 표시합니다. 완성 영상의 길이는 선택한 컷 길이의 합계입니다.
- **모먼트 표지**: 블루·나이트·포레스트 테마를 지원합니다. 첫 컷 위에 최대 3초 동안 나타나는 앞표지는 선택한 주의 실천 시간과 물결 밑줄, 마지막 컷 위에 최대 2초 동안 나타나는 뒷표지는 같은 시간과 날짜를 담은 종이 티켓입니다. 유리의 물높이는 주간 달성률을 반영합니다. 미리보기와 MP4는 같은 표지를 사용합니다.
- **내보내기**: 세로 720×1280 또는 1080×1920 선택 / 30fps / H.264 + AAC MP4. 더 높은 화질의 압축과 192kbps 오디오를 사용합니다. 1080p는 변환 시간과 메모리 사용이 더 큽니다. 가로 영상은 비율을 유지해 여백을 넣고, 원본 소리를 보존합니다. 무음 컷은 무음 트랙을 추가합니다. 원본 촬영 프레임에 따라 수십 ms 정도 길이 오차가 있을 수 있습니다.

## Work에서 AI 작업 기록하기

Work 첫 화면의 일한 시간은 연결한 AI 작업에서 측정한 시간입니다. 여러 요청이 동시에 진행된 구간은 한 번만 세며, 요청별 사용 시간의 합계도 따로 제공합니다. 연결 전에는 하단 유리 메뉴의 **에이전트 연결**로 시작합니다. 연결 후 **에이전트 선택**을 누르면 전체 에이전트 또는 등록·수신 이력이 있는 AI 하나를 선택할 수 있습니다. 같은 메뉴에서 **작업리스트**를 열면 선택한 에이전트와 기간에 활동한 채팅이 최신순으로 표시됩니다. 채팅에 기록된 요청 모델을 모아 보여주며, 상세에서 요청별 제목·모델·상태·소요 시간과 보고된 토큰을 확인할 수 있습니다. 채팅과 주간 토큰 합계에는 종료된 요청에서 보고된 값이 반영됩니다. 모델명을 제공하지 않는 요청에는 ‘모델 미확인’이 표시됩니다. 대화 제목이 제공되면 그 이름을 쓰고, 없으면 처음 기록한 요청을 사용합니다. 채팅 정보를 복원할 수 없는 예전 기록은 에이전트별 미분류 요청으로 열람할 수 있습니다.

홈에서 유령을 누르면 **Life**와 **Work** 중 하나를 고를 수 있습니다. 모먼트와 에이전트 연결에서는 유령이 오른쪽으로 날아가며, 상단 뒤로가기로 돌아옵니다. Work 우측 상단 **에이전트 연결**에서 AI를 사용하는 컴퓨터에 Node.js 20 이상으로 로컬 연결기를 실행하고, 표시된 연결 키로 브라우저를 페어링합니다. 화면에 현재 모아온 주소를 넣은 실행 명령과 도구별 설치 파일이 있습니다. 연결기는 해당 컴퓨터의 루프백 주소에서 동작합니다. 로그인 후 연결하면 기존·새 작업을 계정에 저장하며 다른 기기에서도 같은 계정으로 열람할 수 있습니다.

- **Claude Code · Gemini CLI · Codex**는 로컬 도구의 훅을 사용합니다. 훅을 지원하는 버전에서 설치 후 새 세션을 열고 해당 도구의 훅 승인을 완료합니다. 사용자가 보낸 요청의 첫 줄(최대 100자), 시작·종료 이벤트, 상태를 저장합니다. 최신 Codex에서 모델 요청 훅을 사용할 때는 설치 명령에 `--tokens`를 붙여 제공된 토큰 수도 기록할 수 있습니다.
- **ChatGPT 데스크톱 (macOS)**에서는 Work·Codex 대화 하나를 연결합니다. 에이전트 설정에서 Mac 연결 파일을 받아 `node moaon-desktop.mjs --thread <대화 ID> --titles --models --tokens`를 실행합니다. `--titles`는 요청 일부를 작업 제목으로 저장하고, `--models`는 해당 대화의 로컬 기록에서 요청 ID와 일치하는 모델명을 가져옵니다. `--tokens`는 이 대화 및 요청 ID가 일치하는 로컬 사용량 기록에서 요청별 누적 토큰을 가져옵니다. 세 옵션은 개별로 선택할 수 있습니다. 첫 연결일의 현지 자정부터 기록된 기존 요청과 새 요청에 적용됩니다. 종료된 요청에서 앱이 보고한 합계를 사용하고, 사용량 기록이 없는 요청은 미확인으로 표시합니다. 연결 파일로 페어링할 때는 로컬 연결기 실행 명령에 `--pair-file moaon-pair.json`을 붙여 새 파일을 만든 후 Work에서 선택할 수 있습니다. 파일에는 로컬 키가 들어 있으므로 개인 기기에만 둡니다.
- **ChatGPT 웹**은 화면에서 제공하는 Chrome 확장을 설치한 뒤 팝업에서 연결 키를 입력하고 기록을 켭니다. 작업 이름을 지정할 수 있고, 웹에서 전송과 생성 종료를 관찰한 시간을 기록합니다. 기존 대화나 모바일 앱 사용 이력, ChatGPT 토큰 사용량은 가져오지 않습니다.
- **작업 시간**은 관측된 시작부터 종료까지의 경과 시간입니다. 작업별 누적 시간과 병렬 구간이 겹치는 시간을 한 번만 센 값을 표시합니다. 도구가 보고하지 않은 토큰 및 종료 시각을 잃어버린 구간은 미확인으로 표시합니다. 일별·최근 7일 시간 합산은 기기의 현지 날짜 경계를 따릅니다.
- 원본 이벤트는 사용자 홈의 `.moaon/work/events/`에 저장합니다. CLI 훅은 연결기가 꺼져 있어도 기록하고, 확장은 연결기가 다시 실행되면 대기 중인 기록을 전송합니다. 브라우저에서 연결을 해제하면 이 브라우저의 키와 열람용 사본이 지워집니다. 수집 자체를 멈추려면 각 도구의 설치 안내에서 훅을 해제하거나 확장 기록을 끕니다.

## Dot의 SQLite와 계정 연결

홈의 **이메일 가입**에서 이메일과 비밀번호를 등록하면 바로 로그인됩니다. 기존 사용자는 옆의 **로그인**에서 같은 이메일로 다시 접속할 수 있습니다. 로그인 상태는 최대 30일 유지되고 **내 계정 → 로그아웃**으로 이 세션을 종료할 수 있습니다. 로그인 중 Life·Work 기록은 계정별 SQLite에 저장됩니다. 개발 환경은 로컬 DB를 사용하고, 운영에서는 Dot의 계정 API로 연결할 수 있습니다. [Dot 설치와 저장 범위](docs/dot-sqlite.md) · [API와 이관 계획](docs/database-api-plan.md)

## 저장과 한계

게스트의 루틴·기록·타이머는 `localStorage`의 `morrow-v1` 키에 저장되며 브라우저 데이터 삭제 시 함께 삭제됩니다. 로그인 시 해당 계정의 기록을 불러옵니다. 게스트의 Life 기록을 옮기려면 게스트에서 백업한 뒤 원하는 계정에서 복원합니다. 기존 목표 시간 숫자는 그대로 주간 목표로 적용합니다. 과거에 기록된 주의 목표는 목표를 바꾸기 직전 값으로 보존됩니다. 업데이트 전의 목표 변경 이력은 알 수 없어 당시 목표를 복원하지 못합니다. 저장 데이터가 손상되거나 다른 탭에서 변경되면 자동 저장을 중단하고 안내합니다. 기본으로 제안하는 루틴 3개가 있으며 기록은 처음에 비어 있습니다.

영상은 선택·편집·내보내기 모두 브라우저 메모리에서 처리합니다. FFmpeg WebAssembly 도구만 같은 사이트에서 내려받으며 영상은 업로드하지 않습니다. 작업 완료·실패 시 FFmpeg Worker를 종료하고 임시 변환 메모리와 도구 Blob URL을 해제합니다. 편집 컷은 다시 내보내기할 수 있도록 현재 화면에 유지됩니다. 다운로드한 MP4는 사용자의 다운로드 폴더에 남습니다.

MP4/MOV 권장. 원본을 재생할 수 있는 코덱은 브라우저에 따라 다릅니다. 특히 긴 영상이나 큰 파일은 휴대폰의 메모리·발열·브라우저 제한에 영향을 받습니다. 변환 중에는 단계별 상태를 확인하거나 취소할 수 있습니다. 취소 후 편집한 컷은 화면에 유지됩니다. 변환 중 화면을 열어두세요. 홈 화면 추가용 manifest와 아이콘을 제공합니다. 배포된 앱을 온라인에서 한 번 열어 서비스 워커 설치가 완료되면 Life 화면과 로컬 기록을 오프라인에서도 사용할 수 있습니다. 브라우저 저장 공간 정책이나 캐시 삭제에 영향을 받으며, 영상 변환 도구와 외부 폰트 등은 오프라인 사용을 보장하지 않습니다. 백업 파일을 별도로 보관하세요.

기존 Node 영상 API는 자체 서버 이행을 위한 별도 경로로 보존합니다. UI에서는 사용하지 않습니다. 인터넷에 API를 공개하기 전에 인증, 요청·용량 제한, 작업 큐와 강제 종료 후 정리가 필요합니다.

폰트는 시스템 폰트와 Noto Sans KR를 사용합니다. Google Fonts 연결이 안 되어도 시스템 폰트로 동작합니다.

## 검증

```bash
npm run typecheck
npm run check:browser
npm run check:work
npm run check:db
npm run check:account
node scripts/check-home-reflection.mjs
npm run build:sites
npm run check:sites
npm run build
npm audit
# dev/start 서버 실행 후:
node scripts/check-export.mjs
```

실제 FFmpeg 테스트는 소리 있는 세로 영상 + 무음 가로 영상을 생성해 연결합니다. 출력 코덱·크기·길이, 60초 초과 거부, 잘못된 영상 처리와 임시 파일 정리를 확인합니다.

## 구성

- `app/page.tsx`: 루틴·타이머·히스토리·영상 편집 React UI
- `app/globals.css`: 데스크톱/모바일 반응형 디자인
- `lib/browser-export.ts`: 현재 UI의 브라우저 영상 변환
- `app/api/export/route.ts`: 보존한 Node 전용 영상 변환 API
- `scripts/build-sites.mjs`: 원본 API를 보존하는 정적 빌드

## 브랜드 콘셉트

앱 이름은 **모아온(MOAON)**. 꾸준히 모아온 시간과 순간을 뜻하며, 루틴과 모먼트를 함께 표현합니다. 마스코트 이름은 **유리**(유령오리의 준말)입니다. 앱 이름 모아온과 구분합니다. 브랜드 문구는 “작은 오늘을 모아, 더 나은 나로.”입니다.

**작은 한 걸음도, 신나는 전진.** 유리는 목표를 향해 달리는 친구이자 응원단입니다. 하얀 유령 몸, 노란 오리 부리, 코랄 볼, 하늘색 운동 헤어밴드가 특징입니다. 말투는 다정하고 발랄하게: “목표 향해, 꽥진!”, “오늘도 한 걸음, 잘했꽥!”.

- 버터 옐로 `#FFD65A`: 목표·행동 버튼·달성의 기쁨
- 스카이 블루 `#88C7F4`: 집중·성장·진행률
- 피치 코랄 `#FF8E83`: 모먼트·포인트 장식
- 크림 `#FFFDF5`: 편안한 배경
- 딥 네이비 `#263C56`: 글자와 캐릭터 표정
- 둥근 Jua 제목, Noto Sans KR 본문, 둥근 카드와 스티커 형태. 캐릭터는 가볍게 떠오르며 움직이고 모션 줄이기 설정을 존중합니다.
- 홈·캘린더·영상 편집·내보내기·모달·모바일 탐색에 동일한 시스템 적용. 기존 기록과 저장 키는 유지합니다.

### 캐릭터 원본과 제작

`public/duck-ghost.png` — 내장 imagegen으로 생성한 투명 PNG. `lib/duck-asset.mjs`는 동일 캐릭터를 영상 카드에 삽입하기 위한 최적화본입니다. `lib/duck-mark.mjs`는 작은 아이콘용 벡터 심벌입니다.

사용한 최종 프롬프트:

> Use case: stylized-concept. Asset type: transparent hero mascot PNG for a cheerful Korean weekly-goal app named 오리유령. Create ONE adorable energetic duck ghost mascot, full body, isolated on genuinely transparent background. A soft white marshmallow ghost with a fluttering scalloped ghost tail instead of legs, a distinctive big sunny yellow-orange duck bill, two tiny dark navy oval eyes, rosy coral cheeks, small flipper arms. Wearing a small sky-blue athletic headband with two fluttering ribbons. Flying/running eagerly toward the right in a dynamic happy determined pose with one flipper raised. Three small yellow and sky-blue star/speed accents around it. Premium friendly soft 3D clay toy illustration, matte smooth texture, rounded chubby proportions, gentle shaded white body still clearly readable, crisp silhouette. Front three-quarter view. Subject fills 80% of square frame with ample clearance, no cropping. Color palette butter yellow #FFD65A, sky blue #88C7F4, coral #FF8E83, white, dark navy #263C56. Bright upbeat and encouraging, not scary. No ground, no background, no text, no lettering, no watermark. Keep duck ghost unmistakable (ghost bottom, orange duck bill), not an ordinary duck.


## 최신 디자인 업데이트 — Editorial Vermilion

사용자 제공 천 유령 레퍼런스를 기반으로 유리를 재해석했습니다. 앱 이름은 모아온, 마스코트는 유리로 유지합니다. 크림 `#F7F4EF`와 차콜 `#352E2C`에 와인 `#6F2926`, 버밀리온 `#BB493B`을 사용합니다. 둥근 장난감/스티커 스타일을 덜고 얇은 테두리·절제된 타이포·여백 중심으로 변경했습니다.

최신 원본: `public/yuri-editorial.png`. 내장 imagegen 사용. 작은 UI 심벌: `public/yuri-icon.svg`. 영상 디자인은 `lib/yuri-asset.mjs`의 동일 캐릭터를 사용합니다. 이전 캐릭터 파일은 보관하며 현재 UI는 새 캐릭터를 표시합니다.

최종 생성 프롬프트: Use the attached image as STYLE AND SILHOUETTE REFERENCE, not a collage to reproduce. Create ONE refined 2D mascot for MOAON, named Yuri, a ghost duck. A floating soft ivory bedsheet ghost with a high rounded dome, two small solid charcoal oval eyes, draped cloth folds and a flowing scalloped hem, like the top-right and bottom-right ghosts in the reference. Add only a very small muted warm terracotta duck bill below its eyes as a subtle nod to the existing duck identity. One cloth wing gently extends outward, slight tilt in a calm forward-gliding pose. Thin confident charcoal contour lines and just 3 elegant tapered fold strokes, editorial vintage ink illustration with clean flat cream fill. Add one tiny deep vermilion cloth tab at its side as subtle brand accent. Premium sophisticated understated character, friendly but not babyish. No 3D, no headband, no blush, no sparkles, no large smile, no stickers, no text. One full-body centered character at 75% of the image area with generous transparent margins. Genuinely transparent background, no paper texture or ground, no other objects. Palette ivory #F7F1E7, charcoal #342C2B, vermilion #BF3E32. Preserve the classic sheet-ghost visual language of the supplied reference.

### Yuri / Motion Diary 업데이트
캐릭터는 천의 주름을 없앤 독립적인 라인 드로잉으로 변경했습니다. 비대칭 꼬리, 작은 부리, 앞으로 떠가는 실루엣을 사용하며 `lib/duck-mark.mjs`와 `public/yuri-line.svg`에서 관리합니다.
모먼트는 선택한 소스 구간을 순서대로 한 번씩 재생합니다. 앞·뒷표지는 같은 재생 시간 위에 합성하며, 짧은 단일 컷에서는 두 표지를 3:2 비율로 줄입니다. 원본 소리는 음소거 설정을 따릅니다. 웹 미리보기와 MP4는 같은 표지 타이밍을 사용합니다.
