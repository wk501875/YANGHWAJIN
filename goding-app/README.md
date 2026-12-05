# 일산교회 고등부 앱

고등부 학생이 맥체인 성경을 읽고, 함께 공부하고, 토요교제록과 기도제목을 나누는 웹앱(PWA)입니다.
설계서: 일산교회 고등부 앱 설계서 (Claude Docs).

## 실행

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/ 에 정적 파일 생성
```

기본은 **개발 모드(예시 데이터)** 입니다. 아무 아이디·비밀번호로 로그인하고, 위쪽 띠에서 학생·임원·교사·주임 역할을 바꿔 볼 수 있습니다.

## 구조

| 폴더 | 내용 |
| --- | --- |
| `src/screens` | 화면 (홈, 성경, 리더, 공부, 게시판, 교제록 쓰기, 더보기, 배지, 앱 이름, 건의, 달력, 임원 게시판, 관리자) |
| `src/api/jbch.ts` | 앱에서 쓰는 깨사모 기능 (로그인, 회원정보, 토브성경). 실제 호출은 Supabase 함수를 거침 |
| `src/api/supabase.ts` | Supabase 연결 (설정이 없으면 예시 데이터로 동작) |
| `src/api/mock.ts` | 예시 데이터 (가상의 이름) |
| `src/api/data.ts` | 화면이 쓰는 모든 데이터 (Supabase, 설정이 없으면 메모리 속 예시 데이터) |
| `src/store/AppStore.tsx` | 로그인 사용자와 내 기록. 바뀔 때마다 서버에 저장하고, 앱을 열 때 서버에서 불러옴 |
| `src/lib/scoring.ts` | 말씀왕·열공왕 점수 계산 |
| `src/lib/mccheyne.ts` | 맥체인 읽기표 (전체 365일 데이터는 아직 예시) |
| `src/lib/share.ts` | 말씀 카드 이미지 만들기, 카톡 공유(휴대폰 공유 메뉴), 복사 |

## 서버 (Supabase)

`supabase/` 폴더에 서버 코드가 있습니다.

| 파일 | 하는 일 |
| --- | --- |
| `migrations/0001_init.sql` | 테이블, 분반 점수 뷰(`class_scores`), 역할별 접근 권한(RLS), 사진 저장소 |
| `migrations/0003_calendar_notifications.sql` | 달력 일정(`events`), 알림함, 푸시 구독, 알림 트리거, `nudge_class()` |
| `functions/push-send` | 새 알림을 휴대폰 푸시로 보냄 (데이터베이스가 `x-push-secret`로 호출) |
| `migrations/0002_app_data.sql` | 수정·삭제 권한, 주간 공부 순위(`weekly_study`), 오늘 읽기(`today_reading`), "지금 공부 중"용 `last_seen` |
| `migrations/0013_study_rank_staff_only.sql` | 개인 공부 순위는 선생님·관리자만. 학생은 자기 기록과 "지금 공부 중"(오늘 타이머 켜진 행)만 읽음. 분반 점수 집계는 소유자 권한으로 계산 |
| `migrations/0014_gyoje_teachers.sql` | 교제록 작성 권한을 임원 + 선생님(교사·주임)으로 확대 |
| `migrations/0015_notice_teachers_only.sql` | 공지 작성은 선생님(교사·주임)만 |
| `migrations/0016_attendance_sheet.sql` | 교제록의 출석부 반영 기록 (`gyoje_sheet_at`, `gyoje_sheet_note`) |
| `functions/attendance` + `_shared/sheet.ts` | 구글 출석부 연동: 학생 현황 읽기, 승인된 교제록 참석자 표시 (설정: `apps-script/README.md`) |
| `migrations/0017_attendance_bonus.sql` | 말씀왕 출석 보너스: `attendance_marks`, 점수 함수에 `avg_attend_bonus`, 매시간 출석부 동기화 |
| `migrations/0018_absence_alert.sql` | 연속 불참 알림 cron (`absence-alert`, 일요일 21:10) |
| `functions/login` | 깨사모 로그인 → 회원정보 → 앱 계정·세션. 비밀번호는 저장하지 않고, 교제록 게시용 hash만 서버에 보관 |
| `functions/jbch` | 토큰 없이 쓰는 읽기 전용 API 프록시 (토브성경, 교회 일정, 주암송, 집회 일정 등) |
| `functions/gyoje-approve` | 교사 승인 → 기도제목 생성 → 깨사모 중고등부 게시판에 임원 이름으로 게시 |

### 처음 한 번 설정

1. Supabase 프로젝트 만들기 (지역: Seoul)
2. Edge Functions Secrets
   - `JBCH_DEV_NAME`, `JBCH_TOKEN`: API키발급에서 받은 값
   - `ALLOWED_CHURCH_ID`: 일산교회 chId (`/ex/church.php`로 확인, 비우면 모든 교회 허용)
   - `JBCH_GYOJE_BOARD_ID`: 일산교회 교회학교게시판(중고등부) ID (`/in/load_category_board.php`로 확인)
3. 배포
   ```bash
   npx supabase login
   npx supabase link --project-ref <프로젝트 ref>
   npx supabase db push
   npx supabase functions deploy jbch login gyoje-approve
   ```
4. 웹앱 `.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 넣고 `npm run build`
5. 분반(`classes`)을 넣고, 주임 계정의 `role`을 `admin`, `approved`를 `true`로 바꾸기 (첫 로그인 후 Supabase 화면에서)

