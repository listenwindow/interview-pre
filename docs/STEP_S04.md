# S04 执行记录：认证核心

> 给前端同学的阅读记录：本步骤实现账号登录、Cookie 登录态、鉴权和首次管理员初始化。

## 做了什么

- `backend/app/core/security.py`：使用 Argon2 对密码做不可逆哈希；使用 JWT 创建和验证登录凭证。
- `backend/app/api/auth.py`：添加登录、登出、当前用户和修改密码四个接口。
- `backend/app/api/deps.py`：添加共享鉴权依赖，从 `access_token` Cookie 读取 JWT，查询用户并拒绝无效或已停用账号；另提供管理员角色校验。
- `backend/scripts/init_admin.py`：读取 `ADMIN_USERNAME` / `ADMIN_PASSWORD`，创建首位管理员；已存在时不重复创建。
- 添加认证接口测试。

## 前端交互要点

登录成功后后端通过 `Set-Cookie` 设置 `access_token`，属性为 HttpOnly、SameSite=Lax，并按 `COOKIE_SECURE` 决定 Secure。前端不应尝试读取 HttpOnly Cookie；跨域请求需使用 `credentials: 'include'`。退出时调用登出接口清除 Cookie。访问受保护接口时，后端自动验证 Cookie。

`/api/auth/me` 返回当前用户的公开资料，不返回密码哈希。登录失败统一返回 401，避免泄露账号是否存在。登录账号被停用后，旧 Cookie 也不能继续通过鉴权。

## 验证情况

- 测试覆盖登录 Cookie、错误密码/不存在用户统一 401、无 Cookie 访问 `/me`、修改密码后旧密码失效、新密码可登录、登出、无效/停用账号拒绝、管理员初始化幂等。
- 完成 S04 时全套测试为 10 项通过；当前后续步骤扩展后测试总数已增加，详见 S05 记录。
- 本机测试使用 Python 3.13；正式环境需配置强度足够的 `JWT_SECRET`，不要使用开发默认值。
