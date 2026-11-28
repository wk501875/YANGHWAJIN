import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { Icon } from '../components/Icon';
import { PageHead, timeAgo } from '../components/ui';

export function Notifications() {
  const { toast } = useApp();
  const nav = useNavigate();
  const list = useRemote(data.listNotifications, []);
  const [push, setPush] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { data.pushEnabled().then(setPush).catch(() => setPush(false)); }, []);
  // Opening the inbox marks everything read (the list still shows which were new).
  useEffect(() => { if (!list.loading && list.data.some((n) => !n.read)) void data.markAllRead(); }, [list.loading, list.data]);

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

  return (
    <main className="page">
      <PageHead back title="알림" />
      <section className="card row between">
        <div style={{ minWidth: 0 }}>
          <div className="bold">휴대폰 알림</div>
          <div className="tiny muted">{!data.pushSupported() ? '아이폰은 홈 화면에 추가한 뒤 켤 수 있어요' : push ? '이 폰으로 알림을 받고 있어요' : '공지, 답장, 승인 소식을 폰으로 받아요'}</div>
        </div>
        <button className={`btn sm ${push ? 'grey' : ''}`} disabled={busy || push === null || !data.pushSupported()} onClick={togglePush}>{push ? '끄기' : '켜기'}</button>
      </section>

      <section className="card" style={{ padding: '6px 20px' }}>
        {!list.loading && list.data.length === 0 && <div className="empty">아직 알림이 없어요.</div>}
        {list.data.map((n) => (
          <button key={n.id} className="list-row" style={{ border: 0, background: 'none', width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', alignItems: 'flex-start' }}
            onClick={() => n.link && nav(n.link)}>
            <span style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, flex: 'none', background: n.read ? 'transparent' : 'var(--accent)' }} aria-label={n.read ? undefined : '새 알림'} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="bold">{n.title}</span>
              {n.body && <span className="small muted" style={{ display: 'block' }}>{n.body}</span>}
              <span className="tiny muted">{timeAgo(n.at)}</span>
            </span>
            {n.link && <Icon name="next" size={18} />}
          </button>
        ))}
      </section>
    </main>
  );
}
