# 管理后台前端

在 `admin/` 目录运行 `npm install && npm run dev`。开发服务器默认 `http://localhost:5174`，通过 `VITE_API_BASE_URL` 可覆盖后端地址；默认请求 `http://localhost:8000`。

页面使用真实 API 和 `credentials: include` Cookie 鉴权。须先启动 FastAPI、执行数据库迁移并初始化管理员账号。若浏览器报 CORS 错误，请将 `http://localhost:5174` 加入后端 `CORS_ORIGINS`。
