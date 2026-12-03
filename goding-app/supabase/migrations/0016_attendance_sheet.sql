-- 출석부(구글 시트) 연동: 승인된 교제록의 참석자가 출석부에 반영됐는지 기록한다.
alter table posts add column if not exists gyoje_sheet_at timestamptz;  -- 출석부에 반영한 시각 (null = 아직)
alter table posts add column if not exists gyoje_sheet_note text;       -- 반영 실패 사유나 못 찾은 이름
