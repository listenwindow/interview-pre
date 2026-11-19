# ops 运维脚本说明

本地部署形态：本机 Docker 四容器（`docker-compose.prod.yml`：db/api/web/admin，80=用户端、8080=管理端）
+ 两条 Cloudflare 免费快速隧道（cloudflared）提供外网 HTTPS 网址。0 元、免域名、免备案；代价是电脑关机/重启=网站下线且网址更换。

| 脚本 | 什么时候双击 | 一句话作用 |
|---|---|---|
| `start-tunnels.bat` | **重启电脑后**（或隧道窗口被关掉后） | 起两条隧道，把新网址写进桌面「隧道网址.txt」并自动打开 |
| `update-prod.bat` | **改完代码、在 dev 验证通过后** | 菜单选要更新哪端，重做镜像+换容器，把改动发布到隧道环境 |

每个脚本 = `.bat`（双击入口）+ `.ps1`（实际逻辑）。ps1 带 UTF-8 BOM，**编辑时别丢 BOM**，否则中文乱码。

---

## 一、start-tunnels：重启后恢复外网访问

重启恢复全流程（容器会自己活，隧道不会）：

1. 开机并**登录 Windows**（Docker Desktop 登录自启；不登录桌面一切都不起）
2. 等任务栏鲸鱼图标停转，`docker ps` 应见 5 个 Up（4 个 interview-pre-* + interview_prep_db）；
   若有 Exited：项目根目录跑 `docker compose -f docker-compose.prod.yml up -d`
3. 双击 `start-tunnels.bat` → 等几秒~几十秒 → 记事本自动打开桌面「隧道网址.txt」
4. 手机 4G 打开 txt 里的新用户端网址登录验收

脚本行为与注意：

- 起两个**最小化**的 cloudflared 窗口（80 与 8080 各一条），**别关这两个窗口**（关窗=网站下线）
- 网址每次重启/重跑都会变，**以 txt 最新内容为准**，手机书签要更新
- 防重复：检测到 cloudflared 已在跑 → 提示并不再新起，直接打开现有 txt
- 想停隧道：任务管理器结束 cloudflared.exe，或重启电脑
- 60 秒没抓到网址：看日志 `%TEMP%\interview-tunnels\web.log / admin.log`
- 脚本会先探测 `localhost/api/health`，不通只警告（Docker 没起），隧道照建

## 二、update-prod：改完代码发布到隧道环境

原理：容器吃的是**镜像快照**，源码改动必须重做镜像+换容器才生效。
**隧道不用重开、网址不变**（隧道认端口不认容器）；换容器中断几秒。

1. 先在 dev 环境改并验证（`localhost:5173/5174` + 开发库）
2. 双击 `update-prod.bat`，按菜单输数字（直接回车=5）：

   | 选项 | 更新对象 | 实际命令 |
   |---|---|---|
   | 1 | 用户端 | `docker compose -f docker-compose.prod.yml up -d --build web` |
   | 2 | 管理端 | 同上 `admin` |
   | 3 | 两前端 | 同上 `web admin` |
   | 4 | 后端（含自动迁移） | 同上 `api` |
   | 5 | 全部 | 同上 `web admin api` |
   | 6 | 仅刷新 .env | `up -d --force-recreate api` |

3. 结束后脚本自动：轮询 health 30 秒；更新后端时打印 api 最近 15 行日志（核对 alembic 迁移）
4. 打开隧道网址**强制刷新**验收（电脑 Ctrl+F5；手机关页重开）。看着没变化多半是缓存了旧 index.html

保险与注意：

- Docker 没起 → 提示先开 Docker Desktop，不瞎跑
- **构建失败不换容器**，旧版本继续服务；报错留在窗口里
- 只 `up` 不 `down`，数据卷不碰；**任何情况下严禁 `down -v`**（删库）
- 后端新迁移随镜像进去、api 启动时自动 `alembic upgrade head` 作用到生产库；
  迁移要先在 dev 生成并测通（`alembic revision --autogenerate` → `upgrade head`）
- 改 `.env` 用选项 6（.env 不在镜像里，--build 感知不到）
- 更新不需要 git push、不需要 ACR push（镜像从本地工作区构建）

## 三、共用备忘（容易忘的都在这）

- **两套数据库不互通**：dev 前端 5173/5174 → 开发库（容器 interview_prep_db，本机 5433）；
  隧道网址 / localhost:80 / :8080 → 生产库（容器 interview-pre-db-1）。生产库是 2026-11-20 的开发库快照，此后不同步
- **看生产库数据**（无对外端口，pgAdmin 直连不了）：
  `docker exec -it interview-pre-db-1 psql -U interview -d interview_prep`
  进去后 `\dt` 列表、`SELECT id, username, role FROM users;`、`\q` 退出
- **加账号**：普通用户走用户端注册页；管理员走
  `docker compose -f docker-compose.prod.yml exec -e ADMIN_USERNAME=名 -e ADMIN_PASSWORD=密码 api python -m scripts.init_admin`
  （同名跳过；密码是 argon2 哈希，**不能**在数据库里手插明文）
- 电脑睡眠设置保持"从不"；Docker Desktop 保持登录自启
- 数据备份：`docker exec interview-pre-db-1 pg_dump -U interview interview_prep > 备份.sql`（加 --data-only 则仅数据）
- 以后想固定网址：买便宜域名托管 Cloudflare 换命名隧道；或恢复服务器方案（docs/DEPLOY_SERVER.md，同份 compose 原样搬）

口诀：**重启双击 start-tunnels 抄新网址；改码双击 update-prod 选端发布；隧道不动网址不变，强刷验收几秒中断。**