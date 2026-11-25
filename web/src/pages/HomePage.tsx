import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark, BookOpen, Check, Folder, Sparkles, Star } from 'lucide-react';
import type { PublicCategory, Star as StarItem } from '../api';

export function HomePage({
  categories,
  stars,
}: {
  categories: PublicCategory[];
  stars: StarItem[];
}) {
  const navigate = useNavigate();
  const total = useMemo(
    () => categories.reduce((sum, cat) => sum + cat.question_count, 0),
    [categories],
  );

  return (
    <div className="page-wrap home-page">
      <div className="welcome-line">
        <div className="welcome-date">
          <span className="welcome-date-mark" />{' '}
          {new Date().toLocaleDateString('zh-CN', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'long',
          })}
        </div>
        <div className="weather-note">
          <Sparkles size={14} /> 今天也适合向前一步
        </div>
      </div>

      <section className="hero-card">
        <div className="hero-content">
          <div className="hero-overline">
            <span>YOUR STUDY SPACE</span>
            <i />
          </div>
          <h1>
            准备得越充分，
            <br />
            <em>发挥就越从容。</em>
          </h1>
          <p>
            把零散的问题整理起来，让每一次复习
            <br className="desktop-break" />
            都更有方向。
          </p>
          <div className="hero-actions">
            <button
              className="primary-button"
              onClick={() =>
                navigate(categories.length ? `/category/${categories[0].id}` : '/browse')
              }
            >
              开始学习 <ArrowRight size={16} />
            </button>
            <button className="hero-secondary" onClick={() => navigate('/saved')}>
              <Bookmark size={15} /> 查看收藏
            </button>
          </div>
        </div>
        <div className="hero-illustration">
          <div className="hero-circle circle-back" />
          <div className="hero-circle circle-front" />
          <div className="hero-orbit orbit-a" />
          <div className="hero-orbit orbit-b" />
          <div className="hero-floating-note">
            <span className="note-small">TODAY'S FOCUS</span>
            <strong>
              一个好问题
              <br />
              值得多想一会。
            </strong>
            <span className="note-lines">
              <i />
              <i />
              <i />
            </span>
          </div>
          <div className="hero-mini-card">
            <span>
              <Check size={12} />
            </span>{' '}
            已收藏 {stars.length} 道题
          </div>
          <div className="hero-star hero-star-a">✳</div>
          <div className="hero-star hero-star-b">✦</div>
          <div className="hero-illustration-caption">LEARN AT YOUR OWN PACE</div>
        </div>
        <div className="hero-index">
          01 <span /> 06
        </div>
      </section>

      <section className="stats-row">
        <div className="stat-block">
          <div className="stat-icon stat-icon-green">
            <BookOpen size={17} />
          </div>
          <div>
            <div className="stat-number">
              {total}
              <span> 道</span>
            </div>
            <div className="stat-caption">公共题库总题数</div>
          </div>
        </div>
        <div className="stat-separator" />
        <div className="stat-block">
          <div className="stat-icon stat-icon-peach">
            <Star size={17} />
          </div>
          <div>
            <div className="stat-number">
              {stars.length}
              <span> 道</span>
            </div>
            <div className="stat-caption">已收藏题目</div>
          </div>
        </div>
        <div className="stat-separator" />
        <div className="stat-block">
          <div className="stat-icon stat-icon-lilac">
            <Folder size={17} />
          </div>
          <div>
            <div className="stat-number">
              {categories.length}
              <span> 个</span>
            </div>
            <div className="stat-caption">公共分类</div>
          </div>
        </div>
      </section>

      <section className="section-heading">
        <div>
          <span className="section-overline">START WHERE YOU ARE</span>
          <h2>
            选一个方向，开始今天的练习<span className="heading-period">.</span>
          </h2>
          <p>循序渐进，比一下子记住全部更重要。</p>
        </div>
        <button className="link-button" onClick={() => navigate('/browse')}>
          选题导入 <ArrowRight size={15} />
        </button>
      </section>

      <section className="category-grid">
        {categories.map((category) => (
          <button
            key={category.id}
            className="category-card"
            onClick={() => navigate(`/category/${category.id}`)}
          >
            <div className="category-card-icon mint">
              <BookOpen size={19} />
            </div>
            <div className="category-card-title">{category.name}</div>
            <div className="category-card-meta">
              <span>{category.question_count} 道题目</span>
              <span className="category-card-arrow">
                <ArrowRight size={15} />
              </span>
            </div>
            <div className="category-card-decoration" />
          </button>
        ))}
      </section>

      {categories.length === 0 && (
        <div className="empty-state">
          <BookOpen size={24} />
          <strong>公共题库还是空的</strong>
          <span>管理员导入题目后，这里会展示全部分类。</span>
        </div>
      )}

      <section className="bottom-grid">
        <div className="quote-panel">
          <div className="quote-mark">“</div>
          <p>
            你不必一开始就很厉害，
            <br />
            但要开始变得更好。
          </p>
          <div className="quote-bottom">
            <span>— ZIG ZIGLAR</span>
            <div className="quote-decoration">
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
