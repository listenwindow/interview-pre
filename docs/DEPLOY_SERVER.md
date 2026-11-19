# 部署教程（最终方案）：轻量服务器 + Docker Compose 全家桶

> **选型结论**：个人学习、单人使用、每天约 1 小时，但要求出门可访问、24 小时在线、本机可关机。
> 对比过 SAE Serverless（开着就按秒扣，约 48 元/月）、FC+免费云库（≈0 元但配置最绕）、本地+穿透（0 元但关机即下线）后，
> **轻量应用服务器促销机（约 99 元/年 ≈ 8.3 元/月，全包固定价）是最省且满足全部要求的方案**。
> SAE 路线见 [DEPLOY_ALIYUN.md](DEPLOY_ALIYUN.md)（已归档备选，学习链路用）。
>
> 架构特点：**浏览器只访问前端 nginx，`/api` 由 nginx 同源反代到后端容器**——没有跨域、没有 Cookie 跨站问题、数据库和后端端口不对外暴露。

```
浏览器（任何网络）
   │  http://<服务器IP>/        用户端
   │  http://<服务器IP>:8080/   管理端
   ▼
轻量服务器（一台，Docker）
   ├─ web 容器    nginx :80   ── /api ─┐
   ├─ admin 容器  nginx :8080 ── /api ─┤ 同源反代
   ├─ api 容器    uvicorn :8000（仅容器网络内）◄┘
   └─ db 容器     postgres:16（仅容器网络内，数据在 volume）
镜像来源：ACR（crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/*）
```

仓库已备好的文件：`docker-compose.prod.yml`（四容器编排）、三端 `Dockerfile`、`web/nginx.conf`、`admin/nginx.conf`（含 /api 反代与 SSE 不缓冲配置）。

---

## 一、买服务器（10 分钟）

1. 阿里云控制台搜「轻量应用服务器」→ 创建实例：
   - **套餐**：找新用户促销（常见 2核2G 约 99 元/年；以页面实际活动为准）。**下单前看清续费价**（续费恢复原价，到期可换活动机或搬家）。
   - **地域**：大陆任意地域均可。**用 IP 访问不需要备案**；以后绑域名才需要备案。
   - **镜像**：选「应用镜像 → Docker」（预装 Docker，省一步）；没有就选 Ubuntu 22.04/24.04 系统镜像。
   - 设置 root 密码（记住）。
2. 实例详情 → **防火墙** → 添加规则放行 TCP：**22（SSH）、80（用户端）、8080（管理端）**。不要放行 5432/8000。
3. 记下公网 IP。

## 二、登录服务器并确认 Docker

本机 PowerShell：

```
ssh root@你的服务器IP
```

登录后：

```
docker --version && docker compose version
```

- 两条都有输出 → 跳到第三节。
- 提示找不到命令（选了系统镜像）→ 安装：

```
curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun
systemctl enable --now docker
apt-get install -y docker-compose-plugin   # Ubuntu/Debian
docker compose version
```

## 三、配置镜像加速器（必做，否则拉不动 postgres 基础镜像）

大陆服务器直连 Docker Hub 不通。阿里云给每个账号发了专属加速器：

1. 控制台 → 容器镜像服务 ACR → 左侧「镜像加速器」→ 复制你的专属地址（形如 `https://xxxx.mirror.aliyuncs.com`）。
2. 服务器上执行：

```
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{ "registry-mirrors": ["https://xxxx.mirror.aliyuncs.com"] }
EOF
systemctl restart docker
```

（把 xxxx 换成你的专属地址。）

## 四、把部署文件放上服务器

服务器**不需要源代码**——镜像从 ACR 拉。只需要同两样东西：编排文件 + 后端环境变量文件。

在本机项目根目录（PowerShell）：

```
ssh root@你的服务器IP "mkdir -p /opt/interview/backend"
scp docker-compose.prod.yml root@你的服务器IP:/opt/interview/
scp backend/.env root@你的服务器IP:/opt/interview/backend/.env
```

> `backend/.env` 含数据库默认值、JWT、LLM Key、管理员初始化账号，是你本机现成的那份，直接传最省事。
> 它只进服务器、不进 Git。若不想传整个文件，也可在服务器上手工创建 `/opt/interview/backend/.env`，至少包含：
> `JWT_SECRET=一串32位以上乱码`、`LLM_BASE_URL/LLM_API_KEY/LLM_MODEL`（你的方舟配置）、`ADMIN_USERNAME=admin`、`ADMIN_PASSWORD=你的强密码`。
> 注意：compose 会用容器网络地址覆盖 DATABASE_URL，.env 里原来的 localhost 数据库地址不生效，属正常。

## 五、登录 ACR 并启动全家桶

服务器上：

