import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { Icon } from '../components/Icon';
import { PageHead, timeAgo } from '../components/ui';
import { InstallGuide, standalone } from '../components/InstallCard';

export function Notifications() {
  const { toast } = useApp();
  const nav = useNavigate();
  const list = useRemote(data.listNotifications, []);
  const [push, setPush] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { data.pushEnabled().then(setPush).catch(() => setPush(false)); }, []);
  // 열었을 때 새 알림이었던 것은 화면에 있는 동안 계속 점으로 보여 줘요 (다른 앱에 다녀와도).
  const fresh = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (list.loading || list.error) return;
    if (!fresh.current) fresh.current = new Set(list.data.filter((n) => !n.read).map((n) => n.id));
    else list.data.forEach((n) => { if (!n.read) fresh.current!.add(n.id); });
    if (list.data.some((n) => !n.read)) void data.markAllRead();
  }, [list.loading, list.error, list.data]);
  const isNew = (n: { id: number; read: boolean }) => !n.read || !!fresh.current?.has(n.id);
  const denied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const inApp = /KAKAOTALK|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);

  async function togglePush() {
    setBusy(true);
    try {
      if (push) { await data.disablePush(); setPush(false); toast('이 폰의 알림을 껐어요'); }
      else { await data.enablePush(); setPush(true); toast('이 폰으로 알림을 받아요'); }
    } catch (e) {
      toast(e instanceof Error ? e.message : '알림 설정을 바꾸지 못했어요');
    } finally {
      setBusy(false);
    }
  }

  const [guide, setGuide] = useState(false);
  return (
    <main className="page">
      <PageHead back title="알림" />
      <section className="card row between">
        <div className="min0">
          <div className="bold">휴대폰 알림</div>
          <div className="tiny muted">{
            !data.pushSupported() ? (inApp ? '카톡 안에서는 안 돼요. 크롬이나 사파리로 열어 주세요' : ios ? '아이폰은 홈 화면에 추가한 뒤 켤 수 있어요' : '이 브라우저는 알림을 지원하지 않아요')
            : denied && !push ? '알림이 막혀 있어요. 휴대폰 설정에서 이 앱의 알림을 허용해 주세요'
            : push ? '이 폰으로 알림을 받고 있어요' : '공지, 답장, 승인 소식을 폰으로 받아요'}</div>
        </div>
        {!(denied && !push) && <button className={`btn sm nowrap fnone ${push ? 'grey' : ''}`} disabled={busy || push === null || !data.pushSupported()} onClick={togglePush}>{push ? '끄기' : '켜기'}</button>}
      </section>
      {!standalone() && (
        <button className="card list-row row-btn install-link" onClick={() => setGuide(true)}>
          <span className="f1 min0"><span className="bold">홈 화면에 추가하는 방법</span><span className="tiny muted block">앱처럼 열고, 아이폰도 알림을 받을 수 있어요</span></span>
          <Icon name="next" size={18} />
        </button>
      )}
      <InstallGuide open={guide} onClose={() => setGuide(false)} />

      <section className="card list">
        {list.loading && list.data.length === 0 && <div className="empty" role="status">알림을 불러오는 중…</div>}
        {list.error && <div className="empty">알림을 불러오지 못했어요 <button className="linkbtn" onClick={list.reload}>다시 시도</button></div>}
        {!list.loading && !list.error && list.data.length === 0 && <div className="empty">아직 알림이 없어요.</div>}
        {list.data.map((n) => {
          // 내용(body)이 있으면 그게 본문이라 굵게, 종류(title)는 작게 위에
          const inner = (
            <>
              <span className={`unread-dot ${isNew(n) ? 'on' : ''}`} aria-hidden="true" />
              <span className="f1 min0">
                {isNew(n) && <span className="sr-only">새 알림. </span>}
                {n.body ? <><span className="tiny muted block">{n.title}</span><span className="bold block">{n.body}</span></> : <span className="bold block">{n.title}</span>}
                <span className="tiny muted">{timeAgo(n.at)}</span>
              </span>
              {n.link && <Icon name="next" size={18} />}
            </>
          );
          return n.link
            ? <button key={n.id} className="list-row row-btn items-start" onClick={() => nav(n.link!)}>{inner}</button>
            : <div key={n.id} className="list-row items-start">{inner}</div>;
        })}
      </section>
    </main>
  );
}