### 남은 일

- 구글 시트 연동 (주일 출석 읽기, 토요교제 쓰기, 새 달 탭) — 서비스 계정
- 공식 카카오 공유

## 깨사모 API 메모

- 모든 요청: `dev_name`, `tokenId` (서버에서만 붙임). 회원 기능은 로그인 `hash` 필요.
- 로그인 `/in/login.php` 응답은 `output=1`일 때 JSON (`result`, `hash`).
- 로그인 `/in/login.php` → `hash`. 회원정보 `/in/member_json.php` (이름·성별·교회·생일·프로필 사진).
- 말씀 영상: 선교회 "궁금해요" `/in/jbch_faq_post_json.php`를 `keyword=책이름+장(시편은 편)`, `only_video=1`로 찾고, 태그·제목에 그 장이 정확히 있는 공개 유튜브 영상만 성경 읽기 화면에 보여 줌 (기기에 하루 저장).
- 토브성경 `/in/load_bible.php`: `bCode`=시작 절 코드, `eCode`=끝 절 코드 (책2+장3+절3). 한 장 = `19145001`~`19145999`.
- 일산교회 `chId`=86, 일산 교회학교 중고등부 게시판 `boardId`=12962.
- 교제록: 첨부 `/in/boardb_upload_json.php`(파일당 1번) → 글쓰기 `/in/boardb_write_json.php`. 수정 API 없음(삭제 후 재등록).
- 고등부 달력 `/ex/church_schedule.php` (`act=groups`로 부서코드 찾기), 주암송 `/ex/bible_memory.php`.

## 자동 알림 (pg_cron, 0006_automation.sql)
| 시각 (한국) | 작업 |
|---|---|
| 매일 21:00 | `remind_unread()` 오늘 한 장도 못 읽은 학생에게 알림 (시험 기간, 오늘 이미 '분반에 알리기'를 받은 학생은 제외) |
| 일요일 20:00 | `weekly_digest()` 학생에게 이번 주 요약, 선생님에게 안 읽은 학생 수 |
| 매일 21:05 | `awards_heads_up()` 말일 밤에만 선생님께 "내일 시상 발표" 안내 |
| 매일 09:05 | `finalize_awards()` 1일에만 지난달 말씀왕·열공왕 자동 발표 (이미 발표했거나 동점이면 건너뜀) |
| 5분마다 | `board-sync` 최근 교제록 글의 깨사모 댓글을 앱으로 가져오고, 아직 못 보낸 앱 댓글을 깨사모로 보냄 |
| 매시 17분 | `attendance-sync` 구글 출석부의 이번 달·지난달 출석을 `attendance_marks`로 옮김 (말씀왕 출석 보너스) |
| 일요일 21:10 | `absence-alert` 토요교제나 주일을 2번 연속 빠진 학생이 있는 반의 담임 선생님께 학생 수만 알림 (이름은 관리자 홈에서) |

