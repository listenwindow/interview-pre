# 管理端前端实现记录（S26 起步）

用户要求先做前端并对接接口。本次新建 `admin/` 管理后台 Vite + React + TypeScript 应用，真实调用现有 FastAPI 接口，未改后端实现。

## 页面与接口

- `/` 工作台：调用公共分类、公共题目、用户列表读取统计与快捷入口。
- `/bank` 公共题库：分类 CRUD、分类排序、题目 CRUD、题目排序；通过 `/api/admin/categories*` 和 `/api/admin/questions*`。
- `/users` 用户管理：列表、创建普通用户、初始密码一次展示、重置密码、启用/停用；通过 `/api/admin/users*`。
- `/imports` 批量导入：粘贴整段题目，调用 `/parse` 解析、`/preview` 查重，浏览器本地编辑/软删除，再调用 `/commit`。
- 登录先调用 `/api/auth/me` 检查现有 Cookie，再登录 `/api/auth/login`；退出调用 `/api/auth/logout`。每个 fetch 都包含 `credentials: 'include'`。
- 所有接口错误在页面显示；删除有确认提示；密码通过模态框一次显示并支持复制。

## 配置和启动

在 `admin/` 目录运行 `npm install && npm run dev`。Vite 监听 5174，默认 API 地址 `http://localhost:8000`。需要后端已启动、数据库迁移/管理员初始化完成，并在后端 CORS_ORIGINS 加入 `http://localhost:5174`。

开发服务器当前在 `http://localhost:5174`；首页 HTML 返回 HTTP 200。`npm run build` 成功（Vite 5.4.21，产物约 206 KB JS、25 KB CSS）。环境没有可用 Chromium/Playwright 自动化工具，无法代替用户实际点击浏览器；接口调用代码是按现有后端路径直连实现的。

## 限制/已知接口缺口

- 用户列表的数据库模型没有 `created_at` 返回到 API UserResponse，因此表格创建时间暂显示 `—`。
- 当前 S09–S11 的预览数据完全保存在浏览器，不提供独立 PATCH/DELETE 草稿 API；前端直接更新本地列表，符合已简化的粘贴方案。
- 未暂存、未提交。
