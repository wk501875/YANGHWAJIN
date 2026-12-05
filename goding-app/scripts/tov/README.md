# 토브성경 자료 다시 만들기

원본 받기와 정리는 고등부 앱 작업 중에 한 번 했어요 (2026년 12월). 다시 할 때 쓴 요청은 아래와 같아요. 로그인 쿠키(`hash`)가 있어야 해요.

- 사전: `GET https://bible.jbch.org/inc/api_bible.php?mode=download_dic`
- 장 (제목, 소제목, 단어): `POST https://bible.jbch.org/inc/process.php`, 본문 `mode=loadDescript&book=1&chapter=1&code=01001001&seq=&optionView=2`
- 설교: `POST https://bible.jbch.org/inc/process.php`, 본문 `mode=loadSermon&bcode=01001001&ecode=01001031`
- 책 개요: `POST https://bible.jbch.org/inc/process.php`, 본문 `mode=loadBookguide&book=1&chapter=1`

선교회 서버에 부담이 가지 않게 한 요청씩 1.5초 이상 간격을 두세요.

## 순서

```bash
export H=<깨사모 로그인 코드>   # 화면·파일·깃허브에 남기지 마세요
python3 scrape.py raw            # 원본 받기 (이미 받은 건 건너뜀, 1시간 남짓)
curl -b "hash=$H" -o dic.json 'https://bible.jbch.org/inc/api_bible.php?mode=download_dic'
curl -b "hash=$H" -o kor.json 'https://bible.jbch.org/inc/api_bible.php?mode=download&lang=kor'   # 책 이름 정보용
python3 build.py raw dic.json kor.json out        # out/ 은 깃허브에 올리지 마세요 (공개 저장소)
SK=<service_role 키> URL=https://<ref>.supabase.co python3 upload.py out   # 비공개 보관함 tov에 올리기
```
