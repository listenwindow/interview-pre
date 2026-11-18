# S03 执行记录：数据库模型与迁移

> 给前端同学的阅读记录：本步骤把产品数据结构落实为 PostgreSQL 表，并建立可重复升级的数据库迁移。

## 做了什么

- 在 `backend/app/models/` 按域建立 SQLAlchemy 模型，覆盖计划中的 12 张表：用户、公共题库、个人题库、收藏、投稿审核、AI 会话/消息、导入任务/分块/草稿。
- 在 `backend/app/db/base.py` 定义所有模型共同继承的 ORM 基类。
- 在 `backend/app/db/session.py` 建立异步数据库连接、会话工厂和 `get_db` 请求依赖。
- 初始化异步 Alembic；`backend/alembic/env.py` 导入全部模型，以便迁移工具识别数据库结构。
- 生成 `backend/alembic/versions/3effa3ae4c3a_initial_schema.py` 初始迁移。

## 关键结构

ORM 模型类对应数据库表，类属性对应列。比如 `User` 对应 `users`；`ForeignKey(...)` 表示外键关系；`ondelete="CASCADE"` 表示删除父记录时自动删除指定子记录；个人题目的公共题来源使用 `ondelete="SET NULL"`，删除公共题后保留个人副本，只清空来源关联。

Alembic 迁移像数据库结构的版本控制：`upgrade head` 应用结构变更；`downgrade base` 回到空结构。回滚会删除该迁移创建的表及表内数据，所以不要对含重要数据的数据库随意执行。

## 验证情况

- 本地 Postgres 16 成功应用初始迁移，共建立 12 张业务表。
- `alembic check` 未发现模型与数据库结构差异。
- 在单独的临时迁移测试数据库验证了 upgrade 和 downgrade；回滚后业务表数量为 0，主开发库仍保留 12 张表。
- 测试环境使用 Python 3.13，尚未在 Python 3.12 环境复核。
