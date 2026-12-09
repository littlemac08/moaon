# Dot에서 모아온 SQLite 사용하기

모아온의 SQLite 파일과 계정 API 프로세스를 **Dot 자체의 클라우드 컴퓨터**에 둔다. 브라우저는 웹과 같은 출처의 `/api/account/`를 사용한다. 로그아웃 상태에서는 기기 기록을, 로그인하면 그 계정의 서버 기록을 표시한다.

OpenAI는 Dot이 사용 사이에 컴퓨터의 상태를 유지할 수 있다고 안내한다. 고정 외부 HTTPS 주소, 임의의 백그라운드 서버 수명, 사용자 파일의 보존 기한은 이 안내에서 보장하지 않는다. 아래 경로는 모아온의 기본 운영 위치로 선택한 경로다. [Dot 클라우드 컴퓨터 공식 안내](https://learn.chatgpt.com/docs/dots/computers-and-apps)

## Dot에서 초기화

저장소 또는 전달받은 ZIP을 Dot에서 열고 `scripts/`와 `server/`가 있는 디렉터리로 이동한다. Node.js 22.13 이상이면 앱 설치, Docker, npm 패키지 설치 없이 실행할 수 있다. DB 경로는 재접속할 때도 같은 절대 경로를 지정한다.

```sh
node --version
export MOAON_DB_PATH="${XDG_DATA_HOME:-$HOME/.local/share}/moaon/moaon.sqlite"
node scripts/moaon-db.mjs init
node scripts/moaon-db.mjs status
node scripts/check-database.mjs
node scripts/check-account-auth.mjs
node scripts/check-account-records.mjs
```

초기화가 끝나면 `ready: true`, `schemaVersion: 3`, `journalMode: "wal"`을 확인한다. 이전 버전 DB를 운영 중이라면 먼저 백업한다. `init`은 기존 기록을 보존하고 미적용 버전만 적용한다. `status`는 DB를 새로 만들지 않는다. 세 가지 검증 스크립트는 별도 임시 파일과 테스트 계정을 사용한다. Dot 작업을 다시 열어 같은 경로에서 `status`를 실행하면 파일 보존 여부를 확인할 수 있다.

## 로그인 서비스 실행

Dot에서 위와 같은 `MOAON_DB_PATH`를 사용한다. `MOAON_APP_ORIGIN`에는 **사용자가 모아온 웹을 여는 실제 출처**를 지정한다. 아래 주소는 설정 형식을 보여 주는 예시다.

```sh
export MOAON_APP_ORIGIN=https://moaon.example.com
node scripts/moaon-account-server.mjs
```

프로세스는 기본 `127.0.0.1:43125`에서 요청을 받는다. 같은 컴퓨터에서 `curl -i http://127.0.0.1:43125/api/account/session`에 `{"user":null}`이 돌아오면 로그인 전 연결이 정상이다. 신뢰하는 HTTPS 게이트웨이가 개인 DB 파일 대신 이 API에만 연결되도록 한다.

- **웹과 API를 같은 도메인에서 제공할 때** 웹 서버에서 `/api/account/*` 요청을 Dot의 계정 프로세스로 전달한다. 요청 경로와 `Origin`, `Cookie`, `X-Moaon-Account`, 응답의 `Set-Cookie`를 보존한다. 정적 PWA 주소에서도 이 경로가 실제로 전달되어야 한다.
- **별도의 Next 서버를 운영할 때** Next 런타임에 같은 `MOAON_APP_ORIGIN`과 접근 가능한 Dot HTTPS 서버의 출처인 `MOAON_ACCOUNT_UPSTREAM`을 설정한다. 브라우저는 Next와만 통신하고 Next가 계정 API로 전달한다. Dot의 루프백 주소는 다른 서버에서 접근할 수 없다.
- **개발 시** 저장소 루트에서 Node 22.13 이상으로 `npm run dev`를 실행하면 로컬호스트에서 `.moaon-data/development.sqlite`로 테스트할 수 있다. 같은 컴퓨터에서 웹과 DB를 직접 운영하는 경우 Next 서버에 `MOAON_APP_ORIGIN`과 `MOAON_DB_PATH`를 지정한다. 계정 기능을 구성하지 않은 정적 배포에서는 기기 기록을 계속 사용할 수 있다.

홈의 **이메일 가입**에서 이메일과 12~128자 비밀번호를 등록하면 바로 로그인된다. 기존 사용자는 **로그인**에서 같은 이메일과 비밀번호를 입력한다. 이메일은 로그인 이름으로 사용하며 메일함 소유 인증과 비밀번호 재설정은 지원하지 않는다. 비밀번호는 사용자별 소금값을 사용한 scrypt 해시로, 30일 세션 토큰은 해시로 저장한다. 브라우저에는 HttpOnly 쿠키를 사용하고 HTTPS에서는 Secure를 적용한다. **내 계정 → 로그아웃**은 해당 세션을 서버에서 폐기한다.

## Dot 안에서 연결 확인

SQLite는 파일을 열 때 연결된다. Dot 내부에서 HTTP 연결까지 점검하려면 위 환경 변수를 설정한 상태에서 다음 프로세스를 실행한다.

```sh
node scripts/moaon-db-probe.mjs
```

같은 Dot의 다른 터미널에서 `curl -i http://127.0.0.1:43124/healthz`를 실행한다. 준비되면 200, DB가 없거나 버전이 맞지 않으면 503이다. 이 경로는 준비 상태만 반환한다. 포트는 `MOAON_DB_PORT`로 지정할 수 있다. 점검이 끝나면 프로세스를 종료해도 DB 파일은 남는다.

## 저장할 데이터

| 구분 | 저장 범위 |
| --- | --- |
| 모아온 계정 | 내부 사용자 ID, 시간대, 생성 시각, 로그인 이메일, 비밀번호 해시와 세션 해시·만료 시각. 기록의 소유자는 서버 세션의 내부 사용자 ID로 결정한다. |
| AI 에이전트 연결 | 소유자, 연결 ID, 제공자와 연결 방식, 표시명, 제공자가 확인해 준 외부 계정 ID(선택), 제목·모델·토큰 수집 선택, 마지막 동기화·해제 시각. 현재 로컬 연결기에서 알 수 없는 계정 ID는 비워 둔다. |
| Life | 루틴·표시 순서·주간 목표, 지난 주별 목표 합계, 활동 날짜·초·당시 루틴명·기록 방식, 실행 또는 정지 중인 타이머. 삭제된 루틴의 기존 기록도 참조할 수 있다. |
| Work | 연결별 채팅 ID와 선택적 제목, 요청 ID, 시작·완료·실패·취소 이벤트와 시각. 실제로 받은 모델과 토큰 수, 시간 측정 여부를 담는다. 토큰 미확인과 실제 0개를 구분한다. |
| 기기에 두는 항목 | Mac 연결기 페어링 키, AI 앱 로그인 쿠키, 전체 프롬프트·답변, 모먼트 원본·결과 영상. 가이드 열람·현재 화면·환산 배율 같은 기기 설정도 기존 위치에 둔다. |

DB에 저장하는 연결 정보는 **어느 사용자가 무엇을 연결했는지**에 대한 기록이다. Dot에 DB를 만드는 것만으로 ChatGPT나 Gemini 계정이 인증되거나 기존 대화에 접근할 수 있는 것은 아니다. 에이전트 연결을 해제하면 해제 시각을 남기고 기존 활동과의 관계를 유지한다. 같은 제공자의 동일한 채팅·요청 ID가 다른 사용자에게 있어도 구분된다.

## 계정별 기록 확인

- **Life** — 동일 계정에서 루틴, 기록, 목표와 타이머를 다시 연다. 두 기기가 동시에 수정한 버전이 다르면 오래된 변경의 저장을 중단한다. 게스트 기록을 옮기려면 게스트의 데이터 관리에서 백업하고 원하는 계정에서 복원한다. 복원은 해당 계정의 Life 기록을 교체한다.
- **Work** — 로그인한 상태로 해당 컴퓨터의 에이전트를 직접 연결하면 연결기가 제공한 기존·새 활동을 계정에 저장한다. 다른 기기는 이 계정의 저장된 작업 목록을 열 수 있다. 로컬 연결 해제는 해당 기기의 수집을 멈추며 저장된 활동은 계정에 남는다.
- **게스트** — 기존 브라우저 기록과 페어링은 계정에 자동 편입하지 않는다. 로그아웃하면 화면과 대화 상태를 초기화하고 기존 기기 기록으로 돌아간다.

## 백업과 복구

SQLite가 동작 중일 때는 일관된 스냅샷을 만드는 백업 명령을 사용한다. 개인용 경로를 지정하고 운영용 백업은 Dot 외부의 승인된 비공개 저장소에도 보관한다.

```sh
backup_dir="$(dirname "$MOAON_DB_PATH")/backups"
backup_file="$backup_dir/moaon-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
node scripts/moaon-db.mjs backup "$backup_file"
```

복구 시 새 비공개 디렉터리에 백업 파일을 복사하고, `MOAON_DB_PATH`를 복사본으로 지정한 뒤 `init`과 `status`로 확인한다. 실제 운영 프로세스는 복구본 확인 후 정지하고 새 경로로 전환한다. DB 안에는 개인 기록이 있으므로 백업도 동일한 접근 권한으로 보호한다.