```
docker login --username=你的ACR用户名 crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com
cd /opt/interview
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

- `pull` 拉三个业务镜像（ACR）+ postgres:16（走加速器）。
- `up -d` 后台启动四容器；api 容器启动时**自动执行数据库迁移**。
- 看状态：`docker compose -f docker-compose.prod.yml ps`，四个都 running/healthy 即成功。
- 看日志排错：`docker compose -f docker-compose.prod.yml logs -f api`

## 六、初始化管理员并验收

```
docker compose -f docker-compose.prod.yml exec api python -m scripts.init_admin
```

（读取 .env 里的 ADMIN_USERNAME/ADMIN_PASSWORD；已存在则提示跳过。）

浏览器验收清单：

- [ ] `http://服务器IP/` 打开用户端，注册不了账号没关系——用管理端建
- [ ] `http://服务器IP:8080/` 管理员登录成功
- [ ] 管理端创建普通用户 → 用户端登录成功（**Cookie 同源，无需任何跨域配置**）
- [ ] 管理端批量导入粘贴一段问答 → 解析成功（LLM 通）
- [ ] 用户端「我的题库」建题、收藏、投稿各点一遍
- [ ] 手机用 4G/5G（非家中 WiFi）打开同一地址 → 验证外网可达

## 七、日常运维速查

| 想做什么 | 命令（服务器 /opt/interview 下） |
|---|---|
| 看后端日志 | `docker compose -f docker-compose.prod.yml logs -f api` |
| 重启某服务 | `docker compose -f docker-compose.prod.yml restart api` |
| 全部停止 | `docker compose -f docker-compose.prod.yml down`（**数据保留**在 volume） |
| 再次启动 | `docker compose -f docker-compose.prod.yml up -d` |
| 更新版本 | 本机重建镜像并 push 到 ACR 后，服务器 `pull && up -d`（见第八节） |
| 备份数据库 | `docker compose -f docker-compose.prod.yml exec db pg_dump -U interview interview_prep > backup.sql` |

**警告**：`down -v` 会删除数据库 volume（全部数据丢失），平时只用 `down`。

## 八、更新发布（手动版 CI/CD）

本机（PowerShell，项目根目录）：

```
docker build --provenance=false --sbom=false -t crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-api:v1 ./backend
docker build --provenance=false --sbom=false --build-arg VITE_API_BASE_URL= -t crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-web:v1 ./web
docker build --provenance=false --sbom=false --build-arg VITE_API_BASE_URL= -t crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-admin:v1 ./admin
docker push crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-api:v1
docker push crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-web:v1
docker push crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-admin:v1
```

服务器：

```
cd /opt/interview && docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d
```

> `--provenance=false --sbom=false` 必带：ACR 个人版拒收新版 Docker 的 provenance 清单。
> 前端 `VITE_API_BASE_URL=`（空值）必带：让前端走相对路径 + nginx 反代；漏了会退回"主机名:8000"直连模式而 404。
> 只改了某一端就只重建/推送那一个镜像。

**全自动版（可选进阶）**：云效 Flow 建三条流水线（Gitee 推送触发 → 镜像构建推送 ACR，构建参数加上面两个开关 → 「主机部署」任务 SSH 到服务器执行 pull+up 命令）。配置细节见 [DEPLOY_ALIYUN.md](DEPLOY_ALIYUN.md) 第七节，把其中"SAE 部署"步骤换成"主机部署"即可。

## 九、以后绑域名 + HTTPS（可选）

1. 域名解析 A 记录到服务器 IP；**大陆服务器绑域名需 ICP 备案**（IP 访问阶段不需要）。
2. 申请免费 DV 证书，下载 nginx 版，放服务器 `/opt/interview/certs/`。
3. 改两个 nginx.conf：加 `listen 443 ssl;` + 证书路径 + 80 跳转 443；compose 加 443 端口映射和 certs 挂载。
4. `.env` 设 `COOKIE_SECURE=true`，重启 web/admin/api。
5. 防火墙放行 443。

## 十、常见坑

| 现象 | 原因 / 解决 |
|---|---|
| 浏览器打不开 IP | 轻量服务器「防火墙」没放行 80/8080（控制台操作，不是系统内 firewall） |
| pull postgres 超时 | 第三节加速器没配或没 restart docker |
| push 报 unknown manifest class | 构建漏了 `--provenance=false --sbom=false` |
| 页面打开但接口全失败 | 前端镜像构建漏了空 `VITE_API_BASE_URL`，重建重推 |
| 登录成功刷新掉线 | 用了 HTTPS 但 COOKIE_SECURE=false，或反代没传 Host（本教程 nginx 已配好） |
| AI 回答中断 | nginx `proxy_read_timeout` 已设 300s；若自改配置勿删 `proxy_buffering off` |
| 续费账单吓一跳 | 促销价仅首年，到期前评估续费价或迁移 |

## 十一、成本小结

- 服务器：约 99 元/年（促销首年），**含数据库、含 24h 在线、含外网访问**
- ACR 个人版：免费；云效 Flow 免费版：够用
- 流量：轻量套餐含月流量包（几百 GB 起），个人用量远远用不完
- 无其他按秒/按请求计费项，**不会忘停扣费**