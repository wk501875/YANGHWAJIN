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
| `src/api/jbch.ts` | 깨사모(선교회) API 클라이언트. 로그인, 회원정보, 토브성경, 게시판 글쓰기·첨부 |
| `src/api/mock.ts` | 예시 데이터 (가상의 이름) |
| `src/store/AppStore.tsx` | 앱 상태. 지금은 브라우저에 저장, 서버 단계에서 API 호출로 바뀜 |
| `src/lib/scoring.ts` | 말씀왕·열공왕 점수 계산 |
| `src/lib/mccheyne.ts` | 맥체인 읽기표 (전체 365일 데이터는 아직 예시) |
| `src/lib/share.ts` | 말씀 카드 이미지 만들기, 카톡 공유(휴대폰 공유 메뉴), 복사 |

## 다음 단계 (서버)

1. **API 키 발급** (apps.jbch.org › API키발급) + **로그인 API 사용 승인** 요청 (매뉴얼: 쪽지로 문의).
2. **프록시 서버**: tokenId를 숨기고 `api.jbch.org`로 전달. (Cloudflare Workers / Supabase Edge Functions 등)
3. **DB**: 분반, 승인, 읽기·공부 기록, 게시글, 기도제목, 건의, 투표, 시상.
4. **구글 시트 연동**: 주일 출석 읽기, 토요교제 참석 쓰기, 새 달 탭 자동 생성 (서비스 계정).
5. **웹 푸시 알림**, **맥체인 365일 데이터**, **공식 카카오 공유**(카카오 개발자 앱 키).

## 깨사모 API 메모

- 모든 요청: `dev_name`, `tokenId` (서버에서만 붙임). 회원 기능은 로그인 `hash` 필요.
- 로그인 `/in/login.php` → `hash`. 회원정보 `/in/member_json.php` (이름·성별·교회·생일·프로필 사진).
- 토브성경 `/in/load_bible.php` (`bCode`, `eCode`, `langCode=kor`) — eCode 형식은 실제 토큰으로 확인 필요.
- 교제록: 첨부 `/in/boardb_upload_json.php`(파일당 1번) → 글쓰기 `/in/boardb_write_json.php`. 수정 API 없음(삭제 후 재등록).
- 고등부 달력 `/ex/church_schedule.php` (`act=groups`로 부서코드 찾기), 주암송 `/ex/bible_memory.php`.
