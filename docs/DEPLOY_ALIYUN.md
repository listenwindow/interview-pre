# 阿里云部署教程：ACR 镜像仓库 + SAE Serverless + 云效 Flow 自动部署

> **⚠️ 已归档备选方案（2026-11-19）**：按实际用量（单人、每天约 1 小时、需 24h 在线）重新选型后，
> 最终采用**轻量服务器 + Docker Compose 全家桶**（约 99 元/年），见 [DEPLOY_SERVER.md](DEPLOY_SERVER.md)。
> 本文保留作 Serverless 链路学习参考；其中 Dockerfile、ACR、云效 Flow 配置仍被新方案复用。

> 面向本项目（FastAPI 后端 + web/admin 两个 Vite React 前端 + PostgreSQL）。
> 代码仓库：Gitee `wan_xian_hong/interview-pre`。
> 目标：推送代码到 Gitee → 云效 Flow 自动构建 Docker 镜像 → 推到 ACR → 自动部署到 SAE，全程不用手动登服务器。
> 文中 `xxx.com` 请替换成你自己的域名；所有控制台操作以阿里云当前界面为准。

---

## 一、整体架构

```
手机/电脑浏览器
   │  https://www.xxx.com        （用户端 web）
   │  https://admin.xxx.com      （管理端 admin）
   │  https://api.xxx.com        （后端 API）
   ▼
SAE（Serverless 应用引擎，按量付费、可缩到 0）
   ├─ interview-web    （nginx 容器，托管 web 静态文件）
   ├─ interview-admin  （nginx 容器，托管 admin 静态文件）
   └─ interview-api    （FastAPI 容器，uvicorn）
   │        │
   │        ▼
   │   RDS PostgreSQL（Serverless 版，与 SAE 同一 VPC，走内网地址）
   ▼
ACR（容器镜像服务，存放三个镜像）
   ▲
云效 Flow（CI/CD 流水线，代码源绑定 Gitee）
```

为什么这样选：

| 产品 | 作用 | 说明 |
|---|---|---|
| ACR 个人版 | 存 Docker 镜像 | 免费，个人项目够用 |
| SAE | 跑容器 | 不用买 ECS、不用装 Docker/运维，按 CPU/内存用量计费，支持缩容到 0；天然支持 Docker 镜像部署 |
| RDS PostgreSQL Serverless | 数据库 | 按用量计费，自动备份；不要在生产用 Docker 自建库（数据易丢） |
| 云效 Flow | CI/CD | 免费版额度够个人用，原生支持 Gitee 代码源和「部署到 SAE」步骤 |

> 备选省钱方案：两个前端是纯静态文件，也可以不走 SAE，直接传 **OSS + CDN**（每月几毛钱）。后端仍走 SAE。本教程主线按「三个容器都上 SAE」写，统一 CI/CD 最简单；前端换 OSS 时只是流水线最后一步不同。

**前置条件（先办，否则后面卡住）：**
1. 阿里云账号 + 实名认证。
2. 一个域名。**服务器在中国大陆必须 ICP 备案**（阿里云备案流程约 1–2 周），没备案域名无法绑定访问。备案期间可以先用 SAE 提供的临时测试域名验证部署。
3. 开通：容器镜像服务 ACR、Serverless 应用引擎 SAE、云效（Flow）、RDS。都在控制台搜产品名开通即可。

---

## 二、数据库：RDS PostgreSQL

1. 控制台 → RDS → 创建实例：
   - 引擎 **PostgreSQL 16**（与本地 docker 的 postgres:16 一致）
   - 系列选 **Serverless**（按量付费，RCU 上下限设小一点，如 0.5–2）
   - **地域/可用区、VPC 记下或自建一个**，后面 SAE 必须选同一个 VPC
2. 创建完成后：
   - 「数据库管理」→ 创建数据库 `interview_prep`
   - 「账号管理」→ 创建高权限账号（如 `interview`）并设置强密码
   - 「数据库连接」→ 记下**内网地址**（形如 `pgm-xxxx.pg.rds.aliyuncs.com:5432`）
   - 「白名单」→ 放通 SAE 所在 VPC 网段（或临时 `0.0.0.0/0` 调试，上线后收紧）
3. 后端连接串（后面填到 SAE 环境变量）：

```
DATABASE_URL=postgresql+asyncpg://interview:你的密码@pgm-xxxx.pg.rds.aliyuncs.com:5432/interview_prep
```

> 注意是 `postgresql+asyncpg://` 前缀（项目用异步驱动），端口是 RDS 的 5432，不是本地的 5433。

