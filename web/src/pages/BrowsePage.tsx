import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Layers3 } from 'lucide-react';
import type { PublicCategory } from '../api';

export function BrowsePage({ categories }: { categories: PublicCategory[] }) {
  const navigate = useNavigate();

  return (
    <div className="page-wrap inner-page">
      <div className="section-overline">BUILD YOUR OWN BANK</div>
      <div className="saved-heading">
        <div>
          <h1>
            选题导入<span className="heading-period">.</span>
          </h1>
          <p>
            进入分类，勾选想要的题目，批量加入你的个人题库；之后可自由编辑，未修改的副本会随公共题自动同步。
          </p>
        </div>
      </div>

      <section className="category-grid">
        {categories.map((category) => (
          <button
            key={category.id}
            className="category-card"
            onClick={() => navigate(`/category/${category.id}?select=1`)}
          >
            <div className="category-card-icon blue">
              <Layers3 size={19} />
            </div>
            <div className="category-card-title">{category.name}</div>
            <div className="category-card-meta">
              <span>{category.question_count} 道题 · 勾选导入</span>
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
          <span>等管理员导入题目后再来选题。</span>
        </div>
      )}
    </div>
  );
}
