# ops 运维脚本说明

本地部署形态：本机 Docker 四容器（`docker-compose.prod.yml`：db/api/web/admin，80=用户端、8080=管理端）
+ 两条 Cloudflare 免费快速隧道（cloudflared）提供外网 HTTPS 网址。0 元、免域名、免备案；代价是电脑关机/重启=网站下线且网址更换。

## 入口地图（只看这节就够）

**每次都要手动做的，只有一件：重启电脑后双击 `start-tunnels.bat`。**

| 什么时候 | 双击 | 频率 |
|---|---|---|
| **重启电脑后**（或隧道窗口被关掉） | `start-tunnels.bat` | 每次重启 |
| **改完代码、dev 验证通过后** | `update-prod.bat` | 改代码时 |
| **外网页面打不开，先查原因** | `status-check.bat` | 出问题时 |
| 想把新网址推到微信 | `push-setup.bat` | 一次性（**你已配好**） |
| 想让隧道断了自动恢复 | `watchdog-setup.bat` | 一次性（**已注册，每 5 分钟自动跑**） |

重启电脑后的完整流程：

1. 开机并**登录 Windows**，等 Docker 鲸鱼图标停转（容器会自己起来）
2. 双击 `start-tunnels.bat`，等它把新网址写进桌面「隧道网址.txt」
3. 已配微信推送的话，手机会收到「隧道网址已更新」——直接点链接验收，不用回电脑抄

**不用管的文件**（放在这里供排查，不用双击）：

| 文件 | 是什么 |
|---|---|
| `*.ps1`（6 个） | 每个 bat 背后的实际逻辑，bat 会自动调用 |
| `send-push.ps1` | 推送库，被 start-tunnels / watchdog 内部调用 |
| `restart-tunnels.bat` | status-check 体检后的"一键重启"按钮，也可单独双击 |
| `push.key` | 你的 Server酱密钥（本机私有，不进仓库） |
| `README.md` | 本说明 |

每个脚本 = `.bat`（双击入口）+ `.ps1`（实际逻辑）。
编码注意：**ps1 带 UTF-8 BOM；bat 是 GBK + CRLF（cmd 原生编码）**。用编辑器另存时别改编码，否则中文乱码、甚至命令被切坏跑不起来。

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
- 已配置微信推送（见第五节）时，脚本抓完网址会自动推一条到微信，不用回电脑抄
- 防重复：检测到 cloudflared 已在跑 → 提示并不再新起，直接打开现有 txt
- 想停隧道：任务管理器结束 cloudflared.exe，或重启电脑
- 60 秒没抓到网址：看日志 `%TEMP%\interview-tunnels\web.log / admin.log`
- 重跑前会自动把旧 `web.log/admin.log` **归档**成 `web-时间戳.log`（不删除）：既能防止把旧网址当成新结果，又保留上次断线的现场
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

## 三、status-check + restart-tunnels：隧道断了怎么办

免费快速隧道会静默死掉：cloudflared 进程还在、但 Cloudflare 那边的网址已经不通（无 SLA、可能被限流/回收）。
典型症状：**页面还能打开（浏览器缓存的 SPA），但接口全挂**，换浏览器/无痕就白屏。

所以先分层判断，再动手：

1. **本机栈**：`localhost/api/health` 通不通 → 不通是 Docker/容器问题，与隧道无关，去 `docker ps` 看容器
2. **本地隧道入口**：`localhost:80/8080` 通 → 本机没问题，问题在 Cloudflare 那层
3. **公网网址**：txt 里的两条 trycloudflare 网址 HTTP 代码是不是 200 → 不是就是这个网址死了

`status-check.bat` 把上面三步一次跑完并给结论：
- 本机栈不通 → 提示去查容器（它不管你 Docker）
- 隧道死 → 问你要不要立刻 `restart-tunnels.bat`（输 y 回车即重起，拿新网址）
- 全通 → 那多半是你拿着旧网址，或以缓存页面误判，以 txt 最新网址为准

## 四、watchdog：自动守护（注册一次，长期有效）

计划任务 `InterviewPre-TunnelWatchdog` 每 5 分钟跑一次 `watchdog.ps1`（无窗口），逻辑：

1. 先探本机栈：`localhost/api/health` 不通 → 只记一行日志，**不碰隧道**（隧道没问题，别乱重启）
2. 探 txt 里两条公网网址，各记连败次数；同时数 cloudflared 进程
3. 触发自动恢复的条件（满足其一）：
   - cloudflared 进程少于 2 个（窗口被关/进程崩了）
   - 任一条网址**连续 2 次**探活失败（即连续 10 分钟不通）
4. 恢复动作 = 归档旧日志 → 杀掉 cloudflared → 重起两条隧道 → 轮询 60 秒抓新网址 → 重写桌面 txt（首行标「watchdog 自动恢复」）
5. **15 分钟冷却**：重启后 15 分钟内不再重启，避免 Cloudflare 抽风时反复杀进程

文件与命令：
- 日志：`%TEMP%\interview-tunnels\watchdog.log`（每次一行：探活结果、连败数、进程数、冷却状态）
- 状态：`%TEMP%\interview-tunnels\watchdog-state.json`（连败计数、上次重启时间、冷却截止）
- 暂停守护：`schtasks /Change /TN "InterviewPre-TunnelWatchdog" /DISABLE`
- 恢复守护：`schtasks /Change /TN "InterviewPre-TunnelWatchdog" /ENABLE`
- 卸载：`schtasks /Delete /TN "InterviewPre-TunnelWatchdog" /F`
- 重装/覆盖：再双击一次 `watchdog-setup.bat`（/F 覆盖）

限制：网址变了它会**自动推微信**（配置了的话）；没配就看桌面 txt（重写后可以重开记事本看）；
只在**登录桌面**后运行；如果 Cloudflare 长期不给活路，最终解法是第三层——买便宜域名 + 命名隧道固定网址。

## 五、微信推送：网址一变就推到手机（Server酱，免费）

原理：隧道重建后，`start-tunnels` / `watchdog` 调 `send-push.ps1`，把新网址 POST 给 Server酱，Server酱转发到你的微信「服务通知」。
免费额度 5 条/天，只在网址变化时发，日常够用；未配置时脚本静默跳过，不影响隧道。

配置一次：
1. 双击 `push-setup.bat`
2. 手机微信扫 `https://sct.ftqq.com` 的二维码登录（微信里打开也行）
3. 首页复制 SendKey（`SCT` 开头），粘到脚本里回车
4. 脚本会给微信发一条测试消息；收到即成功

文件与排查：
- 密钥：`ops\push.key`（已加入 .gitignore，**不会**进仓库；换了新 key 重跑 push-setup 即可覆盖）
- 推送日志：`%TEMP%\interview-tunnels\push.log`（每次一行：成功 code / 失败原因）
- 5 条/天用完会收到「超过当日限额」类报错，第二天自动恢复
- 不想用：删掉 `ops\push.key` 即停

## 六、共用备忘（容易忘的都在这）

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

口诀：**重启双击 start-tunnels 抄新网址（配好推送就等微信）；改码双击 update-prod 选端发布；网址打不开先 status-check 体检；watchdog 每 5 分钟自动兜底；隧道不动网址不变，强刷验收几秒中断。**