각 작업은 `job_runs`에 기록해 같은 날 두 번 실행돼도 한 번만 보냅니다. 실제로 보내지 않고 대상만 보려면 `select * from remind_unread(true)` 처럼 `true`를 넘기세요.

## 토브성경 자료 (비공개 보관함 tov)

선교회 허락을 받아 bible.jbch.org에서 옮겨 온 장 제목, 문단 소제목, 구절 단어, 설교 링크, 책 개요, 성경사전(6,814개)이에요.
읽기 화면에서 소제목과 단어(누르면 사전), "이 장 설교"가 보이고, 성경 탭의 "사전"과 성경 전체의 책 화면(개요)에서도 써요.
토브성경에서 로그인해야 보이는 자료라 깃허브나 사이트에 두지 않고, Supabase 비공개 보관함 `tov`에 올려서 앱에 로그인한 사람만 받아요 (0019_tov_bucket.sql). 형식은 `scripts/tov/FORMAT.md`, 다시 받고 올리는 방법은 `scripts/tov/README.md`에 있어요.
다시 받을 때는 `scripts/tov/scrape.py`(로그인 코드는 환경변수 `H`로만 넘겨요)로 원본을 받고 `scripts/tov/build.py`로 정리해요.

## 출석 체크 (선생님)

- 더보기 → 출석 체크: 날짜(출석부에 있는 오늘까지의 토/일)와 분반을 고르고 이름을 누르면 구글 출석부 그 칸에 바로 표시돼요. 기본은 우리 반.
- 다시 누르면 지워져요. 지우기는 `apps-script/attendance.gs`의 `unmark`가 필요해서, 스크립트를 새 버전으로 배포하기 전에는 출석부에서 직접 지워야 해요.
- 누를 때마다 `attendance_marks`도 바로 맞춰서 말씀왕 출석 보너스가 다음 동기화를 기다리지 않아요.
- 관리자 홈 학생 현황은 담임 선생님이면 우리 반부터 보여요 (전체로 바꾸면 우리 반이 맨 위).

## 말씀왕 출석 보너스 (0017_attendance_bonus.sql)

말씀왕 = (1인 평균 읽은 장 + 1인 평균 공유 + 1인 평균 출석 보너스) × 참여 비율

- 토요교제·주일에 1번 출석할 때마다 2점 (`ATTEND_POINTS`, SQL의 `* 2`와 같이 바꿔야 함)
- 출석 원본은 구글 출석부. 매시간 `attendance-sync`가 옮기고, 출석부에 표시된 날짜 중 오늘까지만 셉니다
- 분반 평균은 분반 인원(편성표와 가입 학생 중 큰 수)으로 나눠서, 가입하지 않은 학생의 출석도 분반 점수에 들어갑니다
- 참여 비율(한 달 4일 이상 읽기)은 그대로라, 읽기 없이 출석만으로는 점수가 생기지 않습니다

## 공부 목표와 열공왕 점수 (0010_study_goal.sql)
- 열공왕 = (1인 평균 공부 시간 + 1인 평균 목표 보너스) × 참여 비율. 목표를 채운 날은 하루 0.5시간 보너스, 목표는 1시간부터 고를 수 있고 공부를 시작한 뒤에는 낮출 수 없다.
- 하루 10분 이상 공부한 날이 한 달에 4일 이상이면 참여. 값은 `src/lib/scoring.ts`와 SQL(`class_scores_for`)에 같이 있다.
- 서버 trigger(`study_days_guard`)가 올라오는 공부 시간을 거른다: 이전 저장 이후 실제로 흐른 시간만큼만 늘고, 줄지 않는다.