4. 表结构不用手工建：后端容器启动时执行 `alembic upgrade head` 自动迁移（见下面 Dockerfile 启动命令）。
5. 初始管理员：部署成功后，用 SAE 的「Webshell / 实例终端」进入 api 容器执行一次：

```bash
ADMIN_USERNAME=admin ADMIN_PASSWORD='你的强密码' python -m scripts.init_admin
```

---

## 三、ACR：创建镜像仓库

1. 控制台 → 容器镜像服务 → **个人版实例**（免费）→ 设置 Registry 登录密码（记住，CI 要用）。
2. 创建命名空间，如 `interview-pre`（设为**私有**）。
3. 在该命名空间下创建 3 个仓库：`interview-api`、`interview-web`、`interview-admin`，类型选「本地仓库」。
4. 镜像仓库地址（已创建完成，直接用这三个）：

```
crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-api
crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-web
crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-admin
```

> 建议 ACR、SAE、RDS 选**同一地域**（如杭州），镜像拉取走内网快且免流量费。

---

## 四、三个 Dockerfile（已放入仓库）

> 以下文件已创建在仓库中：`backend/Dockerfile`、`backend/.dockerignore`、`web/Dockerfile`、`web/nginx.conf`、`web/.dockerignore`、`admin/Dockerfile`、`admin/nginx.conf`、`admin/.dockerignore`。本节保留内容供理解原理，无需再手动创建。

### 4.1 `backend/Dockerfile`

```dockerfile
FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt -i https://mirrors.aliyun.com/pypi/simple/

COPY app ./app
COPY alembic.ini .
COPY alembic ./alembic
COPY scripts ./scripts

EXPOSE 8000
# 先迁移再启动；单实例下安全，多实例时建议把迁移拆成独立一次性任务
CMD ["sh", "-c", "python -m alembic upgrade head && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000"]
```

要点：
- **不要把 `.env` 打进镜像**（`.dockerignore` 里排除），所有配置走 SAE 环境变量。
- `alembic` 目录和 `alembic.ini` 已按仓库实际路径核对并 COPY。

`backend/.dockerignore`：

```
.venv
.env
__pycache__
*.pyc
tests
```

### 4.2 `web/Dockerfile`（admin 同理，改目录名即可）

