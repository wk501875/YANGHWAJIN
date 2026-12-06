# 토브성경 자료 (bible.jbch.org)

선교회의 허락을 받아 토브성경 웹에서 옮겨 온 자료예요. 선교회가 API를 열 수 없는 사정이 있어서, 웹 화면이 쓰는 응답을 한 번 받아 깔끔한 JSON으로 정리했어요.

**토브성경에서는 로그인해야 보이는 자료라 공개하지 않아요.**
- 깃허브 저장소(공개)와 사이트(ilsanhigh.pages.dev)에는 자료를 두지 않아요. 이 저장소에는 형식 설명과 만드는 스크립트만 있어요.
- 고등부 앱은 Supabase 비공개 보관함 `tov`에 두고, 앱에 로그인한 사람만 받아요 (`supabase/migrations/0019_tov_bucket.sql`).
- 다른 교회 앱(생명선앱스 등)에서 쓸 때도 그 앱의 로그인 뒤에서만 보이게 해 주세요. 파일은 관리자가 보관함에서 내려받아 그 앱의 비공개 저장소에 옮기면 돼요.

공통 사항:
- 모두 UTF-8 JSON이고, 공백 없이 저장돼 있어요.
- 글은 HTML 태그를 뺀 텍스트예요. 줄바꿈은 `\n`이에요.
- 성경 본문(개역한글) 자체는 넣지 않았어요. 깨사모 API `/in/load_bible.php`로 받으세요.

## 파일

| 파일 | 내용 | 크기 |
|---|---|---|
| `books.json` | 66권 정보, 책 개요, 책 강의 | 작음 |
| `chapters/01.json` … `66.json` | 책별로 장 제목, 소제목, 구절 단어, 설교 링크 | 책마다 수십 KB |
| `dic/index.json` | 성경사전 단어 목록 6,814개 (설명은 없음) | 약 300 KB |
| `dic/000.json` … | 사전 설명 (id 100개씩 묶음) | 묶음마다 약 70~140 KB |

### books.json

```json
[{
  "book": 1, "name": "창세기", "short": "창", "testament": "구약", "section": "율법서, 모세오경", "chapters": 50,
  "guide": [{ "title": "기자", "text": "모세가 기록한 …" }, { "title": "주제별 흐름", "text": "1) 천지창조 (1∼2장)\n2) …" }],
  "lectures": [{ "id": null, "ref": "창세기", "date": "2006-01-26", "speaker": "홍정현 목사", "video": "https://player.vimeo.com/…", "audio": "https://tv.jbch.org/mp3/…" }]
}]
```

- `guide`: 기자, 기록연대, 역사적 배경, 주제별 흐름 중 내용이 있는 것만 들어 있어요.
- `lectures`: 책 전체 강의예요. 설교와 모양이 같아요.

### chapters/BB.json

`BB`는 두 자리 책 번호예요 (01 창세기 … 66 요한계시록).

```json
{ "book": 1, "name": "창세기", "chapters": [{
  "c": 1,
  "title": "천지 창조",
  "headings": [{ "v": 1, "text": "천지 창조" }],
  "tags": { "1": ["태초", "창조"], "2": ["혼돈", "운행"] },
  "sermons": [{
    "id": 101134, "ref": "창세기 1:1~13", "title": "하나님의 보시기에 좋았더라", "kind": "수요",
    "date": "2025-02-26", "speaker": "홍정현 목사",
    "youtube": "KunqNykOEkI", "audio": "https://tv.jbch.org/mp3/sermon/wen/2025/WED_20250226.mp3"
  }]
}]}
```

- `c`: 장 번호. 시편은 편 번호예요.
- `title`: 장의 첫 소제목이에요. 토브성경 화면의 장 제목과 같아요.
- `headings`: 문단 소제목이에요. `v`절 바로 위에 보여 주면 돼요. 같은 내용이 나오는 다른 본문이 있으면 `refs`에 들어 있어요 (예: `[{ "text": "눅 3:23-38", "code": "42003023" }]`, code는 책2·장3·절3 자리).
- `tags`: 절 번호(문자열) → 그 절의 단어 목록이에요. 단어는 `dic/index.json`의 `word`와 똑같아서 바로 사전을 찾을 수 있어요.
- `sermons`: 그 장 본문으로 한 설교예요. 없는 장은 이 칸이 없어요.
  - `youtube`: 유튜브 영상 id예요. 링크는 `https://youtu.be/<id>`, 썸네일은 `https://img.youtube.com/vi/<id>/mqdefault.jpg`예요.
  - `video`: 유튜브가 아닌 mp4 주소예요 (드물어요).
  - `audio`: mp3 주소예요. 아주 옛날 것은 없을 수 있어요.
  - `kind`: 주일, 수요, 궁금해요, 성경개요_구약 2015 등이에요.
  - `date`: `YYYY-MM-DD` 형식이에요.
- 자료가 하나도 없는 칸은 빠져 있어요. 그래서 모든 칸을 있어도 되고 없어도 되는 값으로 다루세요.

### dic/index.json, dic/NNN.json

```json
[{ "id": 2, "word": "가나", "eng": "Cana", "s": "나사렛에서 북동쪽으로 6.4km 지점에 위치했던 갈릴리의 한 마을로 추정된다." }, { "id": 3, "word": "가나", "eng": "Kanah", "s": "…" }]
```

- 같은 단어에 뜻이 여러 개일 수 있어요 (예: 가나 = Cana, Kanah).
- `s`: 설명의 첫 문장(70자까지)이에요. 구절 아래에 한 줄로 보여 줄 때 써요.
- 설명은 `dic/` 아래 `floor(id / 100)`을 세 자리로 만든 파일에 있어요. 예: id 6493 → `dic/064.json`의 `"6493"` 키.

```js
const pad = (n) => String(Math.floor(n / 100)).padStart(3, '0');
const text = JSON.parse(await (await storage.download(`dic/${pad(id)}.json`)).text())[id];
```

만드는 방법은 같은 폴더의 `README.md`에 있어요. 자료를 새로 올리면 앱이 새 파일을 받도록 `src/api/tov.ts`의 `CACHE` 이름(tov-v1)을 바꿔 주세요.
