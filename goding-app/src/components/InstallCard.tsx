import { useState } from 'react';
import { useApp } from '../store/AppStore';
import { Sheet } from './ui';

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const standalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Shown on the home screen until the app is installed or the card is dismissed. */
export function InstallCard() {
  const { s, dismissInstall, toast } = useApp();
  const [open, setOpen] = useState(false);
  if (s.installDismissed || standalone()) return null;
  const prompt = (window as unknown as { __installPrompt?: InstallPrompt }).__installPrompt;

  async function install() {
    if (prompt) {
      await prompt.prompt();
      const r = await prompt.userChoice;
      if (r.outcome === 'accepted') { toast('홈 화면에 추가했어요'); dismissInstall(); }
      return;
    }
    setOpen(true);
  }

  return (
    <section className="card stack" style={{ gap: 10 }}>
      <div className="row between">
        <h3>홈 화면에 추가하기</h3>
        <button className="btn grey sm" onClick={dismissInstall}>닫기</button>
      </div>
      <span className="small muted">앱처럼 바로 열리고, 아이폰은 홈 화면에 추가해야 알림을 받을 수 있어요.</span>
      <button className="btn soft" onClick={install}>{prompt ? '홈 화면에 추가' : '추가하는 방법 보기'}</button>

      <Sheet open={open} onClose={() => setOpen(false)} label="홈 화면에 추가하는 방법">
        <h2 className="title">홈 화면에 추가하는 방법</h2>
        {isIOS() ? (
          <ol className="stack" style={{ margin: 0, paddingLeft: 20, gap: 8 }}>
            <li><b>Safari</b>로 이 페이지를 열어요 (카카오톡 안에서 열었다면 오른쪽 아래 <b>Safari로 열기</b>)</li>
            <li>아래쪽 가운데 <b>공유 버튼</b>(네모에서 화살표가 올라오는 모양)을 눌러요</li>
            <li>목록을 내려서 <b>홈 화면에 추가</b>를 누르고, 오른쪽 위 <b>추가</b></li>
          </ol>
        ) : (
          <ol className="stack" style={{ margin: 0, paddingLeft: 20, gap: 8 }}>
            <li><b>Chrome</b>으로 이 페이지를 열어요 (카카오톡 안에서 열었다면 <b>다른 브라우저로 열기</b>)</li>
            <li>오른쪽 위 <b>⋮</b> 메뉴를 눌러요</li>
            <li><b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 누르고 <b>추가</b></li>
          </ol>
        )}
        <button className="btn full" onClick={() => setOpen(false)}>알겠어요</button>
      </Sheet>
    </section>
  );
}