```dockerfile
# 构建阶段
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm config set registry https://registry.npmmirror.com && npm ci
COPY . .
# 生产 API 地址在构建时注入（见流水线）
ARG VITE_API_BASE_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

# 运行阶段
FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

`web/nginx.conf`（admin 相同）：

```nginx
server {
    listen 80;
    root /usr/share/nginx/html;
    index index.html;

    # SPA 路由回退
    location / {
        try_files $uri $uri/ /index.html;
    }

    # 静态资源长缓存（文件名带 hash）
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

`web/.dockerignore`（admin 相同）：

```
node_modules
dist
```

> 前端代码里 API 地址默认是 `http://<当前主机名>:8000`（局域网开发用），**生产必须**通过构建参数 `VITE_API_BASE_URL=https://api.xxx.com` 覆盖，下面流水线已包含。

---

## 五、SAE：创建三个应用（首次手动，之后交给流水线）

控制台 → SAE → 创建应用，三个应用共同点：
- **同一地域、同一 VPC**（与 RDS 一致）
- 部署方式：**镜像部署**，镜像地址选 ACR 里对应仓库（首次可先随便推一个 tag，见第六节）
- 规格：最小即可（如 0.5 Core 1 GiB），实例数 1；web/admin 可设最小 0（无人访问不计费，冷启动约几秒）

### 5.1 interview-api 的环境变量（SAE 控制台「应用配置 → 环境变量」）

| 变量 | 值 |
|---|---|
| `DATABASE_URL` | 第二节的 RDS 连接串 |
| `JWT_SECRET` | 随机长字符串（≥32 位，**不要用开发默认值**） |
| `JWT_EXPIRE_MINUTES` | `720` |
| `COOKIE_SECURE` | `true`（生产走 HTTPS 必须开） |
| `CORS_ORIGINS` | `https://www.xxx.com,https://admin.xxx.com` |
| `LLM_BASE_URL` | `https://ark.cn-beijing.volces.com/api/v3` |
| `LLM_API_KEY` | 你的方舟 Key |
| `LLM_MODEL` | `ep-20260910190808-p87jm` |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | 可不填（用 Webshell 手动初始化一次即可） |

健康检查：HTTP `GET /api/health`，端口 8000。

### 5.2 interview-web / interview-admin

- 端口 80，健康检查 `GET /`。
- 无需环境变量（API 地址已在构建时注入）。

### 5.3 域名与 HTTPS

1. 阿里云「数字证书管理服务」申请免费 DV 证书（每个子域名一张，或用一张泛域名 `*.xxx.com`）。
2. SAE 应用 → 「应用访问设置」→ 绑定 SLB/ALB 监听：
   - `interview-api`：HTTPS 443 → 容器 8000，绑定 `api.xxx.com` + 证书
   - `interview-web`：HTTPS 443 → 容器 80，绑定 `www.xxx.com`
   - `interview-admin`：HTTPS 443 → 容器 80，绑定 `admin.xxx.com`
3. 域名 DNS 解析到对应负载均衡的 CNAME/地址。
4. **SSE 注意**：AI 对话是长连接流式响应，把 api 应用负载均衡的「连接空闲超时」调大（如 300 秒），否则长回答可能被掐断。

> 为什么用三个子域名而不是把前后端放一个域名？本项目登录态是 Cookie（SameSite=Lax）。`www.xxx.com`、`admin.xxx.com`、`api.xxx.com` 同属 `xxx.com`，属于**同站**，Cookie 正常携带；如果前后端是完全不同的两个域名，Cookie 会被浏览器拦截，登录直接失效。务必保持同一主域名。

---

## 六、首次手动验证（先跑通，再自动化）

> 进度：三个镜像已在本地构建并冒烟测试通过（tag `v1`）。**注意**：当前两个前端镜像构建时注入的是占位地址 `https://api.example.com`，域名确定后需带真实 `VITE_API_BASE_URL` 重新构建再推送；后端镜像不受影响可直接推。剩余步骤：docker login → push → SAE 部署。

在本机（装了 Docker Desktop）项目根目录执行：

```bash
# 登录 ACR（用第三节设置的密码）
docker login --username=你的阿里云账号全名 crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com

# 后端
docker build --provenance=false --sbom=false -t crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-api:v1 ./backend
docker push crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-api:v1

# 用户端（注入生产 API 地址）
docker build --provenance=false --sbom=false --build-arg VITE_API_BASE_URL=https://api.xxx.com \
  -t crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-web:v1 ./web
docker push crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-web:v1

# 管理端
docker build --provenance=false --sbom=false --build-arg VITE_API_BASE_URL=https://api.xxx.com \
  -t crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-admin:v1 ./admin
docker push crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/interview-admin:v1
```

然后在 SAE 三个应用里分别选 `v1` 镜像部署。验证清单：

- [ ] `https://api.xxx.com/api/health` 返回 `{"status":"ok"}`
- [ ] `https://api.xxx.com/docs` 能打开
- [ ] Webshell 里初始化管理员成功
- [ ] `https://www.xxx.com` 登录成功（Cookie 正常）
- [ ] `https://admin.xxx.com` 管理员登录、批量导入粘贴解析成功（LLM 通）
- [ ] 用户端 AI 对话流式输出正常（SSE 超时已调大）

---

## 七、云效 Flow：Gitee 推送即自动部署

### 7.1 绑定代码源

1. 打开云效 → Flow → 新建流水线 → 代码源选 **Gitee**，按提示授权，选 `wan_xian_hong/interview-pre`，默认分支 `master`。
2. 触发设置：勾选「代码推送触发」，分支过滤 `master`。

### 7.2 流水线结构（三个应用各一条，结构相同）

以后端为例，新建流水线「interview-api 部署」，添加两个阶段：

**阶段一：构建并推送镜像**
- 任务类型：「镜像构建并推送至阿里云镜像仓库」（Flow 内置任务）
- 服务连接：新建 ACR 服务连接（填 Registry 地址、账号、第三节密码）
- 仓库：`interview-pre/interview-api`
- Dockerfile 路径：`backend/Dockerfile`
- 构建上下文：`backend`
- 镜像 Tag：`v${DATETIME}`（Flow 内置变量，每次构建唯一，方便回滚）

**阶段二：部署到 SAE**
- 任务类型：「SAE 应用部署」（Flow 内置任务）
- 服务连接：新建阿里云 RAM 授权（按提示一键授权即可）
- 选择应用：`interview-api`
- 镜像地址：引用上一阶段输出的完整镜像地址（含 tag）
- 部署策略：分批发布，1 批（个人项目直接全量也行）

前端两条流水线唯一区别：
- Dockerfile/上下文换成 `web`（或 `admin`）
- 镜像构建任务的「构建参数」加一行：`VITE_API_BASE_URL=https://api.xxx.com`
- SAE 部署目标换成对应应用

> 也可以一条流水线串三个应用（并行构建三个镜像 → 依次部署），但分开三条更直观：改了哪个目录就跑哪条。进阶：给每条流水线设置「触发路径过滤」（如 `backend/**`），只改前端时不触发后端部署。

### 7.3 日常发布流程（此后你只需要做这一步）

```bash
git add .
git commit -m "xxx"
git push origin master
```

推送后打开云效 Flow 看流水线跑绿，SAE 自动滚动更新。失败时 Flow 会停在失败阶段，SAE 保持旧版本不受影响。

### 7.4 回滚

SAE 控制台 → 应用 → 「部署历史/版本记录」→ 选上一个镜像版本 → 回滚。因为 tag 带时间戳，每次构建都是独立版本，随时可退。

---

## 八、上线检查清单（安全相关，逐条过）

- [ ] RDS 密码、JWT_SECRET、LLM Key 只存在 SAE 环境变量，**不进 Git、不进镜像**
- [ ] `.env` 已被 `.gitignore` 和 `.dockerignore` 排除
- [ ] `COOKIE_SECURE=true`，全站 HTTPS
- [ ] `CORS_ORIGINS` 只列生产域名，不带 localhost
- [ ] RDS 白名单收紧到 SAE VPC 网段，不开公网地址
- [ ] ACR 仓库私有；Registry 密码只存在 Flow 服务连接里
- [ ] 管理员密码为强密码（初始化后立即在管理端确认）
- [ ] 方舟 Key 如曾泄露在公开场合，去火山控制台重置
- [ ] LLM 调用有成本，关注方舟账单；必要时给导入接口加频率限制

## 九、常见坑

| 现象 | 原因 / 解决 |
|---|---|
| push 时层全部 Pushed 但最后报 `unknown manifest class for application/vnd.oci.empty.v1+json` | 新版 Docker 默认附加 provenance/SBOM 证明，ACR 个人版不识别该清单格式。构建时加 `--provenance=false --sbom=false` 重建再推（有缓存，重建很快；云效 Flow 的镜像构建任务如遇到同样报错，在构建参数里加同样选项） |
| 本地构建报 `auth.docker.io` 超时 | 国内直连 Docker Hub 不通。用国内镜像源拉基础镜像再打回标准标签：`docker pull docker.m.daocloud.io/library/python:3.12-slim && docker tag docker.m.daocloud.io/library/python:3.12-slim python:3.12-slim`（node:20-alpine、nginx:1.27-alpine 同理），然后正常 build。云效 Flow 构建集群在阿里云内网，一般不受此影响 |
| 域名打不开、提示未备案 | 大陆服务器必须 ICP 备案，先用 SAE 临时域名调试 |
| 前端登录成功但刷新就掉线 | Cookie 没带上：检查是否 HTTPS + `COOKIE_SECURE=true`；前后端是否同一主域名（见 5.3 说明） |
| 跨域报错 | `CORS_ORIGINS` 少了该前端域名，或写成了 `http://` 而实际是 `https://` |
| api 容器起不来，日志报数据库连接失败 | RDS 白名单没放通 / VPC 不一致 / 连接串前缀不是 `postgresql+asyncpg://` |
| AI 回答到一半断了 | 负载均衡空闲超时太短，调大到 300 秒 |
| 批量导入解析报 503 | SAE 环境变量 LLM_* 没配全 |
| 迁移报权限错误 | RDS 账号权限不足，用高权限账号或授予该库 DDL 权限 |
| 多实例同时启动迁移冲突 | 实例数 >1 时把 `alembic upgrade head` 从启动命令拆出，用一次性任务执行 |

---

## 十、费用量级（个人项目参考）

- ACR 个人版：免费
- SAE：按实际 CPU/内存秒级计费，三个最小规格应用 + 前端缩到 0，日常轻度使用每月约几十元；有免费试用额度可先领
- RDS PostgreSQL Serverless：低负载每月几十元（设自动启停可更低）
- 云效 Flow：免费版额度足够
- 域名 + 备案：域名首年几十元，备案免费
- 证书：免费 DV 证书（每年每域名可申请若干张）

> 以上为量级估计，以控制台实际计费为准。测试完记得把不用的应用缩到 0 或释放，避免持续扣费。