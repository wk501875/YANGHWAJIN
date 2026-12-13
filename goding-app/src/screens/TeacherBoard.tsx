import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/ui';

/** 교사 게시판: 질문 교제, 누구일까요? */
export function TeacherBoard() {
  return (
    <main className="page">
      <PageHead back title="교사 게시판" right={<span className="tag blue">교사 전용</span>} />
      <section className="card menu">
        <Link to="/more/teacher/qna" className="list-row nodeco inherit">
          <span className="icon-tile"><Icon name="chat" size={20} /></span>
          <span className="f1 bold">질문 교제</span>
          <span className="muted">›</span>
        </Link>
        <Link to="/more/teacher/who" className="list-row nodeco inherit">
          <span className="icon-tile"><Icon name="users" size={20} /></span>
          <span className="f1 bold">누구일까요?</span>
          <span className="muted">›</span>
        </Link>
      </section>
    </main>
  );
}
