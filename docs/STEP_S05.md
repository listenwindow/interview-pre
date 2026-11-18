# S05 执行记录：管理端用户管理 API

> 给前端同学的阅读记录：本步骤实现管理员创建用户、查看用户、重置密码和启停用账号的接口。

## 做了什么

- 新增 `backend/app/api/admin_users.py`，接口前缀为 `/api/admin/users`。
- 在 `backend/app/main.py` 注册管理用户路由，使接口对外可访问。
- 所有管理接口都通过 `Depends(require_admin)` 验证管理员身份；未登录请求返回 401，普通用户返回 403。
- 创建用户时生成随机初始密码，只把 Argon2 哈希存入数据库；明文密码只在创建响应中返回。用户名重复返回 409。
- 重置密码时生成新的随机密码、覆盖旧哈希，并在响应中返回新密码；旧密码随即失效。
- 启用/停用接口通过 PATCH 修改 `is_active`。停用账号后，登录和已签发 Cookie 的受保护请求都会被拒绝。
- 添加 `backend/tests/test_admin_users.py`，覆盖创建、重名、列表、重置、停用和权限校验。

## 接口一览

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/admin/users` | 获取用户列表 |
| POST | `/api/admin/users` | 创建普通用户，返回一次性初始密码 |
| POST | `/api/admin/users/{id}/reset-password` | 重置用户密码，返回一次性新密码 |
| PATCH | `/api/admin/users/{id}` | 设置 `{ "is_active": true/false }` |

用户响应只包含 id、用户名、角色和启用状态，不包含密码哈希。初始密码由管理员安全转交；服务端无法从哈希还原密码。

## 验证情况

- `python -m pytest -q`：12 项通过。
- 测试确认所有管理接口拒绝匿名及普通用户；密码重置后旧密码失效；停用用户无法登录或使用已有 Cookie。
- 本机使用 Python 3.13；pytest 仍有 JWT 默认开发密钥过短等安全提示，部署前应设置强 `JWT_SECRET`。
