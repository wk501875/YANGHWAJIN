import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/ui';

/** 교사 게시판 — 선생님들끼리 쓰는 공간. 교제 게임 "질문 교제"와 "누구일까요?"가 들어 있어요. */
export function TeacherBoard() {
  return (
    <main className="page">
      <PageHead back title="교사 게시판" right={<span className="tag blue">교사 전용</span>} />
      <section className="card menu">
        <Link to="/more/teacher/qna" className="list-row nodeco inherit">
          <span className="icon-tile"><Icon name="chat" size={20} /></span>
          <span className="f1"><span className="bold">질문 교제</span><span className="tiny muted block">랜덤으로 뽑힌 선생님께 질문하기</span></span>
          <span className="muted">›</span>
        </Link>
        <Link to="/more/teacher/who" className="list-row nodeco inherit">
          <span className="icon-tile"><Icon name="users" size={20} /></span>
          <span className="f1"><span className="bold">누구일까요?</span><span className="tiny muted block">선생님들이 각자 폰으로 함께 하는 교제 게임</span></span>
          <span className="muted">›</span>
        </Link>
      </section>
    </main>
  );
}